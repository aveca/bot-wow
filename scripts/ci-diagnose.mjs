import { spawnSync } from 'node:child_process';
const r = spawnSync('npx', ['playwright','test','--reporter=list'], { encoding:'utf8', timeout: 900000, maxBuffer: 64*1024*1024 });
const out = (r.stdout||'') + (r.stderr||'');
const lines = out.split('\n').filter(l => /✘|failed|Error:|expect\(|Timeout/.test(l)).slice(0,25);
for (const l of lines) console.log(`::error::E2E-DIAG ${l.trim().slice(0,450)}`);
console.log(`::error::E2E-DIAG exit=${r.status} lines=${lines.length}`);
process.exit(r.status || 0);
