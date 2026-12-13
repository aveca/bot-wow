#!/usr/bin/env node
/**
 * tests/legacy-landing.test.mjs — l'hote API ne doit plus servir de page
 * marketing contradictoire et la page de retour ne doit pas annoncer une
 * livraison avant une confirmation serveur.
 *
 * Aucun paiement, aucun e-mail, aucun appel a un service tiers.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log('  ok   ' + name);
  else { failures += 1; console.log('  FAIL ' + name + ' ' + detail); }
}

const workerSrc = readFileSync(join(REPO, 'worker', 'index.js'), 'utf8');
const thanks = readFileSync(join(REPO, 'thanks.html'), 'utf8');
const success = readFileSync(join(REPO, 'success.html'), 'utf8');
const successFr = readFileSync(join(REPO, 'fr', 'success.html'), 'utf8');
const tmpWorker = join(HERE, '.worker-under-test.mjs');
writeFileSync(tmpWorker, workerSrc);
const workerMod = await import('file:///' + tmpWorker.replace(/\\/g, '/') + '?t=' + Date.now());

/* Les anciennes routes localisationnees que le generateur legacy servait. */
const LEGACY_PATHS = ['/', '/de/', '/en/', '/es/', '/pt/', '/ru/', '/de/index.html'];

/* Promesses interdites : ne doivent plus exister dans le Worker deploye. */
const FORBIDDEN = [
  ['anti-detection', "promesse d'indetectabilite"],
  ['"price":"0"', 'JSON-LD prix 0'],
  ['Farm your', "promesse de farm de l'or"],
  ['100% free', 'promesse gratuite'],
  ['Get BOT-WOW free', 'promesse gratuite'],
  ['Free lifetime access', 'promesse gratuite'],
  ['handleLanding(', 'appel au generateur legacy'],
];

console.log('=== OFFRE UNIQUE : aucune page legacy contradictoire ===');

/* ----- 1. Le code source ne contient plus les promesses interdites ----- */
for (const [needle, label] of FORBIDDEN) {
  check('le Worker ne contient plus « ' + label + ' » (' + needle + ')', !workerSrc.includes(needle));
}

/* ----- 2. Toute route non-API redirige vers le site canonique ----- */
for (const path of LEGACY_PATHS) {
  const req = new Request('https://api.bot-wow.com' + path, { method: 'GET' });
  const res = await workerMod.default.fetch(req, {}, {});
  const location = res.headers.get('location') || '';
  check('GET ' + path + ' redirige (308)', res.status === 308, '(status=' + res.status + ')');
  check('GET ' + path + ' cible le site canonique', location.startsWith('https://bot-wow.com'), '(location=' + location + ')');
  const body = res.status === 308 ? '' : await res.text();
  check('GET ' + path + ' ne rend aucun HTML marketing', !/anti-detection|Farm your|100% free/i.test(body));
}

/* ----- 3. Les routes API restent intactes (pas de regression) ----- */
{
  const env = {
    DB: { prepare: () => ({ bind: () => ({ run: async () => ({ meta: { last_row_id: 0 } }), first: async () => null, all: async () => [] }), run: async () => ({ meta: { last_row_id: 0 } }), first: async () => null, all: async () => [] }) },
    RATE_LIMIT: { get: async () => null, put: async () => {} },
  };
  const res = await workerMod.default.fetch(new Request('https://api.bot-wow.com/api/config', { method: 'GET' }), env, {});
  check('/api/config repond toujours 200', res.status === 200, '(status=' + res.status + ')');
  const data = await res.json();
  // 2026-12-03 : le modele historique « offre unique a 20 EUR » est retire.
  // /api/config annonce l'offre d'entree reelle (Planner 9,00 EUR) et les
  // deux offres vendues ; le produit fantome n'est plus expose.
  check('/api/config annonce le prix d entree reel (9 EUR)',
    data.priceEur === 9, '(priceEur=' + data.priceEur + ')');
  check('/api/config n annonce plus le produit fantome bot-wow-lifetime',
    data.product === 'bot-wow-planner-studio', '(product=' + data.product + ')');
  check('/api/config expose les deux offres vendues',
    Array.isArray(data.offers) && data.offers.length === 2 &&
    data.offers.every((o) => o.amount === 900 || o.amount === 2900),
    '(offres=' + JSON.stringify(data.offers) + ')');
}

