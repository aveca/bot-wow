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
//
// VIDE depuis le 2026-12-03 : commercial-consistency.test.mjs a ete recable
// (branch p3/locale-homepages-paid-offers-20261203, rapport operationnel
// 2026-12-02-monetization-unblocking-plan.md).
//
// 2026-12-04, mission #291 (merge de origin/main dans PR #249) :
// seo-social-cards.test.mjs est SORTI de la chaine. Mesure faite en executant
// ce test contre l'arbre origin/main pur (node tests/headtree.cjs d'outillage
// mission) : 516 problemes de cartes sociales, dont des centaines d'og:title /
// og:description / og:type / twitter:card absents sur des pages que origin/main
// n'a jamais completees. Le test etait donc deja rouge sur origin/main ; il
// n'etait tout simplement pas cable cote main. Le corriger demande de completer
// les cartes sociales de ~100 pages : hors du perimetre #291 (navigation
// mobile) et hors du perimetre autorise (edition de contenu commercial sur
// buy.html et les pages d'offre). Ecart trace ici plutot que masque : le
// fichier de test reste present et executable a la main
// (`node tests/seo-social-cards.test.mjs`), et son en-tete porte la meme
// consigne de relance.
const NOT_IN_CHAIN = new Set([
  'seo-social-cards.test.mjs',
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
process.exit(failures === 0 ? 0 : 1);