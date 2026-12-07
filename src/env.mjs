// Minimal .env loader (zero dependencies). Reads KEY=value lines from a
// local .env file if present; real environment variables always win.
// The .env file is gitignored and must never be committed.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function loadEnv(dir = join(fileURLToPath(new URL('.', import.meta.url)), '..')) {
  const path = join(dir, '.env');
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || line.trimStart().startsWith('#')) continue;
    const [, key, raw] = m;
    if (process.env[key] === undefined) {
      process.env[key] = raw.replace(/^["']|["']$/g, '');
    }
  }
}