/* ----- 4. Le prix serveur reste aligne sur le prix affiche ----- */
{
  const m = workerSrc.match(/PRICE_TABLE\s*=\s*\{[\s\S]{0,200}?amount:\s*(\d+),\s*currency:\s*"([A-Z]+)"/);
  check('PRICE_TABLE est toujours a 2000 centimes', !!m && m[1] === '2000', '(trouve=' + (m ? m[1] : 'aucun') + ')');
  check('PRICE_TABLE reste en EUR', !!m && m[2] === 'EUR', '(devise=' + (m ? m[2] : 'aucune') + ')');
}

/* ----- 5. Une seule offre payante cote Worker (pas de forfaits artificiels) ----- */
{
  const tableMatch = workerSrc.match(/PRICE_TABLE\s*=\s*\{([\s\S]*?)\n\};/);
  const keys = tableMatch ? (tableMatch[1].match(/^\s*"[^"]+"\s*:\s*\{/gm) || []) : [];
  check("PRICE_TABLE a l'offre historique plus Planner et Studio",
    keys.length === 3 && /"planner"/.test(tableMatch[1]) && /"studio"/.test(tableMatch[1]),
    '(offres=' + keys.length + ')');
}

/* ----- 6. Le retour de paiement reste strictement informatif ----- */
check('thanks.html ne prétend pas que la clé a déjà été envoyée',
  !/clé envoyée par e-?mail|key sent by email/i.test(thanks));
check('thanks.html n’annonce pas un paiement enregistré dans ses titres',
  !/payment is recorded by Stripe|paiement est enregistré par Stripe/i.test(thanks));
check('success.html et fr/success.html n’annoncent pas non plus un paiement enregistré',
  !/payment is recorded by Stripe/i.test(success) &&
  !/paiement est enregistré par Stripe/i.test(successFr));
check('thanks.html garde un titre de retour neutre dans les deux langues',
  /<h1[^>]*>Thank you! Payment status<\/h1>/.test(thanks) &&
  /<h2[^>]*>Merci ! Statut du paiement<\/h2>/.test(thanks));
check('thanks.html ne confirme ni paiement ni accès depuis l’URL',
  /does not confirm the payment by itself/i.test(thanks) &&
  /ne confirme pas le paiement à elle seule/i.test(thanks));
check('thanks.html garde un canal support accessible',
  /mailto:botwow@outlook.com/.test(thanks));

/* ----- 7. Aucun gabarit de délai visible par le client ----- */
/* Aucun délai d'envoi n'est décidé : on ne promet pas de durée, on dit
   seulement que la clé part après confirmation du paiement. */
const DELAY_PLACEHOLDER = /DELAY TO BE DECIDED|DÉLAI À DÉCIDER|\[DELAY[^\]]*\]|\[DÉLAI[^\]]*\]/i;
check('success.html n’affiche plus de gabarit de délai',
  !DELAY_PLACEHOLDER.test(success), '(gabarit trouvé)');
check('fr/success.html n’affiche plus de gabarit de délai',
  !DELAY_PLACEHOLDER.test(successFr), '(gabarit trouvé)');
check('thanks.html n’affiche plus de gabarit de délai',
  !DELAY_PLACEHOLDER.test(thanks), '(gabarit trouvé)');
check('success.html annonce l’envoi de la clé après confirmation du paiement',
  /after the payment is confirmed/.test(success));
check('fr/success.html annonce l’envoi de la clé après confirmation du paiement',
  /après confirmation du paiement/.test(successFr));

/* Le site généré est la vraie surface publiée : s'il est présent, tous ses
   HTML doivent aussi être exempts de gabarit de délai. */
const SITE = join(REPO, '_site');
if (existsSync(SITE)) {
  const htmlFiles = readdirSync(SITE, { recursive: true })
    .filter((f) => /\.html?$/i.test(String(f)))
    .map((f) => join(SITE, String(f)));
  const offenders = htmlFiles.filter((f) => DELAY_PLACEHOLDER.test(readFileSync(f, 'utf8')));
  check('aucun gabarit de délai dans le site publié (_site, ' + htmlFiles.length + ' pages)',
    offenders.length === 0, '(trouvé dans ' + offenders.join(', ') + ')');
} else {
  console.log('  skip _site absent : garde-fou limité aux pages source');
}

console.log('');
console.log(failures === 0 ? 'OFFRE UNIQUE + RETOUR PAIEMENT : OK' : 'OFFRE UNIQUE + RETOUR PAIEMENT : ' + failures + ' ECHEC(S)');
process.exit(failures === 0 ? 0 : 1);
