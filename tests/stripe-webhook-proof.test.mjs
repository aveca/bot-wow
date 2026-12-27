#!/usr/bin/env node
/**
 * tests/stripe-webhook-proof.test.mjs — P0 « preuve du chemin de l'argent »
 *
 * MISSION (2026-12-02) : prouver par execution, sans Stripe, sans reseau et
 * sans aucun paiement reel, le parcours complet obligatoire :
 *
 *   PAIEMENT CONFIRMÉ -> WEBHOOK VALIDÉ -> COMMANDE CRÉÉE -> LICENCE
 *   GÉNÉRÉE -> E-MAIL ENVOYÉ
 *
 * ainsi que les 16 scenarios exiges par la mission (signature valide/invalide/
 * absente, doublon, evenement inconnu, impaye, 9 EUR, 29 EUR, mauvaise devise,
 * mauvais montant, autre produit, erreur D1, erreur Resend, retry, double
 * reception simultanee, livraison unique apres rejeu).
 *
 * Le Worker est importe TEL QUEL depuis `worker/index.js` (jamais modifie) :
 * la signature est veritablement verifiee (HMAC-SHA256 reel cote Worker comme
 * cote test), la contrainte UNIQUE de `webhook_events` est reproduite a
 * l'identique du schema D1, et toute requete SQL inattendue fait echouer le
 * test bruyamment (le mock ne peut jamais laisser passer un chemin inconnu).
 *
 * Aucune donnee personnelle reelle : adresses `.invalid` uniquement.
 * Aucun paiement, aucun e-mail reel, aucun appel sortant hors mock.
 */
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHmac } from 'node:crypto';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');

let failures = 0;
let checks = 0;
function check(name, ok, detail = '') {
  checks += 1;
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}

/* ---------------------------------------------------------- Worker reel */
const workerSource = readFileSync(join(REPO, 'worker', 'index.js'), 'utf8');
const workerPath = join(HERE, '.worker-under-test-proof.mjs');
writeFileSync(workerPath, workerSource);
const worker = (await import(pathToFileURL(workerPath).href + '?t=' + Date.now())).default;
try { rmSync(workerPath, { force: true }); } catch {}

/* ---------------------------------------------------------- signatures */
const WEBHOOK_SECRET = 'whsec_botwow_proof_mock_secret';
const STRIPE_KEY = 'sk_test_botwow_proof_mock_key';

function signPayload(payload, { secret = WEBHOOK_SECRET, timestamp = Math.floor(Date.now() / 1000) } = {}) {
  const signature = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
  return `t=${timestamp},v1=${signature}`;
}

function webhookRequest(event, { secret = WEBHOOK_SECRET, timestamp, header = null } = {}) {
  const payload = JSON.stringify(event);
  const sig = header === null ? signPayload(payload, { secret, timestamp }) : header;
  const headers = { 'Content-Type': 'application/json' };
  if (header !== 'ABSENT') headers['Stripe-Signature'] = sig;
  return new Request('https://api.bot-wow.com/api/stripe-webhook', {
    method: 'POST',
    headers,
    body: payload,
  });
}

/* ------------------------------------------------------------- fixtures */
function buildSession(overrides = {}) {
  const base = {
    id: 'cs_live_proof_planner',
    object: 'checkout.session',
    mode: 'payment',
    livemode: true,
    payment_status: 'paid',
    status: 'complete',
    amount_total: 900,
    currency: 'eur',
    customer_email: 'buyer@example.invalid',
    customer_details: { email: 'buyer@example.invalid' },
    metadata: {
      price_key: 'planner',
      product: 'bot-wow-planner',
      email: 'buyer@example.invalid',
      lang: 'fr',
      journey_id: 'journey_proof_1',
    },
    payment_intent: 'pi_live_proof_planner',
    payment_link: 'plink_1UbIoJRnrMmUAHDtGYXfbz3m',
  };
  return { ...base, ...overrides };
}

function completedEvent(session, eventId = 'evt_proof_' + session.id) {
  return { id: eventId, type: 'checkout.session.completed', data: { object: session } };
}

/* ---------------------------------------------------------------- mock D1
 * Fidele au schema de production :
 *   - webhook_events.id est PRIMARY KEY (UNIQUE) -> idempotence reelle ;
 *   - orders.provider_id est UNIQUE                    -> pas de double commande ;
 *   - toute requete non reconnue leve une erreur explicite.
 */
function likeToRegExp(pattern) {
  const escaped = String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('^' + escaped.replace(/%/g, '[\\s\\S]*') + '$');
}

