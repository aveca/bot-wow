#!/usr/bin/env node
/**
 * companion-upsell-price.test.mjs — upsell honnête aux limites du compagnon
 * (cycle MVP 2026-12-20).
 *
 * Baseline : les 4 messages de limite (export, listes, chargement, journal)
 * disaient seulement « Reserved for … See the offers », sans prix ni
 * segmentation, au moment exact où l'utilisateur touche la limite.
 * Vérifie prix inchangés (Planner 9,00 € / Studio 29,00 €, delta explicite
 * « 20 euros more »), segmentation d'usage, liens ./buy conservés et
 * compteur de capacité inchangé. Aucune fausse urgence, aucun avis inventé.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const html = fs.readFileSync(path.join(REPO, 'companion.html'), 'utf8');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

console.log('=== COMPAGNON : UPSELL AUX LIMITES (PRIX + SEGMENTATION) ===');

const upsell = (id) => (html.match(new RegExp(`<p class="upsell" id="${id}" hidden>([\\s\\S]*?)</p>`)) || [])[1] || '';

const exp = upsell('export-upsell');
check('export : Planner 9,00 € une fois, 12 spots, une route',
  exp.includes('Planner (9,00 € once, 12 spots, one route)'), exp);
check('export : Studio 29,00 € une fois, 40 spots, plusieurs routes + journal',
  exp.includes('Studio (29,00 € once, 40 spots, several routes + journal)'), exp);

for (const id of ['save-upsell', 'load-upsell', 'journal-upsell']) {
  const block = upsell(id);
  check(`${id} : Studio 29,00 € une fois`, block.includes('Studio (29,00 € once'), block);
  check(`${id} : delta explicite 20 euros`, block.includes('20 euros more than Planner'), block);
  check(`${id} : lien ./buy ancré Studio (S3)`, block.includes('<a href="./buy#studio" data-upsell='), block);
  check(`${id} : aucune fausse urgence`,
    !/limited|hurry|only today|last chance/i.test(block), block);
}
check('export : lien ./buy ancré Planner (S3)', exp.includes('<a href="./buy#offer-planner" data-upsell="export">'), exp);

check('compteur capacité : prix au point de décision (2026-12-28)',
  html.includes('"Planner 12 spots · 9,00 € once · Studio 40 spots · 29,00 € once"'));
check('aucun prix fantôme 20 €', !/20\s?€/.test(html));
check('aucun lien Stripe direct ajouté', !html.includes('buy.stripe.com'));

console.log(failures === 0 ? '\nCOMPAGNON UPSELL : OK' : `\nCOMPAGNON UPSELL : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
