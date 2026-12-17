# Provider keys are entered in the app and kept in a Docker volume

The owner types provider keys into a dialog (Workspace → Provider keys…), and the backend saves them in an env file of `KEY=VALUE` lines, readable by its owner only. In Docker that file is in a named volume that Docker itself keeps (`monkcharts_keys`), not in the folder with the saved work. From source it is `.env` in the clone, the file a developer already fills in by hand, so there is one place for keys and not two (owner, 2026-12-17). Until 2026-12-17 keys could only be set in `.env`, which needs a clone of the repo; the published Docker image has none.

The first version put a `keys.json` beside the workspace file in `~/.config/monkcharts`. The owner did not want keys sitting among their own files (2026-12-17), where a backup, a sync or a dotfiles repo can pick them up. A Docker volume is out of reach of all three, and on Linux only root can read it.

What was considered and left out:

- **The system keychain.** The app usually runs in a container, which cannot reach it; a helper on the host would be a second program to install, different on each system.
- **Hashing.** The provider needs the key itself, and a hash cannot be turned back.
- **Encrypting the file with a random key made at the first start.** That key has to be kept on the same machine. Beside the file it only hides the keys; in a Docker volume it protects nothing that keeping the keys themselves in the volume does not, and it adds an encryption library.
- **A password the owner types.** The only one that protects against someone who can run `docker` on the machine. It costs a password after every restart before stocks and FX work, and an encryption library. Not now.

A key set in the real environment wins over one in the file. The dialog shows such a key as set there, locked, so a typed key is never silently unused.

## Consequences

- No endpoint returns a secret key, not even to the page: only whether it is set and where. A value that is not secret (the OANDA account type and account ID) is shown.
- Whoever may run `docker` on the machine can read the keys. The guide says so, and recommends paper and demo account keys.
- The keys are not in any backup of the owner's files. Deleting the volume (`docker compose down -v`) means entering them again.
- The keys file is separate from the workspace and user files (ADR 0009), which still hold no secrets, so an export never carries keys. It has no `.bak` copy.
- From source the dialog rewrites `.env`: only the lines of the keys it knows; comments and every other line stay. A removed key keeps its line, emptied.
- Saved keys reach the providers through the process environment, the same way `.env` does, so the `DataProvider` protocol and each provider's `from_env` are unchanged.
- When keys change, every provider is built again, and the bar cache and the open streams made with the old ones are dropped. The page loads again.
- Keys are not checked when saved. A wrong key shows as the provider's own "rejected" message at the next request.
- In Docker no `.env` is read. `compose.yaml` no longer hands one in, so `docker inspect` shows no keys.
- This is the owner's approval that ADR 0010 asks for before credentials are stored anywhere new.
