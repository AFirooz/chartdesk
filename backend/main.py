"""App entry point: `uvicorn backend.main:app --host 127.0.0.1`."""

from pathlib import Path

from fastapi import FastAPI

from backend.api.routes import add_error_handlers, router
from backend.core.registry import Registry
from backend.core.settings import load_env
from backend.services.bars import BarsService
from backend.services.streams import StreamHub

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "config.toml"


def create_app(registry: Registry) -> FastAPI:
    app = FastAPI(title="chartdesk", docs_url="/api/docs", openapi_url="/api/openapi.json")
    app.state.registry = registry
    app.state.bars = BarsService(registry)
    app.state.streams = StreamHub(app.state.bars)
    app.include_router(router)
    add_error_handlers(app)
    return app


load_env(ROOT / ".env")  # provider keys; .env is never committed
app = create_app(Registry.from_config(CONFIG_PATH))
