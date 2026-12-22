#!/usr/bin/env node
/**
 * qa-mobile-overflow-20261221.test.mjs — QA fondateur 2026-12-21.
 * Preuves Chromium réel 390 px sur bot-wow.com (main 8c560ac) :
 * 1. CTA d'achat tronqués des deux côtés dans les cartes pricing
 *    home/buy (toutes locales) : .btn nowrap, scrollWidth 283 >
 *    clientWidth 231, libellé visible « et the Planner — 9,00 € onc ».
 * 2. Hero /fr/compare coupé à droite (hero-copy right=411 > 390) :
 *    le badge long en nowrap imposait sa largeur min-content.
 * 3. Menu de langues ouvert d'office sur mobile, par-dessus le
 *    contenu, sur les 20 pages sans lang-suggest.js (demo, compare,
 *    modules, roadmap, success, cancel, compatibility, fishing,
 *    getting-started, 404 — EN + FR) : le script est le seul à
 *    fermer le <details open> sous 600 px.
 * 4. Page 404 servie sans CSS à toute profondeur > 0 (assets en
 *    chemin relatif ./assets ou ../assets résolus sous le préfixe
 *    demandé, ex. /fr/assets/... en 404, logo géant).
 * 5. Statistique hero « 4 spots · 104 u » : unité illisible.
 * Prix inchangés (9 € / 29 € une fois), checkout inchangé.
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
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}
console.log('=== QA MOBILE 2026-12-21 : CTA / HERO / LANGUE / 404 ===');

const css = read('assets/pixel-skin.css');
check('CSS mobile : .btn peut passer à la ligne, plafonné à 100 %',
  /@media \(max-width:760px\)\{[^}]*\.btn\{white-space:normal[^}]*max-width:100%\}/s.test(css));
check('CSS mobile : grille hero immunisée contre le min-content',
  css.includes('.hero .w{grid-template-columns:minmax(0,1fr)}')
  && css.includes('.hero-copy{min-width:0}'));
check('CSS mobile : badge peut se replier',
  /\.badge\{white-space:normal;max-width:100%/.test(css));

const pages = ['404.html','cancel.html','compare.html','compatibility.html','demo.html',
  'fishing.html','getting-started.html','modules.html','roadmap.html','success.html',
  'fr/404.html','fr/cancel.html','fr/compare.html','fr/compatibility.html','fr/demo.html',
  'fr/fishing.html','fr/getting-started.html','fr/modules.html','fr/roadmap.html','fr/success.html'];
for (const p of pages) {
  check(`${p} charge lang-suggest.js (menu langue fermé sur mobile)`,
    /assets\/lang-suggest\.js\?v=[0-9a-z]+/.test(read(p)));
}

for (const p of ['404.html', 'fr/404.html']) {
  const html = read(p);
  check(`${p} : aucun asset en chemin relatif`,
    !/(?:href|src)="(?:\.\/|\.\.\/)assets\//.test(html));
  check(`${p} : assets en chemin absolu stampé`,
    /href="\/assets\/style\.css\?v=[0-9a-z]+"/.test(html));
}

const units = { 'index.html':'units', 'fr/index.html':'unités', 'de/index.html':'Einheiten',
  'es/index.html':'unidades', 'it/index.html':'unità', 'pl/index.html':'jednostek',
  'pt-br/index.html':'unidades', 'ru/index.html':'единиц' };
for (const [p, u] of Object.entries(units)) {
  check(`${p} : unité de distance explicite (${u}), plus de « u » seul`,
    read(p).includes(`</b> ${u}</p>`) && !read(p).includes('</b> u</p>'));
}

check('versionne-assets gère les chemins absolus /assets (404)',
  read('scripts/versionne-assets.mjs').includes('(?:\\\\.\\\\./|\\\\./|/)?assets/'));

if (failures) { console.log(`\n${failures} échec(s)`); process.exit(1); }
console.log('\nQA mobile 2026-12-21 : tous les contrôles passent.');
