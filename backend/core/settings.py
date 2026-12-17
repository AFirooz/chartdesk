"""Reads `.env` into the environment. Values already set in the environment win.

Only KEY=VALUE lines; `#` starts a comment line; optional quotes around the value.
Never prints or logs a value.
"""

import os
from pathlib import Path


def parse_line(line: str) -> tuple[str, str] | None:
    """The key and value of one line; None for a blank line, a comment or anything else."""
    line = line.strip()
    if not line or line.startswith("#") or "=" not in line:
        return None
    key, value = line.split("=", 1)
    key, value = key.strip(), value.strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
        value = value[1:-1]
    return key, value


def read_env(text: str) -> dict[str, str]:
    """Every KEY=VALUE line of an env file. The first line for a key wins."""
    found: dict[str, str] = {}
    for line in text.splitlines():
        parsed = parse_line(line)
        if parsed:
            found.setdefault(*parsed)
    return found


def load_env(path: Path) -> None:
    if not path.is_file():
        return
    for key, value in read_env(path.read_text()).items():
        os.environ.setdefault(key, value)
