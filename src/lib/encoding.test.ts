import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/** Every text file in the app is valid UTF-8, so no screen shows a broken character ("Saving photo…" did, 8 Dec). */
it('source files are valid UTF-8', () => {
  const bad: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) { walk(path); continue; }
      if (!/\.(tsx?|jsx?|css|html|json|md)$/.test(name)) continue;
      try { new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path)); } catch { bad.push(path); }
    }
  };
  walk('src');
  walk('api');
  expect(bad).toEqual([]);
});
