# The owner's work is saved in JSON files behind the backend

Drawings, indicators, the symbol list, notes and the view are saved by the backend in one JSON file, `data/workspace.json`. Per-user defaults go in a second file, `data/user.json`. The first version used the browser's `localStorage`, which ties the work to one browser and one port and is lost when browser data is cleared. SQLite was offered; the owner chose a JSON file (2026-12-10), which can be read, backed up and moved by hand.

These files hold the owner's own analyses, never market data or secrets, so they do not break the rule against a disk cache of bars (ADR 0003).

## Consequences

- All saved state goes through `frontend/src/storage.ts`, which reaches the backend only through `frontend/src/api/client.ts`. Entries are flat `monkcharts.*` keys.
- Writes are atomic, and the previous file is kept as `.bak`. A file that cannot be read, or that has a newer version number, is never written over: the page says so, and that session's changes stay in the browser.
- With two tabs open, the last save of a key wins. There is no merging.
- The user file is separate so that exporting or importing a workspace moves analyses, not preferences. Saved layouts will go there.
- `data/` is in `.gitignore`.
