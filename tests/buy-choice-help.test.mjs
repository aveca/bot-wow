#!/usr/bin/env node
/**
 * buy-choice-help.test.mjs — aide au choix Free/Planner/Studio sur /buy
 * (cycle MVP 2026-12-20).
 *
 * Baseline : deux cartes de prix égales, l'échelle Free/Planner/Studio
 * seulement après le paiement (#tier-scale), aucune aide au choix par
 * usage avant les boutons Stripe.
 * Vérifie le bloc de segmentation avant les cartes, prix inchangés,
 * delta explicite, liens d'ancre vers les cartes existantes et liens
 * Stripe inchangés (comptés, jamais modifiés ici).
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

console.log('=== /BUY : AIDE AU CHOIX FREE / PLANNER / STUDIO ===');

for (const { page, free, planner, studio, delta } of [
  { page: 'buy.html', free: 'Free companion: 4 spots', planner: 'Planner 9,00 € once: 12 spots and export', studio: 'Studio 29,00 € once', delta: '20 euros more than Planner' },
  { page: 'fr/buy.html', free: 'Compagnon gratuit : 4 spots', planner: 'Planner 9,00 € une fois : 12 spots et export', studio: 'Studio 29,00 € une fois', delta: '20 euros de plus que Planner' },
]) {
  const html = read(page);
  const block = (html.match(/<div class="honest-note" data-buy-choice[\s\S]*?<\/div>/) || [])[0] || '';
  check(`${page} : bloc aide au choix présent`, block.length > 0);
  check(`${page} : bloc avant les cartes de prix`,
    html.indexOf('data-buy-choice') !== -1 && html.indexOf('data-buy-choice') < html.indexOf('class="price-wrap"'));
  check(`${page} : palier gratuit décrit`, block.includes(free), block.slice(0, 160));
  check(`${page} : Planner segmenté prix inclus`, block.includes(planner));
  check(`${page} : Studio segmenté prix inclus`, block.includes(studio));
  check(`${page} : delta explicite`, block.includes(delta));
  check(`${page} : aucun mini-CTA redondant vers les cartes juste dessous`,
    !block.includes('buy-choice-planner') && !block.includes('buy-choice-studio'));
  check(`${page} : aucun prix fantôme 20 €`, !/20\s?€/.test(html));
  check(`${page} : aucune fausse urgence dans le bloc`,
    !/limited|hurry|only today|offre limitée|dernier jour/i.test(block));
  check(`${page} : boutons Stripe Planner/Studio toujours présents`,
    html.includes('data-cta-id="planner-buy"') && html.includes('data-cta-id="studio-buy"'));
}

console.log(failures === 0 ? '\n/BUY AIDE AU CHOIX : OK' : `\n/BUY AIDE AU CHOIX : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
