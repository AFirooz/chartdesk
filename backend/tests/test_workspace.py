"""The workspace file and its endpoints. Made-up values only."""

import json

import pytest
from fastapi.testclient import TestClient

from backend.core.models import AssetClass
from backend.core.registry import Registry
from backend.main import create_app
from backend.services.workspace import WorkspaceError, WorkspaceStore
from backend.tests.fake_provider import FakeProvider


def client(workspace=None) -> TestClient:
    registry = Registry({a: FakeProvider() for a in AssetClass})
    return TestClient(create_app(registry, workspace))


def test_missing_file_reads_empty(tmp_path):
    assert WorkspaceStore(tmp_path / "w.json").read() == {}


def test_update_sets_and_removes_keys(tmp_path):
    store = WorkspaceStore(tmp_path / "data" / "w.json")
    store.update({"monkcharts.theme": "mono", "monkcharts.symbols": [{"symbol": "X"}]})
    store.update({"monkcharts.theme": None, "monkcharts.view": {"timeframe": "1d"}})
    assert store.read() == {
        "monkcharts.symbols": [{"symbol": "X"}],
        "monkcharts.view": {"timeframe": "1d"},
    }
    raw = json.loads((tmp_path / "data" / "w.json").read_text())
    assert raw["version"] == 1


def test_previous_file_kept_as_backup(tmp_path):
    path = tmp_path / "w.json"
    store = WorkspaceStore(path)
    store.update({"monkcharts.a": 1})
    store.update({"monkcharts.a": 2})
    assert json.loads(path.with_name("w.json.bak").read_text())["entries"] == {"monkcharts.a": 1}
    assert [p.name for p in tmp_path.iterdir() if p.suffix == ".tmp"] == []


@pytest.mark.parametrize("key", ["theme", "other.key", "monkcharts." + "x" * 300, ""])
def test_rejects_keys_outside_the_app(tmp_path, key):
    store = WorkspaceStore(tmp_path / "w.json")
    with pytest.raises(WorkspaceError):
        store.update({key: 1})
    assert not (tmp_path / "w.json").exists()


def test_unreadable_file_is_never_written_over(tmp_path):
    path = tmp_path / "w.json"
    path.write_text("{not json")
    store = WorkspaceStore(path)
    with pytest.raises(WorkspaceError, match="w.json.bak"):
        store.read()
    with pytest.raises(WorkspaceError):
        store.update({"monkcharts.a": 1})
    with pytest.raises(WorkspaceError):
        store.replace({"monkcharts.a": 1})
    assert path.read_text() == "{not json"


def test_newer_version_is_refused(tmp_path):
    path = tmp_path / "w.json"
    path.write_text(json.dumps({"version": 99, "entries": {}}))
    with pytest.raises(WorkspaceError, match="newer"):
        WorkspaceStore(path).read()


def test_endpoints_round_trip(tmp_path):
    c = client(tmp_path / "w.json")
    assert c.get("/api/workspace").json() == {"version": 1, "entries": {}}
    entries = {"monkcharts.notes": {"crypto:BTC/USD": {"text": "a", "edited": 1}}}
    assert c.patch("/api/workspace", json={"entries": entries}).status_code == 204
    assert c.get("/api/workspace").json()["entries"] == entries
    c.patch("/api/workspace", json={"entries": {"monkcharts.notes": None}})
    assert c.get("/api/workspace").json()["entries"] == {}


def test_bad_key_is_a_400(tmp_path):
    c = client(tmp_path / "w.json")
    response = c.patch("/api/workspace", json={"entries": {"nope": 1}})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "workspace_error"


def test_export_and_import(tmp_path):
    c = client(tmp_path / "w.json")
    c.patch("/api/workspace", json={"entries": {"monkcharts.a": 1, "monkcharts.b": 2}})
    exported = c.get("/api/workspace/export")
    assert "attachment" in exported.headers["content-disposition"]
    file = exported.json()

    other = client(tmp_path / "other.json")
    other.patch("/api/workspace", json={"entries": {"monkcharts.c": 3}})
    assert other.put("/api/workspace", json=file).status_code == 204
    assert other.get("/api/workspace").json()["entries"] == {"monkcharts.a": 1, "monkcharts.b": 2}
    assert other.put("/api/workspace", json={"entries": {}}).status_code == 400


def test_without_a_workspace_the_endpoints_say_so():
    c = client()
    assert c.get("/api/workspace").status_code == 503
    assert c.patch("/api/workspace", json={"entries": {}}).status_code == 503


def test_user_file_sits_next_to_the_workspace(tmp_path):
    c = client(tmp_path / "w.json")
    assert c.get("/api/user").json() == {"version": 1, "entries": {}}
    entries = {"monkcharts.user.indicatorDefaults": {"rsi": {"inputs": {"length": 9}}}}
    assert c.patch("/api/user", json={"entries": entries}).status_code == 204
    assert c.get("/api/user").json()["entries"] == entries
    saved = json.loads((tmp_path / "user.json").read_text())
    assert saved == {"version": 1, "entries": entries}
    assert c.get("/api/workspace").json()["entries"] == {}  # kept apart


def test_user_and_workspace_keys_stay_in_their_own_file(tmp_path):
    c = client(tmp_path / "w.json")
    assert c.patch("/api/user", json={"entries": {"monkcharts.notes": 1}}).status_code == 400
    response = c.patch("/api/workspace", json={"entries": {"monkcharts.user.x": 1}})
    assert response.status_code == 400


def test_without_a_workspace_the_user_endpoints_say_so():
    c = client()
    assert c.get("/api/user").status_code == 503
    assert c.patch("/api/user", json={"entries": {}}).status_code == 503


def test_keys_saved_under_the_old_name_are_read_under_the_new_one(tmp_path):
    path = tmp_path / "w.json"
    old = {"chartdesk.notes": {"crypto:X": {"text": "n"}}, "chartdesk.theme": "mono"}
    path.write_text(json.dumps({"version": 1, "entries": old}))
    store = WorkspaceStore(path)
    renamed = {"monkcharts.notes": {"crypto:X": {"text": "n"}}, "monkcharts.theme": "mono"}
    assert store.read() == renamed
    assert json.loads(path.read_text())["entries"] == old  # reading does not write

    store.update({"monkcharts.theme": "dark"})
    assert json.loads(path.read_text())["entries"] == renamed | {"monkcharts.theme": "dark"}
    assert json.loads(path.with_name("w.json.bak").read_text())["entries"] == old


def test_a_key_saved_under_both_names_keeps_the_new_ones_value(tmp_path):
    path = tmp_path / "w.json"
    both = {"monkcharts.a": "new", "chartdesk.a": "old"}
    path.write_text(json.dumps({"version": 1, "entries": both}))
    assert WorkspaceStore(path).read() == {"monkcharts.a": "new"}


def test_old_name_settings_and_exports_are_accepted(tmp_path):
    (tmp_path / "user.json").write_text(
        json.dumps({"version": 1, "entries": {"chartdesk.user.x": 1}})
    )
    c = client(tmp_path / "w.json")
    assert c.get("/api/user").json()["entries"] == {"monkcharts.user.x": 1}
    exported = {"version": 1, "entries": {"chartdesk.a": 1}}
    assert c.put("/api/workspace", json=exported).status_code == 204
    assert c.get("/api/workspace").json()["entries"] == {"monkcharts.a": 1}
