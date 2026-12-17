"""The owner's saved analyses in one JSON file: the symbol list, drawings, indicators,
notes, the view and the theme, as key -> value pairs written by the frontend's
`storage.ts`. Never market data or secrets.

The owner's own settings, which apply to every symbol (an indicator's or drawing's
defaults, later saved layouts), go in a second file of the same shape, `user.json`
next to the workspace file, with keys under `monkcharts.user.`.

File shape: {"version": 1, "entries": {key: value}}. Every write goes to a temporary
file that replaces the real one, and the previous file is kept as `<name>.bak`. A file
that cannot be read is never written over: every call fails until it is fixed or
restored from the backup.

The app was called chartdesk until 2026-12-16. Keys saved under that name are read as
the same keys under this one (`current_key`), in a file on disk and in an imported one;
the file is rewritten with the new keys at its next save.
"""

import json
import os
import shutil
import tempfile
import threading
from collections.abc import Callable
from pathlib import Path
from typing import Any

VERSION = 1
KEY_PREFIX = "monkcharts."
USER_PREFIX = "monkcharts.user."
OLD_KEY_PREFIX = "chartdesk."
MAX_KEY_LENGTH = 200


class WorkspaceError(Exception):
    """The file cannot be read, or a change is malformed. The message says which."""


def current_key(key: str) -> str:
    """A key saved under the app's old name, as it is spelled now. Others unchanged."""
    if key.startswith(OLD_KEY_PREFIX):
        return KEY_PREFIX + key[len(OLD_KEY_PREFIX) :]
    return key


def valid_key(key: object) -> bool:
    """A workspace key: the app's, and not one of the user file's."""
    return (
        isinstance(key, str)
        and key.startswith(KEY_PREFIX)
        and not key.startswith(USER_PREFIX)
        and len(key) <= MAX_KEY_LENGTH
    )


def valid_user_key(key: object) -> bool:
    return isinstance(key, str) and key.startswith(USER_PREFIX) and len(key) <= MAX_KEY_LENGTH


def parse_entries(raw: Any, valid: Callable[[object], bool] = valid_key) -> dict[str, Any]:
    """The entries of a whole workspace file (for import), checked."""
    if not isinstance(raw, dict) or not isinstance(raw.get("entries"), dict):
        raise WorkspaceError('not a workspace file: expected {"version": 1, "entries": {...}}')
    version = raw.get("version")
    if not isinstance(version, int) or version < 1:
        raise WorkspaceError("not a workspace file: missing version")
    if version > VERSION:
        raise WorkspaceError(f"workspace version {version} is newer than this app ({VERSION})")
    saved = raw["entries"]
    # Old-name keys first, so a key saved under both names keeps the new one's value.
    old = {current_key(k): v for k, v in saved.items() if k.startswith(OLD_KEY_PREFIX)}
    entries = old | {k: v for k, v in saved.items() if not k.startswith(OLD_KEY_PREFIX)}
    bad = [key for key in entries if not valid(key)]
    if bad:
        raise WorkspaceError(f"bad key: {bad[0][:60]!r}")
    return entries


class WorkspaceStore:
    def __init__(self, path: Path, valid: Callable[[object], bool] = valid_key) -> None:
        self.path = path
        self.valid = valid
        self.backup = path.with_name(path.name + ".bak")
        self._lock = threading.Lock()

    def read(self) -> dict[str, Any]:
        with self._lock:
            return self._read()

    def update(self, changes: dict[str, Any]) -> None:
        """Set each key to its value; a value of None removes the key."""
        bad = [key for key in changes if not self.valid(key)]
        if bad:
            raise WorkspaceError(f"bad key: {bad[0][:60]!r}")
        with self._lock:
            entries = self._read()
            for key, value in changes.items():
                if value is None:
                    entries.pop(key, None)
                else:
                    entries[key] = value
            self._write(entries)

    def replace(self, entries: dict[str, Any]) -> None:
        """Everything at once (import). The old file is kept as the backup."""
        with self._lock:
            self._read()  # refuse to replace a file that cannot be read
            self._write(entries)

    def export(self) -> dict[str, Any]:
        return {"version": VERSION, "entries": self.read()}

    def _read(self) -> dict[str, Any]:
        if not self.path.exists():
            return {}
        try:
            return parse_entries(json.loads(self.path.read_text(encoding="utf-8")), self.valid)
        except (OSError, ValueError, WorkspaceError) as exc:
            raise WorkspaceError(
                f"cannot read {self.path.name} ({exc}); fix it or restore {self.backup.name}"
            ) from exc

    def _write(self, entries: dict[str, Any]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        text = json.dumps({"version": VERSION, "entries": entries}, ensure_ascii=False, indent=1)
        fd, temp = tempfile.mkstemp(dir=self.path.parent, prefix=self.path.name, suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as file:
                file.write(text)
                file.flush()
                os.fsync(file.fileno())
            if self.path.exists():
                shutil.copy2(self.path, self.backup)
            os.replace(temp, self.path)
        except BaseException:
            Path(temp).unlink(missing_ok=True)
            raise
