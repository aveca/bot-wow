#!/usr/bin/env node
/**
 * tests/de-homepage-offers.test.mjs
 *
 * Vérifie que l'accueil allemand (de/index.html) est cohérent avec la page
 * d'achat allemande (de/buy.html) : il présente Planner 9,00 € et Studio 29,00 €
 * comme offres payantes, avec un CTA vers ./buy.html, et ne présente plus
 * l'ancien statut « pas d'offre payante » / liste d'attente.
 *
 * Aucun prix modifié, aucun checkout, aucun paiement, aucun secret.
 */
import fs from 'node:fs';
import path from 'path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let failures = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

const home = read('de/index.html');
const buy = read('de/buy.html');

check('de/index.html : html lang="de"', home.includes('<html lang="de">'));
check('de/index.html : canonical de/', home.includes('rel="canonical" href="https://bot-wow.com/de/"'));
check('de/index.html : présente Planner', /Planner/.test(home));
check('de/index.html : présente Studio', /Studio/.test(home));
check('de/index.html : prix Planner 9,00 €', home.includes('9,00 €'));
check('de/index.html : prix Studio 29,00 €', home.includes('29,00 €'));
// URL réellement servie par Pages : sans extension.
check('de/index.html : CTA vers ./buy', home.includes('href="./buy"'));
check('de/index.html : plus de « Kein kostenpflichtiges Angebot"', !home.includes('Kein kostenpflichtiges Angebot'));
check('de/index.html : plus de « Warteliste"', !home.includes('Warteliste'));
check('de/index.html : support mailto conservé', home.includes('mailto:botwow@outlook.com'));
check('de/index.html : pas d’ancienne automatisation', !/Windows fishing assistant|assistant de pêche Windows|Leer die|Clic comme/i.test(home));
check('de/buy.html : Planner 9,00 €', buy.includes('9,00 €'));
check('de/buy.html : Studio 29,00 €', buy.includes('29,00 €'));
check('de/buy.html : liens Stripe LIVE', buy.includes('buy.stripe.com/4gM4gB62W4749MO78C63K01') && buy.includes('buy.stripe.com/eVqdRb8b4dHE6AC50u63K02'));

console.log(failures ? `\nDE HOMEPAGE OFFERS : ${failures} ECHEC(S)` : '\nDE HOMEPAGE OFFERS : OK');
process.exit(failures ? 1 : 0);
