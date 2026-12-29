#!/usr/bin/env node
/**
 * hero-challenge-cta.test.mjs — hero relié au défi de route (cycle MVP
 * 2026-12-20).
 *
 * Baseline : CTA secondaire hero « Try the browser demo », prix hero
 * Planner seul (Studio absent du premier écran), barre sticky mobile
 * déjà présente (mbar-status ; libellé prix+once depuis la signature
 * CTA unique du 2026-12-21, voir tests/cta-signature.test.mjs).
 * Vérifie l'accroche défi étiquetée simulée EN/FR, les deux prix au
 * hero, CTA principal et sticky inchangés.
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

console.log('=== HERO : DÉFI DE ROUTE + DEUX PRIX ===');

for (const { page, demoText, priceLabel, mbarText } of [
  { page: 'index.html', demoText: 'Beat the route challenge (simulated)', priceLabel: 'Studio 29,00 € once', mbarText: 'Planner 9 € once' },
  { page: 'fr/index.html', demoText: 'Relever le défi de route (simulé)', priceLabel: 'Studio 29,00 € une fois', mbarText: 'Planner 9 € une fois' },
]) {
  const html = read(page);
  check(`${page} : CTA démo = défi étiqueté simulé`,
    html.includes(`data-cta-id="hero-demo">${demoText}</a>`));
  check(`${page} : prix Planner 9,00 € présent, bloc prix hero non répété`, html.includes('Planner 9') && !html.includes('hero__price-value">9,00 €'));
  check(`${page} : prix hero Studio affiché`, html.includes(priceLabel));
  check(`${page} : CTA principal hero inchangé`, html.includes('data-cta-id="hero-status"'));
  check(`${page} : sticky mobile signature prix+once`,
    html.includes('data-cta-id="mbar-status"') && html.includes(`>${mbarText}</a>`));
  check(`${page} : aucun prix fantôme 20 €`, !/20\s?€/.test(html));
}

console.log(failures === 0 ? '\nHERO DÉFI : OK' : `\nHERO DÉFI : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
