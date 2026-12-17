"""App entry point: `uvicorn backend.main:app --host 127.0.0.1`."""

import os
import tomllib
from pathlib import Path

from fastapi import FastAPI
from starlette.middleware.trustedhost import TrustedHostMiddleware

from backend.api.frontend import BuiltFrontend
from backend.api.routes import add_error_handlers, router
from backend.core.registry import Registry
from backend.core.settings import load_env
from backend.services.bars import BarsService
from backend.services.streams import StreamHub
from backend.services.workspace import WorkspaceStore, valid_user_key

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "config.toml"


def workspace_path(config: Path) -> Path:
    """`MONKCHARTS_WORKSPACE`, else `[workspace] path` in config.toml, else
    data/workspace.json; relative to the repo root."""
    configured = os.environ.get("MONKCHARTS_WORKSPACE")
    if not configured and config.is_file():
        configured = tomllib.loads(config.read_text()).get("workspace", {}).get("path")
    return ROOT / (configured or "data/workspace.json")


def frontend_path() -> Path | None:
    """`MONKCHARTS_FRONTEND`, the built frontend to serve; relative to the repo root. Set in
    the Docker image only: under `make dev` Vite serves the frontend."""
    configured = os.environ.get("MONKCHARTS_FRONTEND")
    return ROOT / configured if configured else None


def allowed_hosts() -> list[str]:
    """`MONKCHARTS_HOSTS`, the names the app answers to, separated by commas (set in
    compose.yaml). Empty: any name."""
    names = os.environ.get("MONKCHARTS_HOSTS", "").split(",")
    return [name.strip() for name in names if name.strip()]


def create_app(
    registry: Registry,
    workspace: Path | None = None,
    frontend: Path | None = None,
    hosts: list[str] | None = None,
) -> FastAPI:
    """Without a workspace path the workspace and user endpoints answer 503 and the
    frontend keeps its state in the browser (tests, demos). The user file is
    `user.json` next to the workspace file. With a frontend path the built frontend is
    served at `/`. With hosts, a request under any other name gets a 400."""
    app = FastAPI(title="monkcharts", docs_url="/api/docs", openapi_url="/api/openapi.json")
    app.state.registry = registry
    app.state.workspace = WorkspaceStore(workspace) if workspace else None
    app.state.user = (
        WorkspaceStore(workspace.with_name("user.json"), valid_user_key) if workspace else None
    )
    app.state.bars = BarsService(registry)
    app.state.streams = StreamHub(app.state.bars)
    app.include_router(router)
    add_error_handlers(app)
    if hosts:
        app.add_middleware(TrustedHostMiddleware, allowed_hosts=hosts, www_redirect=False)
    if frontend:
        app.mount("/", BuiltFrontend(directory=frontend, html=True))  # after /api, which wins
    return app


load_env(ROOT / ".env")  # provider keys; .env is never committed
app = create_app(
    Registry.from_config(CONFIG_PATH),
    workspace_path(CONFIG_PATH),
    frontend_path(),
    allowed_hosts(),
)
