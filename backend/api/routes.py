"""REST endpoints and the live stream. Providers appear here only as a display label."""

import asyncio
import contextlib
import time
from typing import Annotated, Any, Literal

import anyio
from fastapi import (
    APIRouter,
    Body,
    Depends,
    FastAPI,
    Query,
    Request,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from backend.core.models import AssetClass, Instrument, Timeframe
from backend.core.provider import (
    ProviderAuthError,
    ProviderError,
    ProviderNotConfigured,
    ProviderRateLimited,
    UnknownSymbol,
)
from backend.services.bars import BarsService, Series
from backend.services.keys import KeysError, SavedKeys
from backend.services.quotes import MAX_QUOTES, quote
from backend.services.streams import StreamHub
from backend.services.volume_profile import profile_for_range
from backend.services.workspace import WorkspaceError, WorkspaceStore, parse_entries

router = APIRouter(prefix="/api")
# "regular": intraday stock bars hold regular hours only (backend/services/session.py).
# Other asset classes and daily or longer bars are the same either way.
Session = Literal["extended", "regular"]
SEND_INTERVAL = 0.25  # seconds; at most four messages a second per client, newest bar wins

# error class -> (code, HTTP status). Anything else from a provider is an upstream error.
ERRORS: dict[type[ProviderError], tuple[str, int]] = {
    ProviderNotConfigured: ("not_configured", 503),
    ProviderAuthError: ("auth_required", 401),
    ProviderRateLimited: ("rate_limited", 429),
    UnknownSymbol: ("unknown_symbol", 404),
}


def error_code(exc: ProviderError) -> tuple[str, int]:
    return ERRORS.get(type(exc), ("upstream_error", 502))


def _error(code: str, message: str, status: int) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


def add_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ProviderError)
    async def provider_error(_: Request, exc: ProviderError) -> JSONResponse:
        code, status = error_code(exc)
        return _error(code, str(exc), status)

    @app.exception_handler(WorkspaceError)
    async def workspace_error(_: Request, exc: WorkspaceError) -> JSONResponse:
        return _error("workspace_error", str(exc), 400)

    @app.exception_handler(KeysError)
    async def keys_error(_: Request, exc: KeysError) -> JSONResponse:
        return _error("keys_error", str(exc), 400)

    @app.exception_handler(_NoFile)
    async def no_file(_: Request, exc: _NoFile) -> JSONResponse:
        return _error("not_configured", str(exc), 503)

    @app.exception_handler(RequestValidationError)
    async def bad_request(_: Request, exc: RequestValidationError) -> JSONResponse:
        first = exc.errors()[0]
        return _error("bad_request", f"{first['loc'][-1]}: {first['msg']}", 400)


def _bars(request: Request) -> BarsService:
    return request.app.state.bars


@router.get("/health")
async def health() -> dict:
    return {"status": "ok"}


@router.get("/asset-classes")
async def asset_classes(request: Request) -> list[dict]:
    return request.app.state.registry.status()


@router.get("/instruments")
async def instruments(request: Request, asset_class: AssetClass, q: str = "") -> list[Instrument]:
    return await _bars(request).search(asset_class, q)


@router.get("/bars")
async def bars(
    request: Request,
    asset_class: AssetClass,
    symbol: str,
    timeframe: Timeframe,
    end: Annotated[int | None, Query(gt=0)] = None,
    limit: Annotated[int, Query(ge=1, le=5000)] = 1000,
    session: Session = "extended",
) -> dict:
    series = Series(asset_class, symbol, timeframe, regular=session == "regular")
    instrument, found, has_more = await _bars(request).bars(series, end, limit)
    return {
        "instrument": instrument,
        "timeframe": timeframe,
        "bars": found,
        "has_more": has_more,
    }


@router.get("/quotes")
async def quotes(
    request: Request,
    items: Annotated[list[str], Query(max_length=MAX_QUOTES)],
) -> Any:
    """Last price and change since the previous daily close, one per "asset_class:symbol"
    item, in order. A symbol that fails gets {asset_class, symbol, error} instead."""
    parsed: list[tuple[AssetClass, str]] = []
    for item in items:
        asset_class, _, symbol = item.partition(":")
        try:
            parsed.append((AssetClass(asset_class), symbol))
        except ValueError:
            return _error("bad_request", f"items: not asset_class:symbol: {item}", 400)
        if not symbol:
            return _error("bad_request", f"items: not asset_class:symbol: {item}", 400)

    async def one(asset_class: AssetClass, symbol: str) -> dict:
        try:
            return await quote(_bars(request), asset_class, symbol)
        except ProviderError as exc:
            error = {"code": error_code(exc)[0], "message": str(exc)}
            return {"asset_class": asset_class, "symbol": symbol, "error": error}

    return await asyncio.gather(*(one(a, s) for a, s in parsed))


@router.get("/volume-profile")
async def volume_profile(
    request: Request,
    asset_class: AssetClass,
    symbol: str,
    start: Annotated[int, Query(ge=0)],
    end: Annotated[int, Query(gt=0)],
    rows: Annotated[int, Query(ge=1, le=500)] = 24,
    value_area: Annotated[float, Query(gt=0, le=1)] = 0.70,
    session: Session = "extended",
) -> dict:
    """Volume by price for start <= time < end. `value_area` is a share, 0.7 for 70%."""
    if end <= start:
        return _error("bad_request", "end: must be later than start", 400)
    return await profile_for_range(
        _bars(request), asset_class, symbol, start, end, rows, value_area,
        regular=session == "regular",
    )  # fmt: skip


