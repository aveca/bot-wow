#!/usr/bin/env node
/**
 * assets-ignore.test.mjs — le Worker sert la racine du depot comme assets
 * statiques ([assets] directory = "./" dans wrangler.toml). La seule liste
 * d'exclusion est .assetsignore (mecanisme officiel Wrangler, style gitignore).
 *
 * Regression : PR #232 a ajoute .git/ et .wrangler/ mais ecrivait un BOM
 * UTF-8 devant la premiere ligne (`dist/`), ce qui desactivait cette regle.
 * Ce test verrouille les exclusions et l'absence de BOM. Aucun upload,
 * aucun secret, aucun deploiement : lecture seule du fichier versionne.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

console.log('=== EXCLUSIONS D\'ASSETS WORKER (.assetsignore) ===');

const file = path.join(REPO, '.assetsignore');
check('.assetsignore present', fs.existsSync(file));
if (fs.existsSync(file)) {
  const raw = fs.readFileSync(file);
  check('aucun BOM UTF-8 en tete de .assetsignore',
    !(raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf));

  const lines = raw.toString('utf8').split(/\r?\n/);
  const patterns = lines.filter((l) => l.length > 0 && !l.startsWith('#'));
  for (const required of ['dist/', '.git/', '.wrangler/']) {
    check(`regle exacte presente : ${required}`, patterns.includes(required),
      `(regles : ${patterns.join(', ')})`);
  }
  check('premiere regle = dist/ sans caractere parasite', patterns[0] === 'dist/',
    `(trouve : ${JSON.stringify(patterns[0])})`);
}

console.log(failures === 0 ? '\nASSETS IGNORE : OK' : `\nASSETS IGNORE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
