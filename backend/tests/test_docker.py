"""Running in Docker: the backend serves the built frontend, and the app stays on this machine."""

from pathlib import Path

import yaml
from fastapi.testclient import TestClient

from backend.core.models import AssetClass
from backend.core.registry import Registry
from backend.main import create_app
from backend.tests.fake_provider import FakeProvider

ROOT = Path(__file__).resolve().parents[2]


def client(frontend: Path | None) -> TestClient:
    registry = Registry({a: FakeProvider() for a in AssetClass})
    return TestClient(create_app(registry, frontend=frontend))


def test_serves_the_built_frontend_beside_the_api(tmp_path):
    (tmp_path / "index.html").write_text("<title>chartdesk</title>")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "main.js").write_text("1")
    app = client(tmp_path)

    page = app.get("/")
    assert page.text == "<title>chartdesk</title>"
    assert page.headers["cache-control"] == "no-cache"
    again = app.get("/", headers={"If-None-Match": page.headers["etag"]})
    assert (again.status_code, again.headers["cache-control"]) == (304, "no-cache")
    assert app.get("/assets/main.js").text == "1"
    assert app.get("/api/health").json() == {"status": "ok"}


def test_serves_no_frontend_unless_asked_to():
    assert client(None).get("/").status_code == 404


def test_the_port_is_published_on_this_machine_only():
    services = yaml.safe_load((ROOT / "compose.yaml").read_text())["services"]
    ports = [port for service in services.values() for port in service.get("ports", [])]
    assert ports
    assert all(str(port).startswith("127.0.0.1:") for port in ports), ports
    assert not any("network_mode" in service for service in services.values())


def test_the_image_takes_in_only_listed_files():
    lines = (ROOT / ".dockerignore").read_text().splitlines()
    rules = [line for line in lines if line and not line.startswith("#")]
    assert rules[0] == "*"
    allowed = {rule[1:] for rule in rules if rule.startswith("!")}
    assert allowed == {"backend", "frontend", "pyproject.toml", "uv.lock", "LICENSE", "NOTICE"}
    assert "**/.env*" in rules
