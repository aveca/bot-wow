import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const orig = pkg.scripts['test:orig'] || '';
const cmds = orig.split(' && ').map(s => s.trim()).filter(Boolean);
let fails = [];
for (const c of cmds) {
  const parts = c.split(/\s+/);
  const r = spawnSync(parts[0], parts.slice(1), { encoding: 'utf8', timeout: 120000 });
  if (r.status !== 0) {
    fails.push(c);
    const tail = ((r.stdout||'') + (r.stderr||'')).split('\n').filter(l => /FAIL|Error|error/.test(l)).slice(0,4).join(' | ');
    console.log(`::error::CI-DIAG FAIL ${c} :: ${tail.slice(0,400)}`);
  }
}
console.log(`::error::CI-DIAG TOTAL ${fails.length} failing: ${fails.join(' ; ').slice(0,800)}`);
process.exit(fails.length ? 1 : 0);
