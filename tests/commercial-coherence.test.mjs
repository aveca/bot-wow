#!/usr/bin/env node
/* C9 - coherence commerciale finale.
 *
 * Une seule verite, verifiee sur TOUTES les pages HTML publiees du depot :
 *   - prix affiche : 9,00 EUR (Planner) ou 29,00 EUR (Studio) uniquement ;
 *   - lien de paiement : les deux Payment Links Stripe officiels uniquement ;
 *   - adresse de contact : botwow@outlook.com uniquement.
 *
 * Exclusions explicitement limitees :
 *   - reports/, artifacts/, tests/, backups/, node_modules/, _site/, ab/ :
 *     pas des pages publiees (ab/ est exclu du build) ;
 *   - compare.html et fr/compare.html pour la regle des PRIX seulement :
 *     les prix des concurrents y sont le sujet meme de la page.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLANNER = 'https://buy.stripe.com/4gM4gB62W4749MO78C63K01';
const STUDIO = 'https://buy.stripe.com/eVqdRb8b4dHE6AC50u63K02';
const CONTACT = 'botwow@outlook.com';
const SKIP = new Set(['node_modules', '.git', '_site', 'artifacts', 'backups', 'tests', 'reports', 'ab', '.wrangler', 'dist']);
const PRICE_EXEMPT = new Set(['compare.html', 'fr/compare.html']);
const ALLOWED_PRICES = new Set(['9,00', '29,00']);
const PLACEHOLDER_MAIL = /@(?:example|exemple)\.(?:com|org|net)$/i;

let failures = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log('  ok   ' + name);
  else { failures += 1; console.log('  FAIL ' + name + (detail ? ' ' + detail : '')); }
};

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.html')) out.push(full);
  }
  return out;
}

const pages = walk(ROOT).sort();
check('pages HTML publiees inventoriees', pages.length > 50, '(' + pages.length + ')');

const badPrices = [];
const badLinks = [];
const badMails = [];

for (const full of pages) {
  const rel = path.relative(ROOT, full).split(path.sep).join('/');
  const html = fs.readFileSync(full, 'utf8');

  if (!PRICE_EXEMPT.has(rel)) {
    for (const m of html.matchAll(/(\d+[.,]\d{2})\s*€/g)) {
      if (!ALLOWED_PRICES.has(m[1])) badPrices.push(rel + ' : ' + m[0]);
    }
  }

  for (const m of html.matchAll(/https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+/g)) {
    if (m[0] !== PLANNER && m[0] !== STUDIO) badLinks.push(rel + ' : ' + m[0]);
  }

  for (const m of html.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
    if (m[0] !== CONTACT && !PLACEHOLDER_MAIL.test(m[0])) badMails.push(rel + ' : ' + m[0]);
  }
}

check('prix affiches : 9,00 € / 29,00 € uniquement', badPrices.length === 0, badPrices.slice(0, 12).join(' | '));
check('liens Stripe : les deux Payment Links officiels uniquement', badLinks.length === 0, badLinks.slice(0, 12).join(' | '));
check('contact : botwow@outlook.com uniquement', badMails.length === 0, badMails.slice(0, 12).join(' | '));

/* Le moment du paywall (limite gratuite du Companion) doit présenter l'offre
   réelle et un chemin vers la page d'achat, pas seulement « Cap reached ». */
{
  const companion = fs.readFileSync(path.join(ROOT, 'companion.html'), 'utf8');
  const capBlock = companion.match(/if \(state\.spots\.length >= cap\(\)\) \{[\s\S]*?return;\r?\n  \}/);
  check('companion : la limite gratuite propose l’offre et un lien d’achat',
    !!capBlock && /9,00 €/.test(capBlock[0]) && /29,00 €/.test(capBlock[0]) &&
    /a\.href = "\.\/buy"/.test(capBlock[0]) && /See the offers/.test(capBlock[0]),
    '(bloc de limite introuvable ou sans offre)');
}

/* Le bloc « après paiement » doit exister dans les 8 langues avec le contact
   exact : une traduction manquante serait un échec. */
for (const file of ['buy.html', 'fr/buy.html', 'de/buy.html', 'es/buy.html', 'it/buy.html', 'pl/buy.html', 'pt-br/buy.html', 'ru/buy.html']) {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const block = (html.match(/<div class="honest-note" id="after-pay">[\s\S]*?<\/div>/) || [''])[0];
  check(file + ' : bloc après-paiement présent avec le contact exact',
    block.length > 0 && block.includes('botwow@outlook.com') && /<ol>/.test(block),
    '(bloc absent ou incomplet)');
}

/* Option A retenue (livraison automatique) : plus aucune promesse de controle
   manuel sur les pages d'achat, et le flux reel est decrit. */
for (const file of ['buy.html', 'fr/buy.html', 'de/buy.html', 'es/buy.html', 'it/buy.html', 'pl/buy.html', 'pt-br/buy.html', 'ru/buy.html']) {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  check(file + ' : aucune promesse de contrôle manuel', !/manual|manuell|manuel|ręczn|ручн|revisión|nach Prüfung — nicht sofort/i.test(html));
  check(file + ' : vérification serveur décrite', /server checks|serveur vérifie|Server prüft|servidor comprueba|server controlla|serwer sprawdza|servidor verifica|сервер проверяет/i.test(html));
}


/* Meme regle sur les pages qui decrivent la livraison hors achat (FAQ et
   licence EN/FR) : elles annoncaient encore une revue manuelle alors que
   la livraison automatique est le flux reel (webhook Stripe signe). */
for (const file of ['faq.html', 'fr/faq.html', 'docs/license.html', 'docs/fr/license.html', 'compare.html', 'fr/compare.html']) {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  check(file + ' : aucune promesse de contrôle manuel', !/manual review|vérification manuelle/i.test(html));
  check(file + ' : livraison automatique décrite', /sent automatically by email|envoyée automatiquement par e-mail/i.test(html));
}

console.log('');
console.log(failures === 0 ? 'COHERENCE COMMERCIALE : OK' : 'COHERENCE COMMERCIALE : ' + failures + ' ECHEC(S)');
process.exit(failures === 0 ? 0 : 1);
