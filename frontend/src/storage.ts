// Every piece of saved state goes through here: the symbol list, drawings,
// indicators, the view, the theme. Today it is the browser's localStorage; PLAN.md
// F5 moves it to a file on the backend by changing only this module.
//
// Reads never throw: missing, unreadable or blocked storage reads as `undefined`.
// Writes that fail (storage full or blocked) are dropped; the app keeps running.

/** The saved value, parsed from JSON, or undefined. */
export function load(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? undefined : (JSON.parse(raw) as unknown);
  } catch {
    return undefined;
  }
}

export function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // full or blocked
  }
}

export function forget(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // blocked
  }
}

/** A plain string, for values read before the scripts load (the theme in index.html). */
export function loadText(key: string): string | undefined {
  try {
    return localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

export function saveText(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // full or blocked
  }
}
