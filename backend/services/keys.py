"""The provider keys typed into the app's keys dialog, kept in one env file of
KEY=VALUE lines, readable by its owner only (mode 600). From source that file is `.env`
in the repo root, where only the lines of these keys are changed; in Docker it is in a
volume Docker itself keeps (compose.yaml). Why: docs/adr/0015.

A key set in the real environment wins and cannot be changed here. The keys in the file
fill in the rest, by going into the process environment, where each provider's
`from_env` reads them. Nothing here returns, prints or logs a secret value.
"""

import os
import tempfile
from collections.abc import Iterable, MutableMapping
from dataclasses import asdict
from pathlib import Path
from typing import Any

from backend.core.registry import KeyField
from backend.core.settings import parse_line, read_env

MAX_VALUE_LENGTH = 500


class KeysError(Exception):
    """A change that cannot be made, or a file that cannot be read. The message says which."""


def rewritten(text: str, changes: dict[str, str | None]) -> str:
    """An env file's text with these keys set; None empties a key's line. Every other
    line stays as it is. A key with no line yet gets one at the end."""
    lines: list[str] = []
    written: set[str] = set()
    for line in text.splitlines():
        name = (parse_line(line) or ("",))[0]
        if name not in changes:
            lines.append(line)
        elif name not in written:  # a second line for the same key is dropped
            written.add(name)
            lines.append(_line(name, changes[name]))
    for name, value in changes.items():
        if name not in written and value is not None:
            lines.append(_line(name, value))
    return "\n".join(lines) + "\n"


def _line(name: str, value: str | None) -> str:
    plain = f"{name}={value or ''}"
    # Quoted only when reading it back plain would give another value.
    return plain if parse_line(plain) == (name, value or "") else f'{name}="{value}"'


class SavedKeys:
    def __init__(
        self,
        path: Path,
        fields: Iterable[KeyField],
        environ: MutableMapping[str, str] = os.environ,
    ) -> None:
        self.path = path
        self._fields = {field.name: field for field in fields}
        self._environ = environ
        # Read before any key from the file goes in: what the environment itself sets.
        self._outside = frozenset(n for n in self._fields if environ.get(n, "").strip())
        try:
            self._saved = self._keys_in(self._text())
        except KeysError:
            self._saved = {}  # the dialog says why when a change is tried
        self._apply()

    def status(self, fields: Iterable[KeyField]) -> list[dict[str, Any]]:
        """For the dialog: each field, whether it is set and where. The value itself only
        for a field that is not secret."""
        out = []
        for field in fields:
            where = self._where(field.name)
            item = {**asdict(field), "set": where is not None, "from": where}
            if where and not field.secret:
                item["value"] = self._environ.get(field.name, "").strip()
            out.append(item)
        return out

    def update(self, changes: dict[str, str | None]) -> None:
        """Save each name's value; None or an empty value removes the saved one."""
        cleaned = {name: self._checked(name, value) for name, value in changes.items()}
        text = rewritten(self._text(), cleaned)
        self._write(text)
        self._saved = self._keys_in(text)
        self._apply()

    def _where(self, name: str) -> str | None:
        if name in self._outside:
            return "environment"
        return "saved" if name in self._saved else None

    def _checked(self, name: str, value: str | None) -> str | None:
        field = self._fields.get(name)
        if field is None:
            raise KeysError(f"Not a key this app uses: {str(name)[:60]}")
        if name in self._outside:
            raise KeysError(f"{name} is set in the environment. Change it there.")
        value = (value or "").strip()
        if not value:
            return None
        if len(value) > MAX_VALUE_LENGTH or not value.isprintable():
            raise KeysError(f"{field.label}: too long, or holds a character a key cannot have.")
        if field.choices and value not in field.choices:
            raise KeysError(f"{field.label}: must be one of {', '.join(field.choices)}.")
        return value

    def _apply(self) -> None:
        """Put the file's keys in the environment, and take out the ones no longer in it."""
        for name in self._fields:
            if name in self._outside:
                continue
            if name in self._saved:
                self._environ[name] = self._saved[name]
            else:
                self._environ.pop(name, None)

    def _keys_in(self, text: str) -> dict[str, str]:
        """This app's keys among the file's lines; an empty value is no key."""
        found = read_env(text)
        return {name: found[name] for name in self._fields if found.get(name)}

    def _text(self) -> str:
        try:
            return self.path.read_text(encoding="utf-8")
        except FileNotFoundError:
            return ""
        except (OSError, ValueError):
            raise KeysError(f"Cannot read {self.path.name}.") from None

    def _write(self, text: str) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        # mkstemp makes the file readable by its owner only, and the rename keeps that.
        fd, temp = tempfile.mkstemp(dir=self.path.parent, prefix=self.path.name, suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as file:
                file.write(text)
                file.flush()
                os.fsync(file.fileno())
            os.replace(temp, self.path)
        except BaseException:
            Path(temp).unlink(missing_ok=True)
            raise
