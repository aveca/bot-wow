#!/usr/bin/env node
/**
 * mbar-buy-zone-20261229.test.mjs — la barre flottante (.mbar) ne doit jamais
 * recouvrir les cartes tarifaires ni les boutons de paiement.
 *
 * Constat visiteur 2026-12-29 (desktop 1365x647, /buy#offer-studio) : la
 * barre bas-droite masquait partiellement « Pay 29,00 € with Stripe »
 * (libellé tronqué). Règle ajoutée dans wireActionBar : la barre se tait dès
 * qu'une zone d'achat (.price-wrap / .pay-link) est à l'écran, en plus de la
 * règle hero existante. Aucun prix, lien Stripe ou checkout n'est touché.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

console.log('=== MBAR : SILENCE SUR LES ZONES D ACHAT ===');

const js = readFileSync(join(REPO, 'assets', 'app.js'), 'utf8');
const buy = readFileSync(join(REPO, 'buy.html'), 'utf8');

const fnStart = js.indexOf('function wireActionBar');
const fnEnd = js.indexOf('/* ---', fnStart + 1);
const fn = (fnStart >= 0 && fnEnd > fnStart) ? js.slice(fnStart, fnEnd) : '';
check('wireActionBar extractible (non-vacuité)', fn.length > 400);
check('les zones d achat sont sélectionnées (.price-wrap, .pay-link)',
  /querySelectorAll\('\.price-wrap, \.pay-link'\)/.test(fn));
check('chaque zone d achat est observée',
  /for \(const zone of buyZones\) io\.observe\(zone\)/.test(fn));
check('une zone visible masque la barre (visibleBuyZones)',
  /visibleBuyZones\.add\(e\.target\)/.test(fn)
  && /heroVisible \|\| visibleBuyZones\.size > 0/.test(fn));
check('la règle hero reste en place (ratio > 0.15)',
  /e\.isIntersecting && e\.intersectionRatio > 0\.15/.test(fn));
check('le repli sans IntersectionObserver applique la même règle',
  /ratioVisible\(zone\) > 0/.test(fn));
check('buy.html porte bien les zones observées',
  /class="price-wrap"/.test(buy) && /class="[^"]*pay-link/.test(buy));
check('aucun lien Stripe modifié par ce correctif (2 liens, inchangés)',
  (buy.match(/https:\/\/buy\.stripe\.com\//g) || []).length === 2);

if (failures > 0) {
  console.log(`\n${failures} échec(s)`);
  process.exit(1);
}
console.log('\nTous les contrôles passent.');
