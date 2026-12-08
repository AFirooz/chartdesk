import os

from backend.core.settings import load_env


def test_load_env_reads_values_without_overriding_the_environment(tmp_path, monkeypatch):
    env = tmp_path / ".env"
    env.write_text('# comment\nCD_A=one\nCD_B = "two words"\nCD_C=\nCD_D=keep\nnot a line\n')
    monkeypatch.setenv("CD_D", "already set")
    for key in ("CD_A", "CD_B", "CD_C"):
        monkeypatch.delenv(key, raising=False)
    load_env(env)
    assert os.environ["CD_A"] == "one"
    assert os.environ["CD_B"] == "two words"
    assert os.environ["CD_C"] == ""
    assert os.environ["CD_D"] == "already set"
    for key in ("CD_A", "CD_B", "CD_C"):
        monkeypatch.delenv(key)


def test_missing_file_is_fine(tmp_path):
    load_env(tmp_path / "nope")
