"""The keys typed into the app: the file, what the environment overrides, and the
endpoints. Made-up values only."""

import json
import stat

import pytest
from fastapi.testclient import TestClient

from backend.core.registry import KEY_FIELDS, SOURCES, KeyField, Registry
from backend.core.settings import read_env
from backend.main import create_app
from backend.services.keys import KeysError, SavedKeys, rewritten

FIELDS = [
    KeyField("X_TOKEN", "Token"),
    KeyField("X_MODE", "Mode", secret=False, choices=("a", "b")),
]


def test_saved_keys_go_into_the_environment_and_a_private_file(tmp_path):
    environ: dict[str, str] = {}
    path = tmp_path / "keys" / "keys.env"
    keys = SavedKeys(path, FIELDS, environ)
    keys.update({"X_TOKEN": "  made-up  ", "X_MODE": "b"})
    assert environ == {"X_TOKEN": "made-up", "X_MODE": "b"}
    assert path.read_text() == "X_TOKEN=made-up\nX_MODE=b\n"
    assert stat.S_IMODE(path.stat().st_mode) == 0o600
    assert [p.name for p in path.parent.iterdir()] == ["keys.env"]  # no backup, no leftovers

    again: dict[str, str] = {}
    SavedKeys(path, FIELDS, again)  # the next start
    assert again == environ


def test_status_never_holds_a_secret_value(tmp_path):
    keys = SavedKeys(tmp_path / ".env", FIELDS, {})
    assert [(f["set"], f["from"]) for f in keys.status(FIELDS)] == [(False, None), (False, None)]
    keys.update({"X_TOKEN": "made-up", "X_MODE": "a"})
    token, mode = keys.status(FIELDS)
    assert (token["set"], token["from"], "value" in token) == (True, "saved", False)
    assert (mode["from"], mode["value"], mode["choices"]) == ("saved", "a", ("a", "b"))
    assert "made-up" not in json.dumps(keys.status(FIELDS))


def test_none_or_an_empty_value_removes_a_saved_key(tmp_path):
    environ: dict[str, str] = {}
    keys = SavedKeys(tmp_path / ".env", FIELDS, environ)
    keys.update({"X_TOKEN": "made-up", "X_MODE": "a"})
    keys.update({"X_TOKEN": None, "X_MODE": " "})
    assert environ == {}
    assert (tmp_path / ".env").read_text() == "X_TOKEN=\nX_MODE=\n"
    assert not any(f["set"] for f in keys.status(FIELDS))


def test_a_hand_written_env_file_is_read_and_only_its_key_lines_change(tmp_path):
    path = tmp_path / ".env"
    path.write_text(
        "# my keys\nX_TOKEN = 'by-hand'\n\nOTHER_SETTING=kept\nX_MODE=\nX_TOKEN=second-line\n"
    )
    environ: dict[str, str] = {}
    keys = SavedKeys(path, FIELDS, environ)
    assert environ == {"X_TOKEN": "by-hand"}  # its own keys only; an empty one is not set
    token, mode = keys.status(FIELDS)
    assert (token["from"], mode["from"]) == ("saved", None)  # in the file: the dialog may change it

    keys.update({"X_TOKEN": "typed", "X_MODE": "b"})
    assert path.read_text() == "# my keys\nX_TOKEN=typed\n\nOTHER_SETTING=kept\nX_MODE=b\n"
    assert environ == {"X_TOKEN": "typed", "X_MODE": "b"}


def test_a_value_that_would_read_back_differently_is_quoted():
    assert rewritten("", {"A": "'quoted'", "B": "plain"}) == "A=\"'quoted'\"\nB=plain\n"
    assert read_env(rewritten("", {"A": "'quoted'"})) == {"A": "'quoted'"}
    assert rewritten("A=1\n", {"A": None, "B": None}) == "A=\n"  # nothing to add for B


def test_the_environment_wins_and_cannot_be_changed_here(tmp_path):
    path = tmp_path / ".env"
    path.write_text("X_TOKEN=in-file\nX_MODE=a\n")
    environ = {"X_TOKEN": "from-env"}
    keys = SavedKeys(path, FIELDS, environ)
    assert environ == {"X_TOKEN": "from-env", "X_MODE": "a"}
    token, mode = keys.status(FIELDS)
    assert (token["from"], mode["from"]) == ("environment", "saved")
    with pytest.raises(KeysError, match="set in the environment"):
        keys.update({"X_TOKEN": "other"})
    assert environ["X_TOKEN"] == "from-env" and path.read_text() == "X_TOKEN=in-file\nX_MODE=a\n"


