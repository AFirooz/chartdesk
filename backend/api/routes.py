"""REST endpoints. Providers appear here only as a display label."""

from typing import Annotated

from fastapi import APIRouter, FastAPI, Query, Request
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
from backend.services.bars import BarsService
from backend.services.volume_profile import profile_for_range

router = APIRouter(prefix="/api")

# error class -> (code, HTTP status). Anything else from a provider is an upstream error.
ERRORS: dict[type[ProviderError], tuple[str, int]] = {
    ProviderNotConfigured: ("not_configured", 503),
    ProviderAuthError: ("auth_required", 401),
    ProviderRateLimited: ("rate_limited", 429),
    UnknownSymbol: ("unknown_symbol", 404),
}


def _error(code: str, message: str, status: int) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


def add_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ProviderError)
    async def provider_error(_: Request, exc: ProviderError) -> JSONResponse:
        code, status = ERRORS.get(type(exc), ("upstream_error", 502))
        return _error(code, str(exc), status)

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
) -> dict:
    instrument, found, has_more = await _bars(request).bars(
        asset_class, symbol, timeframe, end, limit
    )
    return {
        "instrument": instrument,
        "timeframe": timeframe,
        "bars": found,
        "has_more": has_more,
    }


@router.get("/volume-profile")
async def volume_profile(
    request: Request,
    asset_class: AssetClass,
    symbol: str,
    start: Annotated[int, Query(ge=0)],
    end: Annotated[int, Query(gt=0)],
    rows: Annotated[int, Query(ge=1, le=500)] = 24,
    value_area: Annotated[float, Query(gt=0, le=1)] = 0.70,
) -> dict:
    """Volume by price for start <= time < end. `value_area` is a share, 0.7 for 70%."""
    if end <= start:
        return _error("bad_request", "end: must be later than start", 400)
    return await profile_for_range(
        _bars(request), asset_class, symbol, start, end, rows, value_area
    )
