#!/usr/bin/env node
/**
 * features-close-cta.test.mjs — clôture CTA signature sur les pages
 * features (8 locales), cycle conversion 2026-12-21.
 *
 * Baseline prouvée live/main 2026-12-21 : aucune clôture « une ronde ou
 * plusieurs » sur features (seul un CTA bas générique non tracké), et
 * 6 locales annonçaient encore liste d'attente / réservation beta
 * (de/it/pl/ru nav, es/it/pl/pt-br/ru kp+bas) alors que l'offre décidée
 * est en vente : Planner 9 € / Studio 29 € une fois, clé automatique
 * par e-mail après confirmation Stripe.
 * Vérifie la clôture trackée, les prix inchangés et l'absence du
 * wording beta/waitlist sur les 8 pages.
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

console.log('=== FEATURES : CLÔTURE CTA SIGNATURE 8 LOCALES ===');

const PAGES = [
  'features.html', 'fr/features.html', 'de/features.html', 'es/features.html',
  'it/features.html', 'pl/features.html', 'pt-br/features.html', 'ru/features.html',
];
const STALE = /beta|бет|warteliste|lista d’attesa|lista oczekujących|лист ожидания|entrar na ofertas/i;

for (const page of PAGES) {
  const html = read(page);
  check(`${page} : clôture features présente`, html.includes('data-fun-closure="features"'));
  check(`${page} : CTA Planner tracké prix 9 €`,
    /data-cta-id="features-close-planner">[^<]*9 €/.test(html));
  check(`${page} : CTA Studio tracké prix 29 € + delta 20`,
    /data-cta-id="features-close-studio">[^<]*29 €[^<]*20/.test(html));
  check(`${page} : CTA démo simulée tracké`, html.includes('data-cta-id="features-close-demo"'));
  check(`${page} : clôture vers ./buy#buy`, html.includes('href="./buy#buy" data-track="cta_click" data-cta-id="features-close-planner"'));
  check(`${page} : aucun wording beta/waitlist`, !STALE.test(html));
  check(`${page} : prix 9,00 € / 29,00 € inchangés`,
    html.includes('9,00 €') && html.includes('29,00 €'));
  check(`${page} : un seul H1`, html.split('<h1').length - 1 === 1);
}

console.log(failures === 0 ? '\nFEATURES CLÔTURE CTA : OK' : `\nFEATURES CLÔTURE CTA : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
