// Every indicator script, in the order of the Indicators menu: LSMA, SMMA and
// Ichimoku first (the three from before F10), then the rest by name.
//
// Each file here holds the scripts of one category, one `export const` each, and
// every export of every file is loaded: a new script needs no entry here. To find
// one, search for its menu name or type, e.g. from the repo root:
//   grep -rn "type: 'rsi'" frontend/src/indicators/scripts

import type { ScriptDef } from '../script';

const files = import.meta.glob<Record<string, ScriptDef>>(['./*.ts', '!./index.ts'], { eager: true });
const FIRST = ['lsma', 'smma', 'ichimoku'];

const all = Object.values(files).flatMap((file) => Object.values(file));
const rank = (script: ScriptDef): number => {
  const at = FIRST.indexOf(script.type);
  return at === -1 ? FIRST.length : at;
};

export const SCRIPTS: ScriptDef[] = all.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));

const types = new Set(SCRIPTS.map((script) => script.type));
if (types.size !== SCRIPTS.length) throw new Error('Two indicator scripts share a type');
