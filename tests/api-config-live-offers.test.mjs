#!/usr/bin/env node
/**
 * tests/api-config-live-offers.test.mjs — la route informative /api/config
 * doitannonce l'offre reelle, jamais le modele historique retire.
 *
 * DEFAUT MESURE (2026-12-03) : /api/config repondait
 *   { product: "bot-wow-lifetime", priceEur: 20, currency: "eur", offers: [...] }
 * Le produit « bot-wow-lifetime » et le prix 20 EUR decrivent une reservation
 * beta qui n'est plus en vente depuis la migration vers les deux offres
 * payantes (Planner 9,00 EUR, Studio 29,00 EUR, liens Stripe LIVE). Tout
 * consommateur de l'API croyait donc encore a un produit fantome a 20 EUR.
 *
 * PERIMETRE : route informative uniquement. Aucun prix, aucun checkout,
 * aucun mecanisme de paiement, aucun secret n'est modifie par ce test.
 *
 * CONTROLE NEGATIF : ce test recharge une variante du Worker ou le correctif
 * est annule (champs realignes remis aux constantes historiques) et verifie
 * que les assertions echouent bien. Un verrou qui ne mord pas ne prouve rien.
 *
 * Aucun appel reseau reel, aucun paiement, aucun e-mail.
 */
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log('  ok   ' + name);
  else { failures += 1; console.log('  FAIL ' + name + ' ' + detail); }
}

const workerSource = readFileSync(join(REPO, 'worker', 'index.js'), 'utf8');
const GHOST_PRODUCT = 'bot-wow-lifetime';

const env = {
  CONTACT_EMAIL: 'support@bot-wow.com',
  DB: { prepare: () => ({ bind: () => ({ run: async () => ({}), first: async () => null, all: async () => [] }), run: async () => ({}), first: async () => null, all: async () => [] }) },
  RATE_LIMIT: { get: async () => null, put: async () => {} },
};

async function loadWorker(tag, source) {
  const tmp = join(HERE, `.worker-config-offer-${tag}.mjs`);
  writeFileSync(tmp, source);
  try {
    return await import('file:///' + tmp.replace(/\\/g, '/') + '?t=' + Date.now() + tag);
  } finally {
    // le module est charge en memoire : le fichier temporaire part tout de suite
    rmSync(tmp, { force: true });
  }
}

async function readConfig(mod) {
  const res = await mod.default.fetch(new Request('https://api.bot-wow.com/api/config', { method: 'GET' }), env, {});
  return { status: res.status, body: await res.json() };
}

console.log('=== /api/config annonce l offre reelle (sandbox, aucun paiement) ===');

/* ----- 1. La route corrigie ----- */
{
  const mod = await loadWorker('fixed', workerSource);
  const { status, body } = await readConfig(mod);

  check('GET /api/config repond 200', status === 200, '(status=' + status + ')');
  check('le produit fantome ' + GHOST_PRODUCT + " n'est plus annonce",
    body.product !== GHOST_PRODUCT, '(product=' + body.product + ')');
  check('le produit annonce est la cle reelle des deux offres',
    body.product === 'bot-wow-planner-studio', '(product=' + body.product + ')');
  check("le prix historique 20 EUR n'est plus annonce",
    body.priceEur !== 20, '(priceEur=' + body.priceEur + ')');
  check("le prix annonce est l'offre d'entree reelle (9 EUR)",
    body.priceEur === 9, '(priceEur=' + body.priceEur + ')');
  check('la devise reste EUR', body.currency === 'eur', '(currency=' + body.currency + ')');

  check('les deux offres vendues sont exposees',
    Array.isArray(body.offers) && body.offers.length === 2,
    '(offres=' + JSON.stringify(body.offers) + ')');
  const planner = (body.offers || []).find((o) => o && o.priceKey === 'planner');
  const studio = (body.offers || []).find((o) => o && o.priceKey === 'studio');
  check('Planner expose 900 centimes (9,00 EUR)',
    !!planner && planner.amount === 900 && planner.currency === 'eur',
    '(' + JSON.stringify(planner) + ')');
  check('Studio expose 2900 centimes (29,00 EUR)',
    !!studio && studio.amount === 2900 && studio.currency === 'eur',
    '(' + JSON.stringify(studio) + ')');
  check('aucune offre ne porte le prix obsolete 2000 centimes',
    (body.offers || []).every((o) => o.amount !== 2000),
    '(offres=' + JSON.stringify(body.offers) + ')');

  check("l'honnetete commerciale reste affichee (automationForSale false)",
    body.automationForSale === false, '(automationForSale=' + body.automationForSale + ')');
  check("l'adresse Bitcoin n'est jamais exposee",
    body.bitcoin && body.bitcoin.address === null,
    '(bitcoin=' + JSON.stringify(body.bitcoin) + ')');
  check('le contact servi est botwow@outlook.com',
    body.contactEmail === 'botwow@outlook.com', '(contactEmail=' + body.contactEmail + ')');
  check("l'ancienne adresse d'environnement ne fuit plus dans /api/config",
    !JSON.stringify(body).includes('support@bot-wow.com'), '(body=' + JSON.stringify(body) + ')');
}

/* ----- 2. Controle negatif : le correctif annule doit faire echouer le verrou ----- */
{
  const reverted = workerSource
    .replace('product: LIVE_PRODUCT_KEY,', 'product: PRODUCT_METADATA_KEY2,')
    .replace('priceEur: PRICE_TABLE.planner.amount / 100,', 'priceEur: PRICE_EUR / 100,');
  check('le mutant de controle est bien produit (ancres presents)',
    reverted !== workerSource,
    '(aucune ancre remplacee : le controle negatif ne prouverait rien)');

  const mod = await loadWorker('reverted', reverted);
  const { body } = await readConfig(mod);
  const caught = body.product === GHOST_PRODUCT && body.priceEur === 20;
  check('le verrou mord : produit fantome + 20 EUR sont bien detectes', caught,
    `(product=${body.product} priceEur=${body.priceEur})`);
}

/* ----- 3. Le reste du Worker n'est pas concerne ----- */
{
  check('PRICE_TABLE reste inchange (gate humain paiment : checkout non touche)',
    /"bot-wow-lifetime": \{ amount: 2000, currency: "EUR", description: "[^"]+" \}/.test(workerSource),
    '(ligne PRICE_TABLE historiqque absente ou modifiee)');
  check('le flux Bitcoin reste inchange',
    workerSource.includes('var PRICE_EUR = 2e3;') && workerSource.includes('var PRICE_EUR_STR = "20.00";'),
    '(constantes Bitcoin modifiees)');
}

console.log(failures === 0 ? '/api/config OFFRE REELLE : OK' : `/api/config OFFRE REELLE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);