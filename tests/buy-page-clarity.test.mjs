#!/usr/bin/env node
/**
 * buy-page-clarity.test.mjs — garde-fou des 8 pages d'achat.
 *
 * Mission BOTWOW-BUY-CLARITY-FAQ : chaque page d'achat doit
 *   1. afficher une phrase de profil sous le prix de chaque offre
 *      (Planner : 12 spots + export ; Studio : 40 spots + listes + journal) ;
 *   2. garder une FAQ commerciale qui repond aux objections d'achat
 *      (est-ce un bot, reception de la cle, remboursement/contact) ;
 *   3. conserver exactement les deux Payment Links Stripe officiels et les
 *      prix 9,00 EUR / 29,00 EUR.
 * Aucun prix, aucun checkout, aucun paiement n'est modifie par ce test.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');

const PLANNER = 'https://buy.stripe.com/4gM4gB62W4749MO78C63K01';
const STUDIO = 'https://buy.stripe.com/eVqdRb8b4dHE6AC50u63K02';

/* Une page par langue publiee, avec sa politique de remboursement locale. */
const PAGES = [
  ['buy.html', 'legal/refund.html'],
  ['fr/buy.html', 'legal/fr/refund.html'],
  ['de/buy.html', 'legal/de/refund.html'],
  ['es/buy.html', 'legal/es/refund.html'],
  ['it/buy.html', 'legal/it/refund.html'],
  ['pl/buy.html', 'legal/pl/refund.html'],
  ['pt-br/buy.html', 'legal/pt-br/refund.html'],
  ['ru/buy.html', 'legal/ru/refund.html'],
];

/* Termes acceptes dans les 8 langues (pas de litteralisme d'une langue). */
const EXPORT = /export|esportazione|экспорт|eksport/i;
const JOURNAL = /journal|tagebuch|di[áa]rio|dziennik|дневник/i;
const BOT_Q = /<summary>[^<]*(?:bot|бот)/i;
const KEY_Q = /<summary>[^<]*(?:key|clé|schlüssel|clave|chiave|klucz|chave|ключ)/i;
const REFUND_Q = /<summary>[^<]*(?:refund|remboursement|erstattung|reembolso|rimborso|zwrot|возврат)/i;

let failures = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name}${detail ? ' - ' + detail : ''}`); }
};

console.log('=== PAGES D ACHAT : CLARTE DES OFFRES ET FAQ (8 LANGUES) ===');

for (const [file, refund] of PAGES) {
  const html = read(file);
  const profiles = [...html.matchAll(/<p class="once center">([^<]+)<\/p>/g)].map((m) => m[1]);
  const plannerAt = html.indexOf(PLANNER);
  const studioAt = html.indexOf(STUDIO);

  /* 1. Profil de chaque offre, sous son prix et avant son bouton. */
  check(`${file} : deux phrases de profil`, profiles.length === 2, `(${profiles.length})`);
  check(`${file} : profil Planner 12 spots + export`,
    Boolean(profiles[0]) && profiles[0].includes('12') && EXPORT.test(profiles[0]), profiles[0]);
  check(`${file} : profil Studio 40 spots + journal`,
    Boolean(profiles[1]) && profiles[1].includes('40') && JOURNAL.test(profiles[1]), profiles[1]);
  check(`${file} : profil Planner place avant le lien Planner`,
    profiles.length === 2 && html.indexOf(profiles[0]) > -1 && html.indexOf(profiles[0]) < plannerAt);
  check(`${file} : profil Studio place avant le lien Studio`,
    profiles.length === 2 && html.indexOf(profiles[1]) > -1 && html.indexOf(profiles[1]) < studioAt);

  /* 2. FAQ commerciale : bot, cle, remboursement/contact. */
  const qaCount = (html.match(/<details class="qa">/g) || []).length;
  check(`${file} : FAQ commerciale de 4 questions`, qaCount === 4, `(${qaCount})`);
  check(`${file} : question « est-ce un bot »`, BOT_Q.test(html));
  check(`${file} : question « comment recevoir la cle »`, KEY_Q.test(html));
  check(`${file} : question remboursement`, REFUND_Q.test(html));
  check(`${file} : page de remboursement locale liee`, html.includes(`href="./${refund}"`) || html.includes(`href="../${refund}"`));
  check(`${file} : contact botwow@outlook.com`, html.includes('mailto:botwow@outlook.com'));

  /* 3. Invariants commerciaux : aucun prix ni lien de paiement nouveau. */
  const links = (html.match(/https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+/g) || []).sort();
  check(`${file} : exactement les deux Payment Links officiels`,
    links.length === 2 && links[0] === [PLANNER, STUDIO].sort()[0] && links[1] === [PLANNER, STUDIO].sort()[1],
    links.join(' '));
  const prices = [...html.matchAll(/(\d+[.,]\d{2})\s*€/g)].map((m) => m[1]);
  check(`${file} : seulement les prix 9,00 EUR et 29,00 EUR`,
    prices.length > 0 && prices.every((p) => p === '9,00' || p === '29,00'), [...new Set(prices)].join(' '));

  /* 4. Structure HTML des blocs depliables. */
  const openDetails = (html.match(/<details[\s>]/g) || []).length;
  const closeDetails = (html.match(/<\/details>/g) || []).length;
  check(`${file} : balises details equilibrees`, openDetails === closeDetails, `${openDetails}/${closeDetails}`);
}

console.log(failures === 0 ? '\nPAGES D ACHAT : OK' : `\nPAGES D ACHAT : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