@pytest.mark.parametrize(
    "bad",
    [
        {"OTHER": "x"},
        {"X_TOKEN": "two\nlines"},
        {"X_MODE": "x" * 501},
        {"X_MODE": "c"},
    ],
)
def test_a_bad_change_saves_nothing_not_even_its_good_part(tmp_path, bad):
    environ: dict[str, str] = {}
    keys = SavedKeys(tmp_path / ".env", FIELDS, environ)
    with pytest.raises(KeysError):
        keys.update({"X_TOKEN": "made-up"} | bad)
    assert environ == {} and not (tmp_path / ".env").exists()


# --- the endpoints ---------------------------------------------------------------------

ALPACA = ["ALPACA_API_KEY_ID", "ALPACA_API_SECRET_KEY"]


@pytest.fixture
def app(tmp_path, monkeypatch):
    """Stocks from Alpaca and crypto from Coinbase, with no keys anywhere yet."""
    for field in KEY_FIELDS:
        monkeypatch.delenv(field.name, raising=False)  # also put back after the test
    config = tmp_path / "config.toml"
    config.write_text('[providers]\ncrypto = "coinbase"\nequity = "alpaca"\n')
    keys = SavedKeys(tmp_path / ".env", KEY_FIELDS)
    return TestClient(create_app(Registry.from_config(config), keys=keys))


def enabled(app: TestClient) -> dict[str, bool]:
    return {c["asset_class"]: c["enabled"] for c in app.get("/api/asset-classes").json()}


def sources(app: TestClient) -> dict[str, dict]:
    return {source["source"]: source for source in app.get("/api/keys").json()}


def test_keys_endpoint_lists_each_source_and_what_it_needs(app):
    listed = sources(app)
    assert listed["Coinbase"] == {
        "source": "Coinbase",
        "asset_classes": ["crypto"],
        "enabled": True,
        "keys": [],
    }
    alpaca = listed["Alpaca"]
    assert (alpaca["asset_classes"], alpaca["enabled"]) == (["equity"], False)
    assert [(k["name"], k["label"], k["set"]) for k in alpaca["keys"]] == [
        ("ALPACA_API_KEY_ID", "API key ID", False),
        ("ALPACA_API_SECRET_KEY", "API secret key", False),
    ]


def test_saving_keys_sets_the_provider_up_at_once_and_removing_them_ends_it(app):
    assert enabled(app) == {"equity": False, "fx": False, "crypto": True}
    bars, streams = app.app.state.bars, app.app.state.streams

    saved = app.patch("/api/keys", json={"keys": dict.fromkeys(ALPACA, "made-up-key")})
    assert saved.status_code == 204
    alpaca = sources(app)["Alpaca"]
    assert alpaca["enabled"] and [k["from"] for k in alpaca["keys"]] == ["saved", "saved"]
    assert enabled(app)["equity"]
    # Nothing made with the old providers is kept.
    assert app.app.state.bars is not bars and app.app.state.streams is not streams
    assert "made-up-key" not in app.get("/api/keys").text

    app.patch("/api/keys", json={"keys": dict.fromkeys(ALPACA)})
    assert not sources(app)["Alpaca"]["enabled"] and not enabled(app)["equity"]


def test_a_bad_key_change_is_a_400(app):
    response = app.patch("/api/keys", json={"keys": {"PATH": "x"}})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "keys_error"


def test_without_a_keys_file_the_endpoints_say_so():
    plain = TestClient(create_app(Registry({})))
    assert plain.get("/api/keys").status_code == 503
    assert plain.patch("/api/keys", json={"keys": {}}).status_code == 503


def test_the_keys_listed_for_a_source_build_its_provider(monkeypatch):
    for name, source in SOURCES.items():
        for field in source.keys:
            monkeypatch.setenv(field.name, field.choices[0] if field.choices else "made-up")
        assert source.build().name == source.label, name