function createDb({ label = 'mock-d1', failOn = null, events = [] } = {}) {
  const tables = { webhook_events: [], orders: [], licenses: [], deliveries: [], downloads: [], events: [] };
  const seq = { licenses: 0, deliveries: 0 };

  function boom(kind, sql) { throw new Error(`mock D1 (${label}) : ${kind} non pris en charge -> ${sql}`); }

  function normalize(sql) { return String(sql).replace(/\s+/g, ' ').trim(); }

  function run(sql, params) {
    const s = normalize(sql);
    if (failOn && failOn.test(s)) throw new Error('D1 indisposable (injecte) : ' + s);

    if (/^INSERT INTO webhook_events \(id, provider, processed_at\) VALUES \(\?, 'stripe', \?\)$/.test(s)) {
      if (tables.webhook_events.some((r) => r.id === params[0])) {
        const err = new Error('UNIQUE constraint failed: webhook_events.id');
        err.code = 'SQLITE_CONSTRAINT';
        throw err;
      }
      tables.webhook_events.push({ id: params[0], provider: 'stripe', processed_at: params[1] });
      return;
    }
    if (/^INSERT INTO orders \(id, provider, provider_id, email, amount, currency, status, metadata, created_at, updated_at\) VALUES \(\?, 'stripe', \?, \?, \?, \?, 'paid', \?, \?, \?\)$/.test(s)) {
      if (tables.orders.some((r) => r.provider_id === params[1])) {
        const err = new Error('UNIQUE constraint failed: orders.provider_id');
        err.code = 'SQLITE_CONSTRAINT';
        throw err;
      }
      tables.orders.push({
        id: params[0], provider: 'stripe', provider_id: params[1], email: params[2],
        amount: params[3], currency: params[4], status: 'paid', metadata: params[5],
        created_at: params[6], updated_at: params[7],
      });
      return;
    }
    if (/^INSERT INTO licenses \(key, order_id, email, lang, status, max_activations, created_at, updated_at\) VALUES \(\?, \?, \?, \?, \?, \?, \?, \?\)$/.test(s)) {
      seq.licenses += 1;
      tables.licenses.push({
        id: seq.licenses, key: params[0], order_id: params[1], email: params[2],
        lang: params[3], status: params[4], max_activations: params[5],
        created_at: params[6], updated_at: params[7],
      });
      return;
    }
    if (/^INSERT INTO deliveries \(email, subject, body, kind, status, created_at, sent_at\) VALUES \(\?, \?, \?, 'delivery', \?, \?, \?\)$/.test(s)) {
      seq.deliveries += 1;
      tables.deliveries.push({
        id: seq.deliveries, email: params[0], subject: params[1], body: params[2],
        kind: 'delivery', status: params[3], created_at: params[4], sent_at: params[5],
      });
      return;
    }
    if (/^INSERT INTO events \(/.test(s)) { tables.events.push({ sql: s, params }); return; }
    boom('ecriture', sql);
  }

  function first(sql, params) {
    const s = normalize(sql);
    if (/^SELECT \* FROM orders WHERE id = \? OR \(provider = 'stripe' AND provider_id = \?\) LIMIT 1$/.test(s)) {
      return tables.orders.find((r) => r.id === params[0] || (r.provider === 'stripe' && r.provider_id === params[1])) || null;
    }
    if (/^SELECT l\.id, l\.key FROM licenses l JOIN orders o ON o\.id = l\.order_id WHERE o\.provider = 'stripe' AND o\.provider_id = \? LIMIT 1$/.test(s)) {
      const order = tables.orders.find((r) => r.provider === 'stripe' && r.provider_id === params[0]);
      if (!order) return null;
      return tables.licenses.find((l) => String(l.order_id) === String(order.id)) || null;
    }
    if (/^SELECT id FROM deliveries WHERE kind = 'delivery' AND status = 'sent' AND body LIKE \? LIMIT 1$/.test(s)) {
      return tables.deliveries.find((r) => r.kind === 'delivery' && r.status === 'sent' && likeToRegExp(params[0]).test(r.body)) || null;
    }
    if (/^SELECT token FROM downloads WHERE license_id = \? LIMIT 1$/.test(s)) {
      const row = tables.downloads.find((d) => String(d.license_id) === String(params[0]));
      return row ? { token: row.token } : null;
    }
    if (/^SELECT status FROM licenses WHERE key = \? LIMIT 1$/.test(s)) {
      return tables.licenses.find((l) => l.key === params[0]) || null;
    }
    boom('lecture', sql);
  }

  return {
    label, tables,
    prepare(sql) {
      let params = [];
      const stmt = {
        bind(...args) { params = args; return stmt; },
        async first() { return first(sql, params); },
        async all() { return { results: [] }; },
        async run() { run(sql, params); return { success: true, meta: { changes: 1 } }; },
      };
      return stmt;
    },
    async batch(list) { for (const st of list) await st.run(); },
    rows(t) { return tables[t] || []; },
  };
}

/* ----------------------------------------------------------- environnement */
function createEnv({
  webhookSecret = true,
  stripeKey = true,
  resend = 'ok',
  stripeSession = null,
  failOn = null,
  adminEmail = null,
} = {}) {
  const emails = [];
  const outbound = [];
  const env = {
    DB: createDb({ label: 'botwow-production', failOn }),
    TELEMETRY_DB: createDb({ label: 'botwow-analytics' }),
    RATE_LIMIT: { get: async () => null, put: async () => {} },
    MAIL_FROM: 'BOT-WOW <licences@bot-wow.com>',
    CONTACT_EMAIL: 'botwow@outlook.com',
    ASSETS: { fetch: async () => new Response('', { status: 404 }) },
    /* Secret Resend simule : sans lui, sendEmail2 est volontairement
       fail-closed ({ sent: false }) et consigne la livraison en attente. */
    RESEND_API_KEY: 're_proof_mock_key',
  };
  if (webhookSecret) env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
  if (stripeKey) env.STRIPE_SECRET_KEY = STRIPE_KEY;
  if (adminEmail) env.ADMIN_EMAIL = adminEmail;

  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    outbound.push(u);
    if (u.startsWith('https://api.stripe.com/v1/checkout/sessions/')) {
      if (stripeSession === null) throw new Error('fetch Stripe inattendu: ' + u);
      return new Response(JSON.stringify(stripeSession), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (u === 'https://api.resend.com/emails') {
      if (resend === 'fail') {
        console.error('[EMAIL] Resend rejected delivery 500');
        return new Response('provider error', { status: 500 });
      }
      emails.push(JSON.parse(opts.body));
      return new Response(JSON.stringify({ id: 're_proof_' + emails.length }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error('fetch inattendu dans le mock: ' + u);
  };
  return { env, emails, outbound, restore() { globalThis.fetch = realFetch; } };
}

function state(db) {
  return {
    orders: db.rows('orders'),
    licenses: db.rows('licenses'),
    deliveries: db.rows('deliveries'),
    events: db.rows('webhook_events'),
  };
}

async function readText(res) { return (await res.text()).trim(); }

// ==========================================================================
console.log('\n[1] Paiement confirme 9,00 EUR (Planner) — succes complet du chemin');
{
  const { env, emails, restore } = createEnv();
  try {
    const session = buildSession();
    const res = await worker.fetch(webhookRequest(completedEvent(session)), env, {});
    check('reponse HTTP 200', res.status === 200, `status=${res.status}`);
    check('corps "OK"', (await readText(res)) === 'OK');
    const db = env.DB;
    const s = state(db);
    check('exactement 1 commande', s.orders.length === 1, `(n=${s.orders.length})`);
    check('commande provider stripe', s.orders[0]?.provider === 'stripe');
    check('commande provider_id = session Stripe', s.orders[0]?.provider_id === session.id);
    check('commande status paid', s.orders[0]?.status === 'paid');
    check('commande montant 900 centimes (9,00 EUR)', s.orders[0]?.amount === 900, `(amount=${s.orders[0]?.amount})`);
    check('commande devise EUR', s.orders[0]?.currency === 'EUR', `(currency=${s.orders[0]?.currency})`);
    check('exactement 1 licence', s.licenses.length === 1, `(n=${s.licenses.length})`);
    check('licence liee a la commande', String(s.licenses[0]?.order_id) === String(s.orders[0]?.id));
    check('cle de licence non vide', /^BOTW-/.test(s.licenses[0]?.key || ''), `(key=${s.licenses[0]?.key})`);
    check('licence de niveau planner', s.licenses[0]?.status === 'planner', `(status=${s.licenses[0]?.status})`);
    check('aucun jeton de telechargement legacy (chemin compagnon)', env.DB.rows('downloads').length === 0);
    check('exactement 1 livraison consignee', s.deliveries.length === 1, `(n=${s.deliveries.length})`);
    check('livraison en statut sent', s.deliveries[0]?.status === 'sent');
    check('livraison porte le marqueur de licence', (s.deliveries[0]?.body || '').includes(s.licenses[0]?.key));
    check('exactement 1 e-mail emis', emails.length === 1, `(n=${emails.length})`);
    check('e-mail adresse a l\'acheteur', emails[0]?.to?.[0] === 'buyer@example.invalid');
    check('e-mail contient la cle de licence', (emails[0]?.text || '').includes(s.licenses[0]?.key));
    check('e-mail francais (lang=fr)', /acc[eè]s/i.test(emails[0]?.subject || ''), `(sujet=${emails[0]?.subject})`);
    const mail = emails[0] || {};
    const mailText = String(mail.text || '');
    const deliveredKey = s.licenses[0]?.key;
    check('objet : offre Planner nommee, pas Studio', /planner/i.test(mail.subject || '') && !/studio/i.test(mail.subject || ''), `(sujet=${mail.subject})`);
    check('corps : lien d\'activation du Companion', mailText.includes('https://bot-wow.com/companion.html'), '(lien absent)');
    check('corps : contact support exact', mailText.includes('botwow@outlook.com'), '(contact absent)');
    check('corps : reçu Stripe demande en cas de probleme', /re[cç]u\s+stripe/i.test(mailText), '(reçu Stripe absent)');
    check('corps : remboursement mentionne si livraison impossible', /remboursement/i.test(mailText) && /impossible/i.test(mailText), '(mention absente)');
    check('corps : aucun delai promis', !/(dans|sous|within|in)\s+\d+\s*(minute|heure|hour|jour|day|semaine|week|mois|month)/i.test(mailText), '(delai promis)');
    check('marqueur de deduplication intact dans le corps envoye', !!deliveredKey && mailText.startsWith('companion:' + deliveredKey), `(debut=${mailText.slice(0, 30)})`);
    check('marqueur de deduplication intact dans le recu de livraison', !!deliveredKey && String(s.deliveries[0]?.body || '').startsWith('companion:' + deliveredKey));
    check('html : cle mise en evidence et lien cliquable', !!deliveredKey && String(mail.html || '').includes('<strong>' + deliveredKey + '</strong>') && String(mail.html || '').includes('href="https://bot-wow.com/companion.html"'));
    check('evenement webhook journalise (idempotence)', s.events.length === 1 && s.events[0].id === 'payment:' + session.id);
    check('telemetrie : paiement confirme enregistre', env.TELEMETRY_DB.rows('events').length >= 1);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[2] Signature invalide — rejet 400, aucune ecriture');
{
  const { env, emails, restore } = createEnv();
  try {
    const session = buildSession({ id: 'cs_proof_badsig' });
    const res = await worker.fetch(webhookRequest(completedEvent(session), { secret: 'whsec_mauvais' }), env, {});
    check('reponse HTTP 400', res.status === 400, `status=${res.status}`);
    const s = state(env.DB);
    check('aucune commande', s.orders.length === 0);
    check('aucune licence', s.licenses.length === 0);
    check('aucune livraison', s.deliveries.length === 0);
    check('aucun e-mail emis', emails.length === 0);
    check('aucun evenement journalise', s.events.length === 0);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[3] Signature absente — rejet 400, aucune ecriture');
{
  const { env, emails, restore } = createEnv();
  try {
    const session = buildSession({ id: 'cs_proof_nosig' });
    const res = await worker.fetch(webhookRequest(completedEvent(session), { header: 'ABSENT' }), env, {});
    check('reponse HTTP 400', res.status === 400, `status=${res.status}`);
    const s = state(env.DB);
    check('aucune commande', s.orders.length === 0);
    check('aucune licence', s.licenses.length === 0);
    check('aucun e-mail emis', emails.length === 0);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[3b] Signature perimee (tolerance 300 s) — rejet 400');
{
  const { env, restore } = createEnv();
  try {
    const session = buildSession({ id: 'cs_proof_oldts' });
    const old = Math.floor(Date.now() / 1000) - 3600;
    const res = await worker.fetch(webhookRequest(completedEvent(session), { timestamp: old }), env, {});
    check('reponse HTTP 400 (hors tolerance)', res.status === 400, `status=${res.status}`);
    check('aucune commande', state(env.DB).orders.length === 0);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[3c] Signature avec timestamp non numerique — rejet 400 (pas de NaN)');
{
  const { env, restore } = createEnv();
  try {
    const session = buildSession({ id: 'cs_proof_nants' });
    const payload = JSON.stringify(completedEvent(session));
    const badTs = 'abc';
    const sig = createHmac('sha256', WEBHOOK_SECRET).update(`${badTs}.${payload}`).digest('hex');
    const res = await worker.fetch(new Request('https://api.bot-wow.com/api/stripe-webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${badTs},v1=${sig}` },
      body: payload,
    }), env, {});
    check('reponse HTTP 400 (timestamp invalide)', res.status === 400, `status=${res.status}`);
    check('aucune commande', state(env.DB).orders.length === 0);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[4] Evenement duplique — 200 puis 200, une seule licence');
{
  const { env, emails, restore } = createEnv();
  try {
    const session = buildSession({ id: 'cs_proof_duplicate' });
    const evt = completedEvent(session, 'evt_proof_duplicate');
    const r1 = await worker.fetch(webhookRequest(evt), env, {});
    const r2 = await worker.fetch(webhookRequest(evt), env, {});
    check('premier envoi 200', r1.status === 200, `status=${r1.status}`);
    check('second envoi 200', r2.status === 200, `status=${r2.status}`);
    const s = state(env.DB);
    check('toujours exactement 1 commande', s.orders.length === 1, `(n=${s.orders.length})`);
    check('toujours exactement 1 licence', s.licenses.length === 1, `(n=${s.licenses.length})`);
    check('toujours exactement 1 e-mail (pas de doublon client)', emails.length === 1, `(n=${emails.length})`);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[5] Evenement inconnu — accepte (200), jamais traite');
{
  const { env, emails, restore } = createEnv();
  try {
    const evt = { id: 'evt_proof_unknown', type: 'invoice.paid', data: { object: { id: 'in_x' } } };
    const res = await worker.fetch(webhookRequest(evt), env, {});
    check('reponse HTTP 200', res.status === 200, `status=${res.status}`);
    const s = state(env.DB);
    check('aucune commande', s.orders.length === 0);
    check('aucune licence', s.licenses.length === 0);
    check('aucun e-mail', emails.length === 0);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[6] Checkout non paye (payment_status=unpaid) — 200 sans livraison');
{
  const { env, emails, restore } = createEnv();
  try {
    const session = buildSession({ id: 'cs_proof_unpaid', payment_status: 'unpaid', status: 'open' });
    const res = await worker.fetch(webhookRequest(completedEvent(session)), env, {});
    check('reponse HTTP 200 (pas de livraison)', res.status === 200, `status=${res.status}`);
    const s = state(env.DB);
    check('aucune commande', s.orders.length === 0);
    check('aucune licence', s.licenses.length === 0);
    check('aucun e-mail', emails.length === 0);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[7] Montant incohérent (900 au lieu de 2000 legacy) — 400');
{
  const { env, emails, restore } = createEnv();
  try {
    const session = buildSession({ id: 'cs_proof_bad_amount', amount_total: 500, metadata: { price_key: 'planner' } });
    const res = await worker.fetch(webhookRequest(completedEvent(session)), env, {});
    check('reponse HTTP 400', res.status === 400, `status=${res.status}`);
    check('corps "Amount mismatch"', (await readText(res)) === 'Amount mismatch');
    check('aucune commande', state(env.DB).orders.length === 0);
    check('aucune licence', state(env.DB).licenses.length === 0);
    check('aucun e-mail', emails.length === 0);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[8] Devise incohérente (USD) sur un lien d\'offre inconnu — 400');
{
  /* L'offre est bien resolue (metadata.price_key=planner) mais la session ne
     provient pas d'un Payment Link d'offre connu : une devise etrangere ne
     doit jamais y etre acceptee. L'acceptation USD sur le vrai lien Planner
     est couverte en [24]. */
  const { env, emails, restore } = createEnv();
  try {
    const session = buildSession({ id: 'cs_proof_bad_ccy', currency: 'usd', payment_link: 'plink_inconnu' });
    const res = await worker.fetch(webhookRequest(completedEvent(session)), env, {});
    check('reponse HTTP 400', res.status === 400, `status=${res.status}`);
    check('aucune licence', state(env.DB).licenses.length === 0);
    check('aucun e-mail', emails.length === 0);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[9] Paiement confirme 29,00 EUR (Studio, anglais) — livraison');
{
  const { env, emails, restore } = createEnv();
  try {
    const session = buildSession({
      id: 'cs_live_proof_studio',
      amount_total: 2900,
      metadata: { price_key: 'studio', email: 'buyer@example.invalid', lang: 'en', journey_id: 'journey_proof_2' },
      payment_intent: 'pi_live_proof_studio',
    });
    const res = await worker.fetch(webhookRequest(completedEvent(session)), env, {});
    check('reponse HTTP 200', res.status === 200, `status=${res.status}`);
    const s = state(env.DB);
    check('exactement 1 commande', s.orders.length === 1);
    check('commande montant 2900 centimes (29,00 EUR)', s.orders[0]?.amount === 2900, `(amount=${s.orders[0]?.amount})`);
    check('exactement 1 licence', s.licenses.length === 1);
    check('licence de niveau studio', s.licenses[0]?.status === 'studio', `(status=${s.licenses[0]?.status})`);
    check('exactement 1 e-mail', emails.length === 1);
    check('objet en anglais (lang=en)', /studio/i.test(emails[0]?.subject || ''));
    const mail = emails[0] || {};
    const mailText = String(mail.text || '');
    check('objet : offre Studio nommee, pas Planner', /studio/i.test(mail.subject || '') && !/planner/i.test(mail.subject || ''), `(sujet=${mail.subject})`);
    check('corps : lien d\'activation du Companion', mailText.includes('https://bot-wow.com/companion.html'), '(lien absent)');
    check('corps : contact support exact', mailText.includes('botwow@outlook.com'), '(contact absent)');
    check('corps : recu Stripe demande en cas de probleme', /stripe receipt/i.test(mailText), '(recu Stripe absent)');
    check('corps : remboursement mentionne si livraison impossible', /refund/i.test(mailText) && /impossible/i.test(mailText), '(mention absente)');
    check('corps : aucun delai promis', !/(dans|sous|within|in)\s+\d+\s*(minute|heure|hour|jour|day|semaine|week|mois|month)/i.test(mailText), '(delai promis)');
    check('corps : anglais, pas de francais', !/[éèàçù]/i.test(mailText), '(caractere francais)');
    check('marqueur de deduplication intact', mailText.startsWith('companion:' + (s.licenses[0]?.key || 'SENTINEL')), `(debut=${mailText.slice(0, 30)})`);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[10] Session d\'un autre produit — 200, aucune livraison');
{
  const { env, emails, restore } = createEnv();
  try {
    const session = buildSession({
      id: 'cs_proof_foreign',
      amount_total: 500,
      currency: 'usd',
      metadata: { product: 'autre-produit' },
      payment_link: '',
    });
    const res = await worker.fetch(webhookRequest(completedEvent(session)), env, {});
    check('reponse HTTP 200 (accepte, non traite)', res.status === 200, `status=${res.status}`);
    const s = state(env.DB);
    check('aucune commande', s.orders.length === 0);
    check('aucune licence', s.licenses.length === 0);
    check('aucun e-mail', emails.length === 0);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[11] Erreur D1 a la creation de commande — 500, aucune licence');
{
  const { env, emails, restore } = createEnv({ failOn: /^INSERT INTO orders/ });
  try {
    const session = buildSession({ id: 'cs_proof_d1fail' });
    const res = await worker.fetch(webhookRequest(completedEvent(session)), env, {});
    check('reponse HTTP 500 (pas de faux succes)', res.status === 500, `status=${res.status}`);
    const s = state(env.DB);
    check('aucune commande creee', s.orders.length === 0);
    check('aucune licence', s.licenses.length === 0);
    check('aucun e-mail', emails.length === 0);
    check('evenement verrouille malgre l\'echec (rejeu Stripe attendu)', s.events.length === 1);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[12] Reprise apres erreur D1 — le verrou ne bloque pas le rejeu');
{
  /* Meme evenement, meme session : la base « tombe » une fois puis repare.
     Le second envoi doit aboutir (commande + licence + e-mail uniques). */
  const { env, emails, restore } = createEnv({ failOn: /^INSERT INTO orders/ });
  try {
    const session = buildSession({ id: 'cs_proof_d1retry' });
    const evt = completedEvent(session, 'evt_proof_d1retry');
    const r1 = await worker.fetch(webhookRequest(evt), env, {});
    check('premier envoi 500 (base en panne)', r1.status === 500, `status=${r1.status}`);

    /* Reparation : nouvelle base saine portant le meme verrou d'evenement. */
    const db2 = createDb({ label: 'botwow-production' });
    db2.tables.webhook_events.push({ id: 'payment:' + session.id, provider: 'stripe', processed_at: Date.now() });
    env.DB = db2;
    const r2 = await worker.fetch(webhookRequest(evt), env, {});
    check('second envoi 200 apres reparation', r2.status === 200, `status=${r2.status}`);
    const s = state(db2);
    check('exactement 1 commande', s.orders.length === 1, `(n=${s.orders.length})`);
    check('exactement 1 licence', s.licenses.length === 1, `(n=${s.licenses.length})`);
    check('exactement 1 e-mail', emails.length === 1, `(n=${emails.length})`);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[13] Erreur Resend (cle configuree) — droits durables, 500 pour rejeu Stripe');
{
  const { env, emails, restore } = createEnv({ resend: 'fail' });
  try {
    const session = buildSession({ id: 'cs_proof_resendfail' });
    const res = await worker.fetch(webhookRequest(completedEvent(session)), env, {});
    check('reponse HTTP 500 (Stripe doit rejouer)', res.status === 500, `status=${res.status}`);
    const s = state(env.DB);
    check('commande creee (droit conserve)', s.orders.length === 1);
    check('licence creee (droit conserve)', s.licenses.length === 1);
    check('aucun e-mail emis', emails.length === 0, `(n=${emails.length})`);
    check('livraison consignee en statut pending', s.deliveries.length === 1 && s.deliveries[0].status === 'pending', `(status=${s.deliveries[0]?.status})`);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[14] Retry apres erreur Resend — un seul e-mail au total');
{
  const { env, emails, restore } = createEnv({ resend: 'fail' });
  try {
    const session = buildSession({ id: 'cs_proof_resendretry' });
    const evt = completedEvent(session, 'evt_proof_resendretry');
    const r1 = await worker.fetch(webhookRequest(evt), env, {});
    check('premier envoi 500 (e-mail en attente, rejeu Stripe)', r1.status === 500, `status=${r1.status}`);
    check('aucun e-mail tant que Resend echoue', emails.length === 0, `(n=${emails.length})`);

    /* Resend redevient sain : on rejoue le meme evenement signe. */
    restore();
    const second = createEnv();
    second.env.DB = env.DB; // meme etat de base
    try {
      const r2 = await worker.fetch(webhookRequest(evt), second.env, {});
      check('rejeu 200', r2.status === 200, `status=${r2.status}`);
      const s = state(second.env.DB);
      check('toujours exactement 1 licence', s.licenses.length === 1, `(n=${s.licenses.length})`);
      check('exactement 1 e-mail emis au total', second.emails.length === 1, `(n=${second.emails.length})`);
      check('livraison finale en statut sent', s.deliveries.some((d) => d.status === 'sent'));
    } finally { second.restore(); }
  } catch (e) {
    restore();
    throw e;
  }
}

// ==========================================================================
console.log('\n[15] Double reception simultanee — une seule livraison');
{
  /* Honnetete : ce scenario prouve l'entrelacement de deux requetes du meme
     evenement signe (interleaving reel des await) et le garde-fou UNIQUE de
     `webhook_events` / `orders.provider_id`. Il ne prouve PAS du parallellisme
     true : le mock D1 est monothread, comme l'est un Worker Cloudflare. */
  const { env, emails, restore } = createEnv();
  try {
    const session = buildSession({ id: 'cs_proof_concurrent' });
    const evt = completedEvent(session, 'evt_proof_concurrent');
    const [r1, r2] = await Promise.all([
      worker.fetch(webhookRequest(evt), env, {}),
      worker.fetch(webhookRequest(evt), env, {}),
    ]);
    check('les deux envois repondent 200', r1.status === 200 && r2.status === 200, `(${r1.status}, ${r2.status})`);
    const s = state(env.DB);
    check('exactement 1 commande', s.orders.length === 1, `(n=${s.orders.length})`);
    check('exactement 1 licence', s.licenses.length === 1, `(n=${s.licenses.length})`);
    check('exactement 1 e-mail', emails.length === 1, `(n=${emails.length})`);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[16] Livraison unique apres plusieurs rejeux (3 envois)');
{
  const { env, emails, restore } = createEnv();
  try {
    const session = buildSession({ id: 'cs_proof_replay3' });
    const evt = completedEvent(session, 'evt_proof_replay3');
    for (let i = 0; i < 3; i++) {
      const r = await worker.fetch(webhookRequest(evt), env, {});
      check(`envoi ${i + 1} -> 200`, r.status === 200, `status=${r.status}`);
    }
    const s = state(env.DB);
    check('exactement 1 licence apres 3 envois', s.licenses.length === 1, `(n=${s.licenses.length})`);
    check('exactement 1 commande apres 3 envois', s.orders.length === 1, `(n=${s.orders.length})`);
    check('exactement 1 e-mail apres 3 envois', emails.length === 1, `(n=${emails.length})`);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[17] Session incomplete + STRIPE_SECRET_KEY — relecture Stripe puis livraison');
{
  /* L'evenement porte une session tronquee (amount_total / payment_status
     absents, comme Stripe peut le faire). Le Worker doit relire la session
     complete via l'API Stripe, puis livrer normalement. */
  const partial = buildSession({ id: 'cs_proof_partial' });
  delete partial.amount_total;
  delete partial.payment_status;
  const complete = buildSession({ id: 'cs_proof_partial' });
  const { env, emails, outbound, restore } = createEnv({ stripeSession: complete });
  try {
    const res = await worker.fetch(webhookRequest(completedEvent(partial)), env, {});
    check('reponse HTTP 200', res.status === 200, `status=${res.status}`);
    check('la session est relue via l\'API Stripe', outbound.some((u) => u.includes('/checkout/sessions/') && u.includes('expand[]=line_items')), `(appels: ${outbound.join(' | ')})`);
    const s = state(env.DB);
    check('exactement 1 commande apres relecture', s.orders.length === 1, `(n=${s.orders.length})`);
    check('exactement 1 licence', s.licenses.length === 1);
    check('exactement 1 e-mail', emails.length === 1, `(n=${emails.length})`);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[18] Session incomplete SANS STRIPE_SECRET_KEY — 500 (explicite)');
{
  const partial = buildSession({ id: 'cs_proof_partial_nokey' });
  delete partial.amount_total;
  const { env, restore } = createEnv({ stripeKey: false });
  try {
    const res = await worker.fetch(webhookRequest(completedEvent(partial)), env, {});
    check('reponse HTTP 500', res.status === 500, `status=${res.status}`);
    check('aucune commande', state(env.DB).orders.length === 0);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[19] STRIPE_WEBHOOK_SECRET absent — 500 fail-closed');
{
  const { env, restore } = createEnv({ webhookSecret: false });
  try {
    const session = buildSession({ id: 'cs_proof_nosecret' });
    const res = await worker.fetch(webhookRequest(completedEvent(session), { secret: 'whsec_absent' }), env, {});
    check('reponse HTTP 500', res.status === 500, `status=${res.status}`);
    check('aucune commande', state(env.DB).orders.length === 0);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[20] Session Payment Link reconnue par ses metadonnees (chemin live)');
{
  /* Une session issue d'un Payment Link Stripe : pas de prix cote serveur,
     la reconnaissance vient de metadata.price_key porte par le lien. */
  const { env, emails, restore } = createEnv();
  try {
    const session = buildSession({
      id: 'cs_live_proof_link',
      amount_total: 900,
      metadata: { price_key: 'planner', email: 'buyer@example.invalid', lang: 'fr', journey_id: 'journey_proof_3' },
      payment_link: 'plink_1UbIoJRnrMmUAHDtGYXfbz3m',
    });
    const res = await worker.fetch(webhookRequest(completedEvent(session)), env, {});
    check('reponse HTTP 200', res.status === 200, `status=${res.status}`);
    check('exactement 1 commande', state(env.DB).orders.length === 1);
    check('exactement 1 licence', state(env.DB).licenses.length === 1);
    check('exactement 1 e-mail', emails.length === 1);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[21] Session Payment Link SANS metadonnees — comportement actuel documente');
{
  /* Comportement verrouille par ce test : sans price_key ni libelle produit
     connu, la session est ignoree (200, aucune livraison). Un lien de
     paiement mal configure cote Stripe ne perd donc PAS d'argent
     silencieusement cote licence — mais aucune commande n'est creee : les
     metadonnees des Payment Link vivants restent a verifier par le
     proprietaire dans le dashboard Stripe. */
  const { env, emails, restore } = createEnv();
  try {
    const session = buildSession({
      id: 'cs_live_proof_nometa',
      amount_total: 900,
      metadata: {},
      payment_link: 'plink_inconnu',
    });
    const res = await worker.fetch(webhookRequest(completedEvent(session)), env, {});
    check('reponse HTTP 200 (ignoree)', res.status === 200, `status=${res.status}`);
    check('aucune commande creee', state(env.DB).orders.length === 0);
    check('aucun e-mail', emails.length === 0);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[22] Chaine complete : paiement -> licence -> acces premium (/api/access)');
{
  const { env, emails, restore } = createEnv();
  try {
    /* 1. Paiement confirme par un webhook Stripe signe (Stripe simule).
       Le parcours n'est pas dans les metadonnees : il vient du
       client_reference_id ajoute au Payment Link par analytics.js. */
    const session = buildSession({ id: 'cs_live_proof_access' });
    delete session.metadata.journey_id;
    session.client_reference_id = 'j_bridge_proof';
    const res = await worker.fetch(webhookRequest(completedEvent(session)), env, {});
    check('webhook 200', res.status === 200, `status=${res.status}`);
    const licenses = state(env.DB).licenses;
    check('licence creee', licenses.length === 1);
    check('e-mail de livraison prepare', emails.length === 1);
    check('journey_id du navigateur relie le webhook (client_reference_id)',
      env.TELEMETRY_DB.rows('events').some((e) => Array.isArray(e.params) && e.params.includes('j_bridge_proof')));
    /* 2. Le client colle la cle : /api/access doit ouvrir le bon palier. */
    const key = licenses[0] && licenses[0].key;
    const access = (k) => worker.fetch(new Request('https://api.bot-wow.com/api/access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: k, journey_id: 'j_bridge_proof' }),
    }), env, {});
    const okRes = await access(key);
    const okBody = await okRes.json();
    check('acces 200 pour la cle livree', okRes.status === 200, `status=${okRes.status}`);
    check('palier planner accorde', okBody.ok === true && okBody.tier === 'planner', JSON.stringify(okBody));
    check('activation de licence mesuree (license_activated)',
      env.TELEMETRY_DB.rows('events').some((e) => Array.isArray(e.params) && e.params.includes('license_activated')));
    const badRes = await access('AAAA-BBBB-CCCC');
    const badBody = await badRes.json();
    check('cle inconnue refusee 404', badRes.status === 404 && badBody.error === 'invalid_key', `status=${badRes.status} body=${JSON.stringify(badBody)}`);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[23] Vente reelle : notification administrative sans cle complete');
{
  const { env, emails, restore } = createEnv({ adminEmail: 'owner@example.invalid' });
  try {
    const session = buildSession({ id: 'cs_live_proof_admin' });
    const res = await worker.fetch(webhookRequest(completedEvent(session)), env, {});
    check('webhook 200', res.status === 200, `status=${res.status}`);
    const admin = emails.find((e) => String(e.to || '').includes('owner@example.invalid'));
    check('notification admin envoyee', !!admin, '(destinataires=' + emails.map((e) => e.to).join(',') + ')');
    const body = admin ? String(admin.text || admin.html || '') : '';
    check('notification : offre et montant', /planner/i.test(body) && /9[.,]00/.test(body), body.slice(0, 140));
    const fullKey = (state(env.DB).licenses[0] || {}).key || 'SENTINEL';
    check('notification : aucune cle complete', !!admin && !body.includes(fullKey));
    check('notification : aucun e-mail client', !!admin && !body.includes('buyer@example.invalid'));
    check('livraison client toujours envoyee', emails.some((e) => String(e.to || '').includes('buyer@example.invalid')));
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[24] Devises : EUR strict, devise etrangere seulement si Payment Link connu');
{
  /* EUR : controle EXACT inchange. */
  const eur = createEnv();
  try {
    const okSession = buildSession({ id: 'cs_ccy_eur_900' });
    const okRes = await worker.fetch(webhookRequest(completedEvent(okSession)), eur.env, {});
    check('EUR 900 : 200', okRes.status === 200, `status=${okRes.status}`);
    check('EUR 900 : une licence', state(eur.env.DB).licenses.length === 1);
    const eurConv = eur.env.TELEMETRY_DB.rows('events').find((e) => /value_eur/.test(e.sql));
    check('EUR 900 : value_eur = 9', !!eurConv && eurConv.params[4] === 9, eurConv ? `(value=${eurConv.params[4]})` : '(aucune conversion)');
  } finally { eur.restore(); }

  const eurBad = createEnv();
  try {
    const badSession = buildSession({ id: 'cs_ccy_eur_901', amount_total: 901 });
    const badRes = await worker.fetch(webhookRequest(completedEvent(badSession)), eurBad.env, {});
    check('EUR 901 : 400', badRes.status === 400, `status=${badRes.status}`);
    check('EUR 901 : aucune licence', state(eurBad.env.DB).licenses.length === 0);
  } finally { eurBad.restore(); }

  /* USD paye sur le vrai Payment Link Planner : accepte et stocke. */
  const usd = createEnv();
  try {
    const session = buildSession({ id: 'cs_ccy_usd_planner', currency: 'usd', amount_total: 1006 });
    const res = await worker.fetch(webhookRequest(completedEvent(session)), usd.env, {});
    check('USD 1006 sur lien Planner : 200', res.status === 200, `status=${res.status}`);
    const s = state(usd.env.DB);
    check('USD : une commande', s.orders.length === 1, `(n=${s.orders.length})`);
    check('USD : devise reelle stockee (colonne)', s.orders[0]?.currency === 'USD', `(currency=${s.orders[0]?.currency})`);
    check('USD : montant reel stocke', s.orders[0]?.amount === 1006, `(amount=${s.orders[0]?.amount})`);
    let meta = {};
    try { meta = JSON.parse(s.orders[0]?.metadata || '{}'); } catch {}
    check('USD : devise + montant dans metadata', meta.currency === 'USD' && meta.amount === 1006, JSON.stringify(meta));
    check('USD : une licence', s.licenses.length === 1);
    const usdConv = usd.env.TELEMETRY_DB.rows('events').find((e) => /value_eur/.test(e.sql));
    check('USD : value_eur non alimente (pas de faux euro)', !!usdConv && usdConv.params[4] === null, usdConv ? `(value=${usdConv.params[4]})` : '(aucune conversion)');
  } finally { usd.restore(); }

  /* USD sur un lien inconnu : refuse, meme si metadata.price_key resout l'offre. */
  const usdUnknown = createEnv();
  try {
    const session = buildSession({ id: 'cs_ccy_usd_unknown', currency: 'usd', amount_total: 1006, payment_link: 'plink_inconnu' });
    const res = await worker.fetch(webhookRequest(completedEvent(session)), usdUnknown.env, {});
    check('USD sur lien inconnu : 400', res.status === 400, `status=${res.status}`);
    check('USD sur lien inconnu : aucune commande', state(usdUnknown.env.DB).orders.length === 0);
  } finally { usdUnknown.restore(); }

  /* Devise exotique ISO 4217 sur un bon lien : acceptee. */
  const exotic = createEnv();
  try {
    const session = buildSession({
      id: 'cs_ccy_jpy_studio', currency: 'jpy', amount_total: 4500,
      metadata: { price_key: 'studio', email: 'buyer@example.invalid', lang: 'fr' },
      payment_link: 'plink_1UbIoKRnrMmUAHDtQnO7HFRk',
    });
    const res = await worker.fetch(webhookRequest(completedEvent(session)), exotic.env, {});
    check('JPY sur lien Studio : 200', res.status === 200, `status=${res.status}`);
    const s = state(exotic.env.DB);
    check('JPY : devise reelle stockee', s.orders[0]?.currency === 'JPY', `(currency=${s.orders[0]?.currency})`);
    check('JPY : une licence Studio', s.licenses[0]?.status === 'studio', `(status=${s.licenses[0]?.status})`);
  } finally { exotic.restore(); }

  /* Session non payee : jamais de licence, meme en devise etrangere sur bon lien. */
  const unpaid = createEnv();
  try {
    const session = buildSession({ id: 'cs_ccy_usd_unpaid', currency: 'usd', amount_total: 1006, payment_status: 'unpaid' });
    const res = await worker.fetch(webhookRequest(completedEvent(session)), unpaid.env, {});
    check('USD non paye : pas 200 de livraison', res.status === 400, `status=${res.status}`);
    check('USD non paye : aucune licence', state(unpaid.env.DB).licenses.length === 0);
    check('USD non paye : aucune commande', state(unpaid.env.DB).orders.length === 0);
  } finally { unpaid.restore(); }

  /* Devise mal formee : refusee. */
  const malformed = createEnv();
  try {
    const session = buildSession({ id: 'cs_ccy_bad_code', currency: 'us', amount_total: 1006 });
    const res = await worker.fetch(webhookRequest(completedEvent(session)), malformed.env, {});
    check('code devise mal forme : 400', res.status === 400, `status=${res.status}`);
  } finally { malformed.restore(); }
}

// ==========================================================================
console.log('');
console.log(failures === 0
  ? `CHEMIN DE L'ARGENT (WORKER RÉEL) : OK — ${checks} controles passent`
  : `CHEMIN DE L'ARGENT : ${failures} ECHEC(S) sur ${checks} controles`);
process.exit(failures === 0 ? 0 : 1);