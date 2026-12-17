"""Running in Docker: the backend serves the built frontend, and the app stays on this machine."""

from pathlib import Path

import yaml
from fastapi.testclient import TestClient

from backend.core.models import AssetClass
from backend.core.registry import Registry
from backend.main import create_app, keys_path
from backend.tests.fake_provider import FakeProvider

ROOT = Path(__file__).resolve().parents[2]


def client(frontend: Path | None = None, hosts: list[str] | None = None) -> TestClient:
    registry = Registry({a: FakeProvider() for a in AssetClass})
    return TestClient(create_app(registry, frontend=frontend, hosts=hosts))


def test_serves_the_built_frontend_beside_the_api(tmp_path):
    (tmp_path / "index.html").write_text("<title>monkcharts</title>")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "main.js").write_text("1")
    app = client(tmp_path)

    page = app.get("/")
    assert page.text == "<title>monkcharts</title>"
    assert page.headers["cache-control"] == "no-cache"
    again = app.get("/", headers={"If-None-Match": page.headers["etag"]})
    assert (again.status_code, again.headers["cache-control"]) == (304, "no-cache")
    assert app.get("/assets/main.js").text == "1"
    assert app.get("/api/health").json() == {"status": "ok"}


def test_serves_no_frontend_unless_asked_to():
    assert client().get("/").status_code == 404


def test_answers_only_to_its_own_names():
    app = client(hosts=["monkcharts.localhost", "tradingview.localhost"])

    def status(host: str) -> int:
        return app.get("/api/health", headers={"Host": host}).status_code

    assert status("monkcharts.localhost") == 200
    assert status("tradingview.localhost:24278") == 200  # the port does not matter
    assert status("other.localhost") == 400
    assert status("127.0.0.1") == 400


def test_the_port_is_published_on_this_machine_only():
    services = yaml.safe_load((ROOT / "compose.yaml").read_text())["services"]
    ports = [port for service in services.values() for port in service.get("ports", [])]
    assert ports
    assert all(str(port).startswith("127.0.0.1:") for port in ports), ports
    assert not any("network_mode" in service for service in services.values())


def test_the_compose_file_needs_nothing_beside_it(monkeypatch):
    """It is downloaded on its own, so it may not build, or read or mount a file next
    to it: Docker would make a missing one as a folder. The keys go in a volume Docker
    keeps, apart from the folder with the saved work."""
    compose = yaml.safe_load((ROOT / "compose.yaml").read_text())
    (app,) = compose["services"].values()
    assert app["image"] == "ghcr.io/afirooz/monkcharts"
    assert "build" not in app and "env_file" not in app
    assert app["volumes"] == ["~/.config/monkcharts:/app/data", "keys:/app/keys"]
    assert compose["volumes"] == {"keys": None}
    assert app["environment"]["MONKCHARTS_WORKSPACE"] == "data/workspace.json"

    monkeypatch.setenv("MONKCHARTS_KEYS", app["environment"]["MONKCHARTS_KEYS"])
    assert keys_path() == ROOT / "keys" / "keys.env"
    monkeypatch.delenv("MONKCHARTS_KEYS")
    assert keys_path() == ROOT / ".env"  # from source


def test_the_image_takes_in_only_listed_files():
    lines = (ROOT / ".dockerignore").read_text().splitlines()
    rules = [line for line in lines if line and not line.startswith("#")]
    assert rules[0] == "*"
    allowed = {rule[1:] for rule in rules if rule.startswith("!")}
    assert allowed == {
        "backend",
        "frontend",
        "pyproject.toml",
        "uv.lock",
        "config.toml",
        "LICENSE",
        "NOTICE",
    }
    assert "**/.env*" in rules
