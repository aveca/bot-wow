#!/usr/bin/env node
/**
 * tests/locale-homepages-paid-offers.test.mjs
 *
 * Vérifie que les accueils localisés IT, PL, PT-BR et RU suivent le modèle DE :
 * ils présentent Planner 9,00 € et Studio 29,00 € comme offres payantes, avec
 * des CTA vers ./buy.html#planner / ./buy.html#studio, et ne reprennent plus
 * l'ancien statut « pas d'offre payante » / liste d'attente, ni l'ancien
 * JSON-LD Product 20,00 € PreOrder.
 *
 * Aucun prix modifié, aucun checkout, aucun paiement, aucun secret :
 * les liens Stripe LIVE vivent dans {locale}/buy.html, pas ici.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const PLANNER_LINK = 'buy.stripe.com/4gM4gB62W4749MO78C63K01';
const STUDIO_LINK = 'buy.stripe.com/eVqdRb8b4dHE6AC50u63K02';

/* locale, balise <html lang>, ancien statut à faire disparaître. */
const LOCALES = [
  ['it', 'it', ['Nessuna offerta a pagamento', "Lista d'attesa", 'Nessuna vendita']],
  ['pl', 'pl', ['Brak oferty platnej', 'Lista oczekujacych']],
  ['pt-br', 'pt-BR', ['Nenhuma oferta paga', 'Nenhuma venda']],
  ['ru', 'ru', ['Платного предложения нет', 'Лист ожидания']],
];

let failures = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

// French home: the public purchase route is active, while the homepage itself
// does not process payments. Avoid resurrecting the legacy "no new payments" copy.
const frHome = read('fr/index.html');
check('fr/index.html : current Planner/Studio purchases remain available', frHome.includes('Les achats Planner et Studio restent disponibles sur la page d’achat.'));
check('fr/index.html : old no-new-payment disclaimer removed', !frHome.includes('Cette page ne prend pas de nouveau paiement'));
check('fr/index.html : purchase CTA remains linked', frHome.includes('href="./buy"') && frHome.includes('href="./buy#offer-planner"') && frHome.includes('href="./buy#offer-studio"'));


for (const [locale, htmlLang, legacyCopy] of LOCALES) {
  const home = read(`${locale}/index.html`);
  const buy = read(`${locale}/buy.html`);

  check(`${locale}/index.html : html lang="${htmlLang}"`, home.includes(`<html lang="${htmlLang}">`));
  check(`${locale}/index.html : canonical`, home.includes(`rel="canonical" href="https://bot-wow.com/${locale}/"`));
  check(`${locale}/index.html : hreflang x-default`, home.includes('hreflang="x-default" href="https://bot-wow.com/"'));
  check(`${locale}/index.html : hreflang de`, home.includes('hreflang="de" href="https://bot-wow.com/de/"'));
  check(`${locale}/index.html : switcher class="langs"`, home.includes('class="langs"'));

  check(`${locale}/index.html : présente Planner`, /Planner/.test(home));
  check(`${locale}/index.html : présente Studio`, /Studio/.test(home));
  check(`${locale}/index.html : prix Planner 9,00 €`, home.includes('9,00 €'));
  check(`${locale}/index.html : prix Studio 29,00 €`, home.includes('29,00 €'));

  check(`${locale}/index.html : ancre #offre conservée`, /id="offre"/.test(home));
  check(`${locale}/index.html : ancres internes #buy et #how liées`, ['#buy', '#how'].every((a) =>
    home.includes(`href="${a}"`)));
  check(`${locale}/index.html : sections Planner/Studio`, home.includes('id="offer-planner"') && home.includes('id="offer-studio"'));

  // URL réellement servie par Pages : sans extension.
  check(`${locale}/index.html : CTA Planner vers ./buy#offer-planner`, home.includes('href="./buy#offer-planner"'));
  check(`${locale}/index.html : CTA Studio vers ./buy#studio`, home.includes('href="./buy#studio"'));
  check(`${locale}/index.html : data-price-key planner/studio`, home.includes('data-price-key="planner"') && home.includes('data-price-key="studio"'));
  check(`${locale}/index.html : CTA nav/footer vers ./buy`, home.includes('href="./buy"'));

  check(`${locale}/index.html : support mailto conservé`, home.includes('mailto:botwow@outlook.com'));
  check(`${locale}/index.html : gif local correct`, home.includes('data-gif="../assets/pixel/buddy.gif"'));
  check(`${locale}/index.html : pas de lien Stripe en dur`, !home.includes('buy.stripe.com/'));
  check(`${locale}/index.html : ne charge pas payment-links.js`, !home.includes('payment-links.js'));

  check(`${locale}/index.html : plus d'ancien JSON-LD Product 20,00 €`, !home.includes('"@type":"Product"') && !home.includes('PreOrder') && !home.includes('20.00'));
  for (const phrase of legacyCopy) {
    check(`${locale}/index.html : plus de « ${phrase} »`, !home.includes(phrase));
  }
  check(`${locale}/index.html : pas de statut liste d'attente en anglais`, !/waitlist|no paid offer/i.test(home));

  check(`${locale}/buy.html : prix Planner et Studio`, buy.includes('9,00 €') && buy.includes('29,00 €'));
  check(`${locale}/buy.html : ancre #planner`, /id="planner"/.test(buy));
  check(`${locale}/buy.html : ancre #studio`, /id="studio"/.test(buy));
  check(`${locale}/buy.html : liens Stripe LIVE`, buy.includes(PLANNER_LINK) && buy.includes(STUDIO_LINK));
}

console.log(failures ? `\nACCEUILS LOCAUX (offres payantes) : ${failures} ECHEC(S)` : '\nACCEUILS LOCAUX (offres payantes) : OK');
process.exit(failures ? 1 : 0);