#!/usr/bin/env node
/**
 * companion-upsell-price-anchor.test.mjs — cycle S3 du plan CEO
 * (2026-12-20) : upsell compagnon aux limites, prix + ancre + mesure.
 *
 * BASELINE : l'upsell aux limites existait (cap spots avec prix,
 * paywall_open/blocked/cta_click), mais les lignes export/listes/
 * journal disaient seulement « Reserved for Studio. See the offers »
 * vers ./buy générique, sans prix, sans ancre sur le plan concerné et
 * sans aucun événement au clic — limite→/buy inmesurable sur ces
 * actions. Métrique J+7 : paywall_blocked{step} → paywall_cta_click
 * {step} par action (export|save_list|load|journal).
 *
 * CE QUE CE TEST VERROUILLE :
 *   1. chaque ligne upsell porte le prix canonique du plan qui débloque
 *      l'action (Planner 9,00 € export ; Studio 29,00 € listes/journal)
 *      et un lien direct vers l'ancre du plan sur /buy ;
 *   2. le clic émet paywall_cta_click avec step = action (même
 *      événement que le cap spots, aucun événement nouveau) ;
 *   3. limites et prix inchangés (FREE 4 / PLANNER 12 / STUDIO 40),
 *      aucun Payment Link Stripe dans le compagnon.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const html = fs.readFileSync(path.join(REPO, 'companion.html'), 'utf8');
const buy = fs.readFileSync(path.join(REPO, 'buy.html'), 'utf8');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}

console.log('=== COMPAGNON : UPSELL AUX LIMITES (PRIX + ANCRE + MESURE) ===');

const LINES = [
  ['export-upsell', 'export', './buy#offer-planner', 'Get Planner — 9,00 € once'],
  ['save-upsell', 'save_list', './buy#studio', 'Get Studio — 29,00 € once'],
  ['load-upsell', 'load', './buy#studio', 'Get Studio — 29,00 € once'],
  ['journal-upsell', 'journal', './buy#studio', 'Get Studio — 29,00 € once'],
];
for (const [id, step, href, label] of LINES) {
  const line = (html.match(new RegExp(`<p class="upsell" id="${id}"[\\s\\S]*?</p>`)) || [''])[0];
  check(`${id} : prix + libellé plan`, line.includes(label));
  check(`${id} : ancre directe ${href}`, line.includes(`href="${href}"`));
  check(`${id} : data-upsell="${step}"`, line.includes(`data-upsell="${step}"`));
}

// Les ancres existent réellement sur /buy.
check('/buy expose #offer-planner', buy.includes('id="offer-planner"'));
check('/buy expose #studio', buy.includes('id="studio"'));

// Mesure du clic, même événement que le cap.
check('clic upsell -> paywall_cta_click step=action',
  /querySelectorAll\("a\[data-upsell\]"\)/.test(html) &&
  /botwowTrack\("paywall_cta_click", \{ step: a\.getAttribute\("data-upsell"\) \}\)/.test(html));

// Limites et prix inchangés, pas de checkout direct dans le compagnon.
check('limites FREE/PLANNER/STUDIO inchangées', /const FREE = 4, PLANNER = 12, STUDIO = 40;/.test(html));
check('aucun Payment Link Stripe dans companion.html', !html.includes('buy.stripe.com'));

if (failures) { console.error(`\n${failures} échec(s)`); process.exit(1); }
console.log('\nUPSELL COMPAGNON : OK');
