#!/usr/bin/env node
/**
 * stripe-fulfillment-live.test.mjs
 *
 * ExÃ©cute RÃ‰ELLEMENT le Worker `worker/index.js` de `main` (importÃ© tel quel,
 * non modifiÃ©) avec un `env` simulÃ© : fausse D1 en mÃ©moire, KV en mÃ©moire,
 *fetch Stripe/Resend mockÃ©s. Aucun paiement, aucun e-mail rÃ©el, aucune
 * donnÃ©e personnelle (adresses `.invalid` uniquement).
 *
 * Objectif : prouver par exÃ©cution, et non par lecture de code, le chemin
 * Payment Link -> webhook -> signature -> idempotence -> commande D1 ->
 * licence -> e-mail, ainsi que les cas nÃ©gatifs (signature invalide, doublon,
 * hors ordre, montant modifiÃ©, autre produit, remboursement, litige).
 *
 * Conventions : mÃªme style que les autres tests du dÃ©pÃ´t (script Node qui
 * sort en 1 si au moins un contrÃ´le Ã©choue).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMockD1, createMockKv } from './helpers/mock-d1.mjs';
import {
  buildSession,
  completedEvent,
  event,
  signPayload,
  webhookRequest,
  WEBHOOK_SECRET,
  STRIPE_SECRET_KEY,
} from './helpers/stripe-fixtures.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else {
    failures += 1;
    console.log(`  FAIL ${name}${detail ? ' â€” ' + detail : ''}`);
  }
}

// --- Chargement du Worker rÃ©el (copie de travail, jamais modifiÃ©e) ----------
const workerSource = readFileSync(join(REPO, 'worker', 'index.js'), 'utf8');
const workerPath = join(HERE, '.worker-under-test.mjs');
writeFileSync(workerPath, workerSource);
const worker = (await import('file:///' + workerPath.replace(/\\/g, '/') + '?t=' + Date.now())).default;

// --- Environnement simulÃ© ---------------------------------------------------
function createEnv({ withWebhookSecret = true, stripeSession = null } = {}) {
  const emails = [];
  const env = {
    DB: createMockD1({ label: 'botwow-production' }),
    TELEMETRY_DB: createMockD1({ label: 'botwow-analytics' }),
    RATE_LIMIT: createMockKv(),
    STRIPE_SECRET_KEY,
    RESEND_API_KEY: 're_test_botwow_mock_key',
    MAIL_FROM: 'BOT-WOW <licences@bot-wow.com>',
    CONTACT_EMAIL: 'support@bot-wow.com',
    ASSETS: { fetch: async () => new Response('', { status: 404 }) },
  };
  if (withWebhookSecret) env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
  const fetchLog = [];
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    fetchLog.push(u);
    if (u.startsWith('https://api.stripe.com/v1/checkout/sessions/')) {
      if (stripeSession === null) throw new Error('fetch Stripe inattendu: ' + u);
      return new Response(JSON.stringify(stripeSession), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u === 'https://api.resend.com/emails') {
      const payload = JSON.parse(opts.body);
      emails.push(payload);
      return new Response(JSON.stringify({ id: 're_mock_' + emails.length }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    throw new Error('fetch inattendu dans le mock: ' + u);
  };
  return { env, emails, fetchLog };
}

async function readBody(res) {
  return (await res.text()).trim();
}

function summarize(db) {
  const orders = db.rows('orders');
  const licenses = db.rows('licenses');
  const deliveries = db.rows('deliveries');
  return { orders, licenses, deliveries };
}

// ===========================================================================
console.log('\n[1] Paiement Stripe valide (Planner 9,00 EUR) â€” succÃ¨s complet');
{
  const { env, emails } = createEnv();
  const session = buildSession();
  const res = await worker.fetch(webhookRequest(completedEvent(session)), env, {});
  check('rÃ©ponse HTTP 200', res.status === 200, `status=${res.status}`);
  check('corps "OK"', (await readBody(res)) === 'OK');
  const { orders, licenses, deliveries } = summarize(env.DB);
  check('exactement 1 commande en base', orders.length === 1, `orders=${orders.length}`);
  check('commande provider stripe', orders[0] && orders[0].provider === 'stripe');
  check('commande provider_id = session', orders[0] && orders[0].provider_id === 'cs_test_a1Planner001');
  check('commande status paid', orders[0] && orders[0].status === 'paid');
  check('commande montant 900 (centimes)', orders[0] && orders[0].amount === 900);
  check('commande currency EUR (normalisée par sessionToPayment)', orders[0] && orders[0].currency === 'EUR', orders[0] && orders[0].currency);
  check('commande rÃ©fÃ©rence le payment_intent', orders[0] && String(orders[0].metadata).includes('pi_3MqPlanner001'), orders[0] && orders[0].metadata);
  check('exactement 1 licence', licenses.length === 1, `licenses=${licenses.length}`);
  check('licence de niveau planner', licenses[0] && licenses[0].status === 'planner', licenses[0] && licenses[0].status);
  check('licence liÃ©e Ã  la commande', licenses[0] && String(licenses[0].order_id) === String(orders[0].id));
  check('clÃ© de licence non vide', licenses[0] && typeof licenses[0].key === 'string' && licenses[0].key.length >= 8);
  check('aucun jeton de tÃ©lÃ©chargement (chemin compagnon)', env.DB.rows('downloads').length === 0);
  check('exactement 1 livraison consignÃ©e', deliveries.length === 1, `deliveries=${deliveries.length}`);
  check('livraison marquÃ©e envoyÃ©e', deliveries[0] && deliveries[0].status === 'sent', deliveries[0] && deliveries[0].status);
  check('livraison porte le marqueur de licence', deliveries[0] && String(deliveries[0].body).includes('companion:' + (licenses[0] ? licenses[0].key : '')));
  check('exactement 1 e-mail rÃ©ellement Ã©mis', emails.length === 1, `emails=${emails.length}`);
  check("e-mail adressÃ© Ã  l'acheteur", emails[0] && emails[0].to[0] === 'buyer@example.invalid');
  check("objet de l'e-mail = accÃ¨s planner", emails[0] && /planner/i.test(emails[0].subject), emails[0] && emails[0].subject);
  // Assertions positives et independantes : le disclaimer honnete DOIT etre present tel que le
  // Worker le genere (worker/index.js:1481), et AUCUNE promesse de controle du jeu ne doit apparaitre.
  // Les mots "capture" et "clics" appartiennent a la divulgation : ils ne sont jamais interdits.
  const corpsEmail = emails[0] ? String(emails[0].text) : '';
  const DISCLAIMER_FR = "L'outil ne capture pas le jeu et n'envoie pas de clics.";
  check('disclaimer honnete exact present (fr)', corpsEmail.includes(DISCLAIMER_FR), corpsEmail.slice(0, 120));
  check('aucune promesse de jeu automatise', !/(clique\s+(sur|pour)\s+vous|joue\s+(a|pour)\s+votre|automatise votre|bot\s+joue|farm\s+pour vous|controle du jeu|joueur automatique)/i.test(corpsEmail), corpsEmail.slice(0, 160));
  check('aucune offre de telechargement legacy', !/telecharger|\.zip|token/i.test(corpsEmail), corpsEmail.slice(0, 160));
  check("l'e-mail contient la clÃ© de licence", emails[0] && String(emails[0].text).includes(licenses[0].key));
  const telemetry = env.TELEMETRY_DB.rows('events').map((r) => r.event);
  for (const expected of ['payment_confirmed', 'payment_success', 'license_created', 'entitlement_granted', 'delivery_sent']) {
    check(`tÃ©lÃ©mesure ${expected}`, telemetry.includes(expected), telemetry.join(','));
  }
}

// ===========================================================================
console.log('\n[2] Signature invalide â€” aucun effet en base');
{
  const { env, emails } = createEnv();
  const payload = JSON.stringify(completedEvent(buildSession()));
  const bad = signPayload(payload, { secret: 'whsec_mauvais_secret' });
  const res = await worker.fetch(webhookRequest(completedEvent(buildSession()), { header: bad }), env, {});
  check('rÃ©ponse HTTP 400', res.status === 400, `status=${res.status}`);
  check('aucune commande', env.DB.rows('orders').length === 0);
  check('aucune licence', env.DB.rows('licenses').length === 0);
  check('aucune livraison', env.DB.rows('deliveries').length === 0);
  check('aucun e-mail Ã©mis', emails.length === 0);
  check('aucune Ã©criture en base de production', env.DB.calls.length === 0, `calls=${env.DB.calls.length}`);
}

// ===========================================================================
console.log('\n[3] En-tÃªte Stripe-Signature absent â€” rejet');
{
  const { env, emails } = createEnv();
  const req = new Request('https://api.bot-wow.com/api/stripe-webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(completedEvent(buildSession())),
  });
  const res = await worker.fetch(req, env, {});
  check('rÃ©ponse HTTP 400', res.status === 400, `status=${res.status}`);
  check('aucune licence', env.DB.rows('licenses').length === 0);
}

// ===========================================================================
console.log('\n[4] Secret webhook non configurÃ© â€” Ã©chec fermÃ© (500)');
{
  const { env } = createEnv({ withWebhookSecret: false });
  const res = await worker.fetch(webhookRequest(completedEvent(buildSession())), env, {});
  check('rÃ©ponse HTTP 500', res.status === 500, `status=${res.status}`);
  check('aucune licence', env.DB.rows('licenses').length === 0);
}

// ===========================================================================
console.log('\n[5] Doublon de webhook (idempotence)');
{
  const { env, emails } = createEnv();
  const signed = completedEvent(buildSession());
  const first = await worker.fetch(webhookRequest(signed), env, {});
  const second = await worker.fetch(webhookRequest(signed), env, {});
  check('premier envoi 200', first.status === 200, `status=${first.status}`);
  check('second envoi 200', second.status === 200, `status=${second.status}`);
  check('toujours exactement 1 commande', env.DB.rows('orders').length === 1, `orders=${env.DB.rows('orders').length}`);
  check('toujours exactement 1 licence', env.DB.rows('licenses').length === 1, `licenses=${env.DB.rows('licenses').length}`);
  check('toujours exactement 1 e-mail (pas de doublon client)', emails.length === 1, `emails=${emails.length}`);
  check("l'Ã©vÃ©nement est journalisÃ© une seule fois", env.DB.rows('webhook_events').length === 1, `events=${env.DB.rows('webhook_events').length}`);
}

// ===========================================================================
console.log('\n[6] Session expirÃ©e avant paiement â€” aucune licence');
{
  const { env, emails } = createEnv();
  const res = await worker.fetch(webhookRequest(event('checkout.session.expired', buildSession({ payment_status: 'unpaid' }), 'evt_expired_1')), env, {});
  check('rÃ©ponse HTTP 200', res.status === 200, `status=${res.status}`);
  check('aucune commande', env.DB.rows('orders').length === 0);
  check('aucune licence', env.DB.rows('licenses').length === 0);
  check('aucun e-mail', emails.length === 0);
  check('tÃ©lÃ©mesure checkout_expired', env.TELEMETRY_DB.rows('events').map((r) => r.event).includes('checkout_expired'));
}

// ===========================================================================
console.log('\n[7] Hors ordre : expiration puis paiement rÃ©el');
{
  const { env, emails } = createEnv();
  await worker.fetch(webhookRequest(event('checkout.session.expired', buildSession({ payment_status: 'unpaid' }), 'evt_expired_2')), env, {});
  const paid = await worker.fetch(webhookRequest(completedEvent(buildSession())), env, {});
  check('paiement 200', paid.status === 200, `status=${paid.status}`);
  check('exactement 1 licence malgrÃ© la expiration prÃ©alable', env.DB.rows('licenses').length === 1, `licenses=${env.DB.rows('licenses').length}`);
  check('exactement 1 e-mail', emails.length === 1);
}

// ===========================================================================
console.log('\n[8] Paiement non confirmÃ© (payment_status=unpaid) â€” aucune licence');
{
  const { env, emails } = createEnv();
  const res = await worker.fetch(webhookRequest(completedEvent(buildSession({ payment_status: 'unpaid' }))), env, {});
  check('rÃ©ponse HTTP 200 (acceptÃ©, non traitÃ©)', res.status === 200, `status=${res.status}`);
  check('aucune commande', env.DB.rows('orders').length === 0);
  check('aucune licence', env.DB.rows('licenses').length === 0);
  check('aucun e-mail', emails.length === 0);
}

// ===========================================================================
console.log('\n[9] Montant modifiÃ© (2900 au lieu de 900) â€” rejet');
{
  const { env, emails } = createEnv();
  const res = await worker.fetch(webhookRequest(completedEvent(buildSession({ amount_total: 2900 }))), env, {});
  check('rÃ©ponse HTTP 400', res.status === 400, `status=${res.status}`);
  check('corps "Amount mismatch"', (await readBody(res)) === 'Amount mismatch');
  check('aucune commande', env.DB.rows('orders').length === 0);
  check('aucune licence', env.DB.rows('licenses').length === 0);
  check('aucun e-mail', emails.length === 0);
}

// ===========================================================================
console.log('\n[10] Devise modifiÃ©e (usd) â€” rejet');
{
  const { env, emails } = createEnv();
  const res = await worker.fetch(webhookRequest(completedEvent(buildSession({ currency: 'usd' }))), env, {});
  check('rÃ©ponse HTTP 400', res.status === 400, `status=${res.status}`);
  check('aucune licence', env.DB.rows('licenses').length === 0);
  check('aucun e-mail', emails.length === 0);
}

// ===========================================================================
console.log('\n[11] Session d\'un autre produit â€” ignorÃ©e');
{
  const { env, emails } = createEnv();
  const foreign = buildSession({
    id: 'cs_test_foreign_1',
    metadata: { price_key: '', product: 'produit-concurrent', email: 'buyer@example.invalid', lang: 'fr' },
    payment_link: 'plink_autre_produit',
  });
  const res = await worker.fetch(webhookRequest(completedEvent(foreign)), env, {});
  check('rÃ©ponse HTTP 200', res.status === 200, `status=${res.status}`);
  check('aucune commande', env.DB.rows('orders').length === 0);
  check('aucune licence', env.DB.rows('licenses').length === 0);
  check('aucun e-mail', emails.length === 0);
}

// ===========================================================================
console.log('\n[12] Session incomplÃ¨te â€” relecture Stripe puis livraison');
{
  const full = buildSession({ id: 'cs_test_a1Planner009' });
  const { env, emails, fetchLog } = createEnv({ stripeSession: full });
  const res = await worker.fetch(webhookRequest(completedEvent({ id: 'cs_test_a1Planner009' })), env, {});
  check('rÃ©ponse HTTP 200', res.status === 200, `status=${res.status}`);
  check('session relue via l\'API Stripe', fetchLog.some((u) => u.includes('cs_test_a1Planner009')), fetchLog.join(','));
  check('relecture avec expand line_items', fetchLog.some((u) => u.includes('expand[]=line_items')));
  check('exactement 1 commande aprÃ¨s relecture', env.DB.rows('orders').length === 1, `orders=${env.DB.rows('orders').length}`);
  check('exactement 1 licence', env.DB.rows('licenses').length === 1);
  check('exactement 1 e-mail', emails.length === 1);
}

// ===========================================================================
console.log('\n[13] Remboursement (charge.refunded) â€” licence rÃ©voquÃ©e');
{
  const { env, emails } = createEnv();
  const session = buildSession();
  await worker.fetch(webhookRequest(completedEvent(session)), env, {});
  const refund = await worker.fetch(webhookRequest(event('charge.refunded', { id: 'ch_test_1', payment_intent: 'pi_3MqPlanner001' }, 'evt_refund_1')), env, {});
  check('rÃ©ponse HTTP 200', refund.status === 200, `status=${refund.status}`);
  check('licence rÃ©voquÃ©e', env.DB.rows('licenses')[0] && env.DB.rows('licenses')[0].status === 'revoked', env.DB.rows('licenses')[0] && env.DB.rows('licenses')[0].status);
  check('commande marquÃ©e remboursÃ©e', env.DB.rows('orders')[0] && env.DB.rows('orders')[0].status === 'refunded', env.DB.rows('orders')[0] && env.DB.rows('orders')[0].status);
  const replay = await worker.fetch(webhookRequest(event('charge.refunded', { id: 'ch_test_1', payment_intent: 'pi_3MqPlanner001' }, 'evt_refund_1')), env, {});
  check('rejeu du remboursement 200', replay.status === 200);
  check('rejeu sans effet (toujours rÃ©voquÃ©e une fois)', env.DB.rows('licenses').filter((l) => l.status === 'revoked').length === 1);
  check('aucun e-mail supplÃ©mentaire', emails.length === 1);
}

// ===========================================================================
console.log('\n[14] Litige (charge.dispute.created) â€” licence rÃ©voquÃ©e');
{
  const { env } = createEnv();
  await worker.fetch(webhookRequest(completedEvent(buildSession({ id: 'cs_test_planner_dispute' }))), env, {});
  const dispute = await worker.fetch(webhookRequest(event('charge.dispute.created', { id: 'dp_test_1', payment_intent: 'pi_3MqPlanner001' }, 'evt_dispute_1')), env, {});
  check('rÃ©ponse HTTP 200', dispute.status === 200, `status=${dispute.status}`);
  check('licence rÃ©voquÃ©e', env.DB.rows('licenses')[0] && env.DB.rows('licenses')[0].status === 'revoked', env.DB.rows('licenses')[0] && env.DB.rows('licenses')[0].status);
  check('commande marquÃ©e remboursÃ©e', env.DB.rows('orders')[0] && env.DB.rows('orders')[0].status === 'refunded');
}

// ===========================================================================
console.log('\n[15] Remboursement sans commande correspondante â€” sans effet');
{
  const { env } = createEnv();
  const res = await worker.fetch(webhookRequest(event('charge.refunded', { id: 'ch_orphan', payment_intent: 'pi_inconnu' }, 'evt_refund_orphan')), env, {});
  check('rÃ©ponse HTTP 200', res.status === 200, `status=${res.status}`);
  check('aucune commande crÃ©Ã©e', env.DB.rows('orders').length === 0);
}

// ===========================================================================
console.log('\n[16] Type d\'Ã©vÃ©nement inconnu â€” acceptÃ© sans Livraison');
{
  const { env, emails } = createEnv();
  const res = await worker.fetch(webhookRequest(event('customer.created', { id: 'cus_1' }, 'evt_customer_1')), env, {});
  check('rÃ©ponse HTTP 200', res.status === 200, `status=${res.status}`);
  check('aucune licence', env.DB.rows('licenses').length === 0);
  check('aucun e-mail', emails.length === 0);
}

// ===========================================================================
console.log('\n[17] Paiement studio (29,00 EUR) â€” tier studio');
{
  const { env, emails } = createEnv();
  const session = buildSession({
    id: 'cs_test_studio_1',
    amount_total: 2900,
    metadata: { price_key: 'studio', product: 'bot-wow-studio', email: 'buyer@example.invalid', lang: 'en', journey_id: 'journey_studio_1' },
    payment_intent: 'pi_3MqStudio001',
  });
  const res = await worker.fetch(webhookRequest(completedEvent(session)), env, {});
  check('rÃ©ponse HTTP 200', res.status === 200, `status=${res.status}`);
  check('exactement 1 licence', env.DB.rows('licenses').length === 1);
  check('licence de niveau studio', env.DB.rows('licenses')[0] && env.DB.rows('licenses')[0].status === 'studio', env.DB.rows('licenses')[0] && env.DB.rows('licenses')[0].status);
  check('commande montant 2900', env.DB.rows('orders')[0] && env.DB.rows('orders')[0].amount === 2900);
  check('exactement 1 e-mail', emails.length === 1);
  check('objet en anglais (lang=en)', emails[0] && /your/i.test(emails[0].subject), emails[0] && emails[0].subject);
}

// ===========================================================================
console.log('\n[18] Chemin paiement legacy (bot-wow-lifetime) â€” licence retenue');
{
  const { env, emails } = createEnv();
  const session = buildSession({
    id: 'cs_test_legacy_1',
    amount_total: 2000,
    metadata: { price_key: '', product: 'bot-wow-lifetime', email: 'buyer@example.invalid', lang: 'fr' },
    payment_link: 'plink_1UaG0TRnrMmUAHDtXMyagAIa',
    payment_intent: 'pi_3MqLegacy001',
  });
  const res = await worker.fetch(webhookRequest(completedEvent(session)), env, {});
  check('rÃ©ponse HTTP 200', res.status === 200, `status=${res.status}`);
  check('exactement 1 commande', env.DB.rows('orders').length === 1, `orders=${env.DB.rows('orders').length}`);
  check('exactement 1 licence', env.DB.rows('licenses').length === 1);
  check('licence en statut withheld (RELEASE_STATUS != confirmed)', env.DB.rows('licenses')[0] && env.DB.rows('licenses')[0].status === 'withheld', env.DB.rows('licenses')[0] && env.DB.rows('licenses')[0].status);
  check('aucun jeton de tÃ©lÃ©chargement crÃ©Ã©', env.DB.rows('downloads').length === 0);
  check('e-mail sans lien de tÃ©lÃ©chargement', emails.length === 1 && !/api\/download/.test(emails[0].text), emails[0] && emails[0].text.slice(0, 80));
}

// ===========================================================================
console.log('');
console.log(failures === 0
  ? 'STRIPE FULFILLMENT (WORKER RÃ‰EL) : OK â€” tous les scÃ©narios passent'
  : `STRIPE FULFILLMENT (WORKER RÃ‰EL) : ${failures} Ã©chec(s)`);
process.exit(failures === 0 ? 0 : 1);