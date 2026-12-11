#!/usr/bin/env node
/**
 * tests/cron-sales-watch.test.mjs - surveillance commerciale par cron Cloudflare.
 *
 * MISSION (2026-12-10, tache 22) : la surveillance des ventes doit continuer
 * quand le PC du proprietaire est eteint. Le handler `scheduled` du Worker
 * `botwow-api` est appele avec un D1 SIMULE (meme approche que
 * tests/stripe-webhook-proof.test.mjs : toute requete non reconnue fait
 * echouer bruyamment, aucune ecriture D1 n'est acceptee) + ADMIN_EMAIL +
 * Resend simule.
 *
 * Verifie :
 *   1. aucune anomalie et aucun nouveau paiement -> aucun e-mail ;
 *   2. commande payee sans licence -> e-mail avec reference MASQUEE ;
 *   3. cle de licence complete JAMAIS presente dans l'e-mail ;
 *   4. livraison pending -> comptee, e-mail client jamais repris ;
 *   5. erreur D1 -> aucun crash (le handler se termine) ;
 *   6. nouveau payment_confirmed depuis le dernier passage -> e-mail, et
 *      le dernier compte est memorise dans RATE_LIMIT (`cron:sales:last`).
 *
 * Aucun reseau : fetch est mocke. Aucune donnee personnelle reelle
 * (`.invalid` uniquement). Aucun paiement, aucun e-mail reel.
 */
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
const workerPath = join(HERE, '.worker-under-test-cron.mjs');
writeFileSync(workerPath, workerSource);
const worker = (await import(pathToFileURL(workerPath).href + '?t=' + Date.now())).default;
try { rmSync(workerPath, { force: true }); } catch {}

const FULL_KEY = 'BOTW-1111-2222-3333-4444';
const MASKED_KEY = 'BOTW-1...4444';
const FULL_ORDER_REF = 'cs_live_ABC123456789SECRET';
const MASKED_ORDER_REF = 'cs_liv...CRET';

/* ---------------------------------------------------------------- mock D1
 * Lecture seule : toute ecriture D1 leve une erreur et est consignee.
 * Seules les requetes exactes emises par runSalesWatch sont acceptees.
 */
function createDb({ label = 'mock-d1', orders = [], licenses = [], deliveries = [], events = [], failOn = null } = {}) {
  const writes = [];
  function boom(kind, sql) { throw new Error(`mock D1 (${label}) : ${kind} non pris en charge -> ${sql}`); }
  function normalize(sql) { return String(sql).replace(/\s+/g, ' ').trim(); }
  function guard(sql) {
    if (failOn && failOn.test(sql)) throw new Error('D1 indisponible (injecte) : ' + sql);
  }

  function all(sql, params) {
    const s = normalize(sql);
    guard(s);
    if (/^SELECT o\.id AS order_id, o\.provider_id AS provider_id FROM orders o LEFT JOIN licenses l ON l\.order_id = o\.id WHERE o\.status = 'paid' AND l\.id IS NULL ORDER BY o\.created_at DESC LIMIT 10$/.test(s)) {
      const licensed = new Set(licenses.map((l) => String(l.order_id)));
      return orders
        .filter((o) => o.status === 'paid' && !licensed.has(String(o.id)))
        .sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0))
        .slice(0, 10)
        .map((o) => ({ order_id: o.id, provider_id: o.provider_id }));
    }
    if (/^SELECT l\.key AS license_key FROM licenses l WHERE l\.created_at >= \? AND NOT EXISTS \(SELECT 1 FROM deliveries d WHERE d\.kind = 'delivery' AND d\.status = 'sent' AND d\.body LIKE '%' \|\| l\.key \|\| '%'\) ORDER BY l\.created_at DESC LIMIT 10$/.test(s)) {
      const cutoff = Number(params[0]);
      return licenses
        .filter((l) => Number(l.created_at || 0) >= cutoff)
        .filter((l) => !deliveries.some((d) => d.kind === 'delivery' && d.status === 'sent' && String(d.body || '').includes(l.key)))
        .sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0))
        .slice(0, 10)
        .map((l) => ({ license_key: l.key }));
    }
    if (/^SELECT status, COUNT\(\*\) AS n FROM deliveries WHERE status != 'sent' GROUP BY status$/.test(s)) {
      const counts = new Map();
      for (const d of deliveries) {
        if (d.status !== 'sent') counts.set(d.status, (counts.get(d.status) || 0) + 1);
      }
      return [...counts.entries()].map(([status, n]) => ({ status, n }));
    }
    if (/^SELECT event, COUNT\(\*\) AS n FROM events WHERE test = 0 AND ts > \? AND event IN \('payment_confirmed','license_created','delivery_sent','delivery_failed','license_activated'\) GROUP BY event$/.test(s)) {
      const cutoff = Number(params[0]);
      const allowed = ['payment_confirmed', 'license_created', 'delivery_sent', 'delivery_failed', 'license_activated'];
      const counts = new Map();
      for (const e of events) {
        if (Number(e.test || 0) === 0 && Number(e.ts || 0) > cutoff && allowed.includes(e.event)) {
          counts.set(e.event, (counts.get(e.event) || 0) + 1);
        }
      }
      return [...counts.entries()].map(([event, n]) => ({ event, n }));
    }
    boom('lecture', sql);
  }

  function first(sql, params) {
    const s = normalize(sql);
    guard(s);
    if (/^SELECT COUNT\(\*\) AS n FROM events WHERE event = 'license_activated' AND journey_id IS NOT NULL AND test = 0 AND ts > \?$/.test(s)) {
      const cutoff = Number(params[0]);
      const n = events.filter((e) => e.event === 'license_activated' && e.journey_id !== null && e.journey_id !== undefined && Number(e.test || 0) === 0 && Number(e.ts || 0) > cutoff).length;
      return { n };
    }
    boom('lecture (first)', sql);
  }

  return {
    label,
    writes,
    prepare(sql) {
      let params = [];
      const stmt = {
        bind(...args) { params = args; return stmt; },
        async first() { return first(sql, params); },
        async all() { return { results: all(sql, params) }; },
        async run() {
          writes.push(normalize(sql));
          boom('ecriture', sql);
        },
      };
      return stmt;
    },
    async batch(list) { for (const st of list) await st.run(); },
  };
}

/* ----------------------------------------------------------- environnement */
function createEnv({ data = {}, kv = {}, adminEmail = 'owner@example.invalid', resend = true } = {}) {
  const emails = [];
  const store = new Map(Object.entries(kv));
  const env = {
    DB: createDb({
      label: 'botwow-production',
      orders: data.orders || [],
      licenses: data.licenses || [],
      deliveries: data.deliveries || [],
      failOn: data.failOn || null,
    }),
    TELEMETRY_DB: createDb({ label: 'botwow-analytics', events: data.events || [] }),
    RATE_LIMIT: {
      get: async (k) => (store.has(k) ? store.get(k) : null),
      put: async (k, v) => { store.set(k, v); },
    },
    MAIL_FROM: 'BOT-WOW <licences@bot-wow.com>',
    ADMIN_EMAIL: adminEmail,
  };
  if (resend) env.RESEND_API_KEY = 're_cron_mock_key';

  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u === 'https://api.resend.com/emails') {
      emails.push(JSON.parse(opts.body));
      return new Response(JSON.stringify({ id: 're_cron_' + emails.length }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error('fetch inattendu dans le mock: ' + u);
  };
  return { env, emails, store, restore() { globalThis.fetch = realFetch; } };
}

async function runCron(env, cron = '0 * * * *') {
  let threw = false;
  try {
    await worker.scheduled({ cron }, env, {});
  } catch {
    threw = true;
  }
  return threw;
}

const NOW = Date.now();

// ==========================================================================
console.log('\n[1] Aucune anomalie, aucun nouveau paiement -> aucun e-mail');
{
  const { env, emails, store, restore } = createEnv({
    data: {
      orders: [{ id: 'ord_ok', provider: 'stripe', provider_id: 'cs_ok', status: 'paid', created_at: NOW }],
      licenses: [{ id: 1, order_id: 'ord_ok', key: FULL_KEY, created_at: NOW }],
      deliveries: [{ kind: 'delivery', status: 'sent', body: 'companion:' + FULL_KEY }],
      events: [
        { event: 'payment_confirmed', test: 0, ts: NOW },
        { event: 'license_created', test: 0, ts: NOW },
        { event: 'delivery_sent', test: 0, ts: NOW },
      ],
    },
    kv: { 'cron:sales:last': '1' },
  });
  try {
    const threw = await runCron(env);
    check('le handler se termine sans exception', threw === false);
    check('aucun e-mail envoye', emails.length === 0, `(n=${emails.length})`);
    check('aucune ecriture D1', env.DB.writes.length === 0, `(${env.DB.writes.join(' | ')})`);
    check('dernier compte inchange', store.get('cron:sales:last') === '1', `(${store.get('cron:sales:last')})`);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[2] Commande payee sans licence -> e-mail avec reference masquee');
{
  const { env, emails, restore } = createEnv({
    data: {
      orders: [{ id: 'ord_paid', provider: 'stripe', provider_id: FULL_ORDER_REF, status: 'paid', created_at: NOW }],
    },
  });
  try {
    const threw = await runCron(env);
    check('le handler se termine sans exception', threw === false);
    check('exactement 1 e-mail admin', emails.length === 1, `(n=${emails.length})`);
    const mail = emails[0] || {};
    check('destinataire = ADMIN_EMAIL', Array.isArray(mail.to) && mail.to[0] === 'owner@example.invalid', JSON.stringify(mail.to));
    check('sujet : anomalie signalee', /anomalie/i.test(mail.subject || ''), mail.subject);
    check('reference de commande masquee presente', String(mail.text || '').includes(MASKED_ORDER_REF));
    check('reference de commande complete ABSENTE', !String(mail.text || '').includes(FULL_ORDER_REF));
    check('aucune ecriture D1', env.DB.writes.length === 0);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[3] Licence recente sans livraison -> cle complete jamais presente');
{
  const { env, emails, restore } = createEnv({
    data: {
      licenses: [{ id: 7, order_id: 'ord_7', key: FULL_KEY, created_at: NOW }],
    },
  });
  try {
    const threw = await runCron(env);
    check('le handler se termine sans exception', threw === false);
    check('exactement 1 e-mail admin', emails.length === 1, `(n=${emails.length})`);
    const text = String((emails[0] || {}).text || '');
    check('cle masquee presente', text.includes(MASKED_KEY));
    check('cle complete ABSENTE', !text.includes(FULL_KEY));
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[4] Livraison pending -> comptee, e-mail client jamais repris');
{
  const { env, emails, restore } = createEnv({
    data: {
      deliveries: [{ kind: 'delivery', status: 'pending', email: 'buyer@example.invalid', body: 'companion:BOTW-0000-0000-0000-0000' }],
    },
  });
  try {
    const threw = await runCron(env);
    check('le handler se termine sans exception', threw === false);
    check('exactement 1 e-mail admin', emails.length === 1, `(n=${emails.length})`);
    const text = String((emails[0] || {}).text || '');
    check('livraison pending comptee', /pending=1/.test(text), text.slice(0, 200));
    check('aucun e-mail client dans le message', !text.includes('buyer@example.invalid'));
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[5] Erreur D1 -> pas de crash (jamais bloquant)');
{
  const { env, emails, restore } = createEnv({
    data: { failOn: /^SELECT o\.id AS order_id/ },
  });
  try {
    const threw = await runCron(env);
    check('le handler se termine malgre l\'erreur D1', threw === false);
    check('aucun e-mail envoye sur erreur', emails.length === 0, `(n=${emails.length})`);
  } finally { restore(); }
}

// ==========================================================================
console.log('\n[6] Nouveau payment_confirmed -> e-mail meme sans anomalie + memoire KV');
{
  const { env, emails, store, restore } = createEnv({
    data: {
      events: [
        { event: 'payment_confirmed', test: 0, ts: NOW },
        { event: 'payment_confirmed', test: 0, ts: NOW },
        { event: 'payment_confirmed', test: 0, ts: NOW },
        { event: 'license_activated', test: 0, ts: NOW, journey_id: 'j_1' },
        { event: 'license_activated', test: 0, ts: NOW, journey_id: null },
      ],
    },
    kv: { 'cron:sales:last': '2' },
  });
  try {
    const threw = await runCron(env);
    check('le handler se termine sans exception', threw === false);
    check('exactement 1 e-mail admin', emails.length === 1, `(n=${emails.length})`);
    const text = String((emails[0] || {}).text || '');
    check('nouveau paiement signale', /Nouveau payment_confirmed depuis le dernier passage: oui/.test(text));
    check('compteurs du funnel presents', /payment_confirmed=3/.test(text) && /license_activated=2/.test(text) && /attribuees=1/.test(text), text.slice(0, 400));
    check('dernier compte memorise (KV)', store.get('cron:sales:last') === '3', `(${store.get('cron:sales:last')})`);
    check('aucune ecriture D1', env.DB.writes.length === 0);
  } finally { restore(); }
}

// ==========================================================================
console.log('');
console.log(failures === 0
  ? `SURVEILLANCE VENTES (CRON, WORKER REEL) : OK — ${checks} controles passent`
  : `SURVEILLANCE VENTES : ${failures} ECHEC(S) sur ${checks} controles`);
process.exit(failures === 0 ? 0 : 1);
