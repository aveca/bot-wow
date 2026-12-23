// tests/audit-classes-exit.test.mjs
// Regression : `npm run audit:css` doit ECHOUER sur une NOUVELLE classe HTML non
// definie dans le CSS. Avant le correctif, le script affichait les classes
// manquantes mais sortait toujours en 0 (CI verte malgre la regression).
// Le passif existant est fige dans scripts/audit-classes-baseline.json.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';

const script = path.resolve('scripts/audit-classes.mjs');

function runFixture(html, css, { baseline = null, args = [] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-classes-'));
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'assets', 'style.css'), css);
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  if (baseline !== null) {
    fs.writeFileSync(path.join(dir, 'scripts', 'audit-classes-baseline.json'),
      JSON.stringify(baseline));
  }
  return spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8' });
}

const clean = runFixture('<div class="known"></div>', '.known { color: red; }');
assert.equal(clean.status, 0, 'aucune classe manquante => exit 0');

const broken = runFixture('<div class="known missing"></div>', '.known { color: red; }');
assert.equal(broken.status, 1, 'nouvelle classe manquante => exit 1');
assert.match(broken.stdout, /missing/, 'la classe manquante est rapportee');

const baselined = runFixture('<div class="known missing"></div>', '.known { color: red; }',
  { baseline: ['missing'] });
assert.equal(baselined.status, 0, 'passif baseline connu => exit 0 (pas de blocage CI)');

const newOne = runFixture('<div class="known missing autre"></div>', '.known { color: red; }',
  { baseline: ['missing'] });
assert.equal(newOne.status, 1, 'classe hors baseline => exit 1');
assert.match(newOne.stdout, /autre/);

const written = runFixture('<div class="known missing"></div>', '.known { color: red; }',
  { args: ['--write-baseline'] });
assert.equal(written.status, 0, '--write-baseline => exit 0');
assert.ok(fs.existsSync(path.join(written.stdout.match(/Baseline ecrite : (.*?) \(/)[1])),
  'la baseline est ecrite');

// Classe definie uniquement dans un <style> inline : ne doit PAS echouer.
const inline = runFixture('<style>.inline-ok { color: blue; }</style><div class="inline-ok"></div>', '');
assert.equal(inline.status, 0, 'classe definie en inline => exit 0');

console.log('AUDIT_CLASSES_EXIT PASS');