class _NoFile(Exception):
    """The app runs without this saved file (tests, demos)."""


def _file(name: str) -> Any:
    """The saved file kept in `app.state.<name>`, as a route dependency; 503 without one."""

    def store(request: Request) -> WorkspaceStore:
        found: WorkspaceStore | None = getattr(request.app.state, name)
        if found is None:
            raise _NoFile(f"No {name} file is set up.")
        return found

    return Depends(store)


def _saved_file_routes(name: str) -> None:
    """GET and PATCH for one saved file: the workspace, and the owner's own settings
    (data/user.json, keys under `monkcharts.user.`)."""

    @router.get(f"/{name}", name=f"get_{name}")
    def read(store: Annotated[WorkspaceStore, _file(name)]) -> dict[str, Any]:
        """The whole file, {"version", "entries"}. 503 without a file set up."""
        return store.export()

    @router.patch(f"/{name}", status_code=204, name=f"patch_{name}")
    def patch(
        entries: Annotated[dict[str, Any], Body(embed=True)],
        store: Annotated[WorkspaceStore, _file(name)],
    ) -> None:
        """{"entries": {key: value}} sets those keys; a null value removes the key."""
        store.update(entries)


_saved_file_routes("workspace")
_saved_file_routes("user")


@router.put("/workspace", status_code=204)
def put_workspace(
    workspace: Annotated[dict[str, Any], Body()],
    store: Annotated[WorkspaceStore, _file("workspace")],
) -> None:
    """Replaces everything with an exported file (import)."""
    store.replace(parse_entries(workspace))


@router.get("/workspace/export")
def export_workspace(store: Annotated[WorkspaceStore, _file("workspace")]) -> JSONResponse:
    """The whole workspace as a file to download."""
    name = f"monkcharts-workspace-{time.strftime('%Y-%m-%d')}.json"
    return JSONResponse(
        store.export(), headers={"Content-Disposition": f'attachment; filename="{name}"'}
    )


@router.get("/keys")
def get_keys(request: Request, saved: Annotated[SavedKeys, _file("keys")]) -> list[dict[str, Any]]:
    """For the keys dialog: the providers config.toml names and the keys each needs.
    Never a secret key's value, only whether it is set and where."""
    return [
        {**source, "keys": saved.status(source["keys"])}
        for source in request.app.state.registry.sources()
    ]


@router.patch("/keys", status_code=204)
async def patch_keys(
    request: Request,
    keys: Annotated[dict[str, str | None], Body(embed=True)],
    saved: Annotated[SavedKeys, _file("keys")],
) -> None:
    """{"keys": {NAME: value}} saves those keys; null or "" removes the saved one. The
    providers are then built again, and nothing made with the old ones is kept: not the
    cached bars, not the open streams."""
    saved.update(keys)
    state = request.app.state
    state.registry.reload()
    state.streams.close()
    state.bars = BarsService(state.registry)
    state.streams = StreamHub(state.bars)


@router.websocket("/stream")
async def stream(websocket: WebSocket) -> None:
    """Sends {"type": "bar", "bar": ...} each time the current bar changes. On failure sends
    {"type": "error", "error": {"code", "message"}} and closes; the client then polls."""
    await websocket.accept()

    async def fail(code: str, message: str) -> None:
        await websocket.send_json({"type": "error", "error": {"code": code, "message": message}})
        await websocket.close()

    params = websocket.query_params
    try:
        asset_class = AssetClass(params.get("asset_class", ""))
        timeframe = Timeframe(params.get("timeframe", ""))
        symbol = params["symbol"]
    except (KeyError, ValueError):
        return await fail("bad_request", "asset_class, symbol and timeframe are required.")
    session = params.get("session", "extended")
    if session not in ("extended", "regular"):
        return await fail("bad_request", "session: must be extended or regular.")

    hub: StreamHub = websocket.app.state.streams
    failure: ProviderError | None = None

    async with anyio.create_task_group() as tasks:

        async def send_bars() -> None:
            nonlocal failure
            try:
                series = Series(asset_class, symbol, timeframe, regular=session == "regular")
                async with hub.subscribe(series) as subscriber:
                    while True:
                        for bar in await subscriber.next():
                            await websocket.send_json({"type": "bar", "bar": bar.model_dump()})
                        await anyio.sleep(SEND_INTERVAL)
            except ProviderError as exc:
                failure = exc
            finally:
                tasks.cancel_scope.cancel()

        async def wait_for_close() -> None:
            # The client leaving must close the upstream even when no bars are arriving.
            while (await websocket.receive())["type"] != "websocket.disconnect":
                pass
            tasks.cancel_scope.cancel()

        tasks.start_soon(send_bars)
        tasks.start_soon(wait_for_close)

    if failure:
        with contextlib.suppress(WebSocketDisconnect, RuntimeError):
            await fail(error_code(failure)[0], str(failure))
