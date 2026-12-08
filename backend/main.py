"""App entry point: `uvicorn backend.main:app --host 127.0.0.1`."""

from pathlib import Path

from fastapi import FastAPI

from backend.api.routes import add_error_handlers, router
from backend.core.registry import Registry
from backend.services.bars import BarsService
from backend.services.streams import StreamHub

CONFIG_PATH = Path(__file__).resolve().parent.parent / "config.toml"


def create_app(registry: Registry) -> FastAPI:
    app = FastAPI(title="chartdesk", docs_url="/api/docs", openapi_url="/api/openapi.json")
    app.state.registry = registry
    app.state.bars = BarsService(registry)
    app.state.streams = StreamHub(app.state.bars)
    app.include_router(router)
    add_error_handlers(app)
    return app


app = create_app(Registry.from_config(CONFIG_PATH))
