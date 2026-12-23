#!/usr/bin/env node
/**
 * test-wiring-coverage.test.mjs — garde-fou de cablage des tests.
 *
 * Contexte : la fusion de PR #270 (merge b6b02f7) avait resolu le conflit de
 * package.json en gardant le cote main, ce qui avait perdu le cablage de
 * tests/funnel-abandonment.test.mjs et tests/funnel-coverage.test.mjs dans le
 * script npm test. Les deux fichiers existaient sur main mais aucune CI ne les
 * executait (pages.yml et ui-quality.yml lancent npm test). Ce test empeche
 * cette classe de recurrence.
 *
 * Verifie que :
 *   1. chaque fichier tests/*.test.mjs est reference dans scripts.test,
 *      sauf allow-list documentee ci-dessous ;
 *   2. chaque lanceur du script test pointe vers un fichier existant ;
 *   3. les tests d'abandon d'entonnoir restent explicitement cables.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}

console.log('=== CABLAGE DES TESTS (npm test) ===');

const pkg = JSON.parse(read('package.json'));
const chain = pkg.scripts.test;

// Allow-list documentee : tests volontairement hors du script npm test.
// VIDE depuis le 2026-12-03 : commercial-consistency.test.mjs a ete recable
// (branch p3/locale-homepages-paid-offers-20261203, rapport operationnel
// 2026-12-02-monetization-unblocking-plan.md). Tout nouveau fichier de test
// doit donc rejoindre le script npm test des sa creation.
const NOT_IN_CHAIN = new Set([
]);

const files = fs.readdirSync(path.join(REPO, 'tests'))
  .filter((f) => f.endsWith('.test.mjs'));

check(
  'inventaire des tests non vide',
  files.length > 40,
  `(${files.length} fichiers)`
);

// 1. Chaque fichier de test est cable (hors allow-list documentee)
for (const f of files) {
  if (NOT_IN_CHAIN.has(f)) continue;
  check(`tests/${f} reference dans scripts.test`, chain.includes(f));
}

// L'allow-list reste justifiee : chaque nom cite existe vraiment.
for (const f of NOT_IN_CHAIN) {
  check(
    `allow-list : tests/${f} existe (entree non fantaisiste)`,
    files.includes(f)
  );
}

// 2. Chaque lanceur du script pointe vers un fichier existant
const paths = chain.match(/tests\/[A-Za-z0-9_\-\/\.]+/g) || [];
check(
  'le script test reference des lanceurs',
  paths.length >= files.length,
  `(${paths.length} lanceurs / ${files.length} fichiers)`
);
for (const rel of paths) {
  check(
    `lanceur existant : ${rel}`,
    fs.existsSync(path.join(REPO, rel)),
    '(fichier absent du depot)'
  );
}

// 3. Non-regression directe : mesure checkout_abandoned reste couverte
for (const required of [
  'tests/funnel-abandonment.test.mjs',
  'tests/funnel-coverage.test.mjs',
]) {
  check(
    `cablage conserve : ${required}`,
    chain.includes(required),
    '(le test doit rester dans npm test)'
  );
}

console.log(failures === 0 ? '\nCABLAGE DES TESTS : OK' : `\nCABLAGE DES TESTS : ${failures} ECHEC(S)`);

// --- MARQUEUR DE VALIDATION FACTORY V3 (CYCLE 1 BOT-WOW) ---
// Mission: m_20261216_065159_c5cadb | Branche: factory/cycle1-botwow-validation
// Cycle: MISSION -> CLAIM -> SESSION UNIQUE -> EXECUTION -> TESTS -> ACK
// Preuve: aucune nouvelle session factory-recovery-* creee ; modele opencode/subq-savant-1.4-free (pas Ollama).
process.exit(failures === 0 ? 0 : 1);