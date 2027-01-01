// Guard: BOT-WOW is information only, never a bot. Public surfaces must not
// label the demo/product a "fishing bot" / "bot de pêche", nor reference the
// retired demo-film media that carried that wording burned into its frames.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const banned = [/fishing bot/i, /bot de pêche/i, /demo-film/];
let failures = 0;

function check(rel) {
  const path = join(root, rel);
  if (!existsSync(path)) return;
  const text = readFileSync(path, 'utf8');
  for (const pattern of banned) {
    if (pattern.test(text)) {
      console.error(`FAIL ${rel}: matches ${pattern}`);
      failures += 1;
    }
  }
}

// Root + locale homepages and other public HTML at repo root / locale dirs.
for (const entry of readdirSync(root, { withFileTypes: true })) {
  if (entry.isFile() && entry.name.endsWith('.html')) check(entry.name);
  if (entry.isDirectory() && /^[a-z]{2}(-[a-z]{2})?$/.test(entry.name)) {
    for (const file of readdirSync(join(root, entry.name))) {
      if (file.endsWith('.html')) check(join(entry.name, file));
    }
  }
}
// Public JS assets.
const assets = join(root, 'assets');
if (existsSync(assets)) {
  for (const file of readdirSync(assets)) {
    if (file.endsWith('.js')) check(join('assets', file));
  }
}

if (failures > 0) {
  console.error(`no-fishing-bot-label: ${failures} failure(s)`);
  process.exit(1);
}
console.log('no-fishing-bot-label: OK');
