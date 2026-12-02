import assert from 'node:assert';
import {
  assertTestMode,
  buildCheckoutSessionBody,
  buildSignatureHeader,
  createCheckoutSession,
  createMemoryEventState,
  handleWebhookEvent,
  liveModeRequested,
  validateConfig,
  verifyWebhookSignature,
} from '../payments/stripe-adapter.mjs';

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

function fixtureConfig(overrides = {}) {
  return {
    mode: 'test',
    secretKeyEnv: 'STRIPE_SECRET_KEY',
    publishableKeyEnv: 'STRIPE_PUBLISHABLE_KEY',
    webhookSecretEnv: 'STRIPE_WEBHOOK_SECRET',
    successUrl: 'https://bot-wow.com/success',
    cancelUrl: 'https://bot-wow.com/cancel',
    amount: 2000,
    currency: 'eur',
    productKey: 'bot-wow-lifetime',
    productName: 'BOT-WOW Fishing Assistant',
    productDescription: 'Fishing Assistant 1.2.0 — WoW Classic assistant',
    metadata: { sessionId: 'sess_test_1', customerEmail: 'client@example.com' },
    ...overrides,
  };
}

console.log('=== 1. MODE TEST UNIQUEMENT ===');
check('MODE TEST unique : mode "test" accepté', liveModeRequested('test') === false);

const modes = ['live', '', null, undefined, 'development', 'sandbox', 'undefined_value'];
for (const m of modes) {
  check(`MODE LIVE refusé : ${String(m)}`, liveModeRequested(m) === true);
}

check('assertTestMode lance sur mode live',
  (() => { try { assertTestMode('live'); return false; } catch (e) { return e instanceof Error && e.code === 'stripe_live_mode_refused'; } })(),
  'mode live lève StripeLiveModeError');

check('assertTestMode passe en mode test',
  (() => { assertTestMode('test'); return true; })(),
  'mode test accepte');

console.log('');
console.log('=== 2. CREATE CHECKOUT SESSION (mode test) ===');

{
  const config = fixtureConfig();
  let threw = false;
  try { await createCheckoutSession(config); } catch (e) { threw = e instanceof Error && e.code === 'stripe_config_invalid'; }
  check('clé secrète manquante -> échec', threw,
    `clé secrète manquante → échec`);
}

{
  const config = fixtureConfig({ secretKeyEnv: undefined });
  let threw = false;
  try { await createCheckoutSession(config); } catch (e) { threw = e instanceof Error && e.code === 'stripe_config_invalid'; }
  check('mode test avec clé secrète manquante -> échec', threw,
    `mode test avec clé secrète manquante -> échec`);
}

{
  const config = fixtureConfig();
  let session = null;
  try {
    session = await createCheckoutSession(config, {
      fetchImpl: async (url, opts) => ({
        ok: true,
        status: 200,
        json: () => Promise.resolve({
          id: 'cs_test_aaaaa',
          url: 'https://checkout.stripe.com/pay/cs_test_aaaaa',
          mode: 'payment',
          amount_total: 2000,
          currency: 'eur',
          customer_email: 'client@example.com',
        }),
      }),
      secrets: { STRIPE_SECRET_KEY: 'sk_test_1234567890' },
    });
  } catch (e) {
    check('créer une session réussit', false, e.message);
  }
  if (session) {
    check('mode test : une session est créée', true);
    check('id de session est un id de test Stripe', /^cs_test_/.test(session.id),
      `(attendu cs_test_*, reçu ${session.id})`);
    check('mode de la session est payment', session.mode === 'payment',
      `(reçu ${session.mode})`);
    check('montant est 2000 centimes', session.amountTotal === 2000,
      `(reçu ${session.amountTotal})`);
    check('devise est eur', session.currency === 'eur', `(reçu ${session.currency})`);
  }
}

console.log('');
console.log('=== 3. BUILD CHECKOUT SESSION BODY ===');

{
  const config = fixtureConfig();
  const body = buildCheckoutSessionBody(config);
  const params = {};
  for (const [k, v] of body) params[k] = v;
  check('mode est payment', params.mode === 'payment',
    `(reçu ${params.mode})`);
  check('mode n est jamais subscription', params.mode !== 'subscription');
  check('quantité est 1', params['line_items[0][quantity]'] === '1',
    `(reçu ${params['line_items[0][quantity]']})`);
  check('devise est eur', params['line_items[0][price_data][currency]'] === 'eur');
  check('montant est 2000 centimes', params['line_items[0][price_data][unit_amount]'] === '2000');
  check('nom du produit', params['line_items[0][price_data][product_data][name]'] === 'BOT-WOW Fishing Assistant',
    `(reçu ${params['line_items[0][price_data][product_data][name]']})`);
  check('identifiant produit dans metadata', params['payment_intent_data[metadata][product]'] === 'bot-wow-lifetime',
    `(reçu ${params['payment_intent_data[metadata][product]']})`);
  check('source est bot-wow-stripe-test', params['payment_intent_data[metadata][source]'] === 'bot-wow-stripe-test',
    `(reçu ${params['payment_intent_data[metadata][source]']})`);
}

console.log('');
console.log('=== 4. HANDLE WEBHOOK EVENT ===');

const secret = 'whsec_test_secret';
const priceTable = { 'bot-wow-lifetime': { amount: 2000, currency: 'eur' } };
const productKey = 'bot-wow-lifetime';

{
  const payloadValid = JSON.stringify({
    id: 'evt_test_1',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_test_aaa',
        object: 'checkout.session',
        payment_status: 'paid',
        amount_total: 2000,
        currency: 'eur',
        metadata: { product: 'bot-wow-lifetime' },
        customer_details: { email: 'client@example.com' },
      },
    },
  });
  const headerValid = buildSignatureHeader(payloadValid, secret);
  const result = handleWebhookEvent(payloadValid, {
    secret, header: headerValid, payload: payloadValid,
    state: createMemoryEventState(),
    priceTable,
    productKey,
  });
  check('webhook payé est accepté', result.action === 'fulfill',
    `(retourne ${result.action})`);
  check('statut est 200', result.status === 200, `(reçu ${result.status})`);
  check('identifiant événement est correct', result.eventId === 'evt_test_1',
    `(reçu ${result.eventId})`);
}

{
  const payload = JSON.stringify({
    id: 'evt_bad',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_test_aaa', payment_status: 'paid' } },
  });
  const header = buildSignatureHeader(payload, 'wrong_secret');
  let threw = false;
  try { await handleWebhookEvent(payload, { secret, header, payload }); } catch (e) { threw = e instanceof Error && e.code === 'stripe_signature_invalid'; }
  check('signature invalide est rejetée', threw,
    `échec: ${threw}`);
}

{
  const payload = JSON.stringify({
    id: 'evt_dup_1',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_test_dup', payment_status: 'paid', amount_total: 2000, currency: 'eur', metadata: { product: 'bot-wow-lifetime' } } },
  });
  const header = buildSignatureHeader(payload, secret);
  const state = createMemoryEventState(['evt_dup_1']);
  const result = handleWebhookEvent(payload, { secret, header, payload, eventId: 'evt_dup_1', state });
  check('rejet d un événement déjà traité -> duplicate', result.action === 'duplicate',
    `(retourne ${result.action})`);
  check('statut est 200', result.status === 200);
  check('identifiant événement est correct', result.eventId === 'evt_dup_1',
    `(reçu ${result.eventId})`);
}

{
  const payload = JSON.stringify({
    id: 'evt_unknown',
    type: 'payment_intent.canceled',
    data: { object: {} },
  });
  const header = buildSignatureHeader(payload, secret);
  const state = createMemoryEventState();
  const result = handleWebhookEvent(payload, { secret, header, payload, eventId: 'evt_unknown', state });
  check('événement inconnu est ignoré', result.action === 'ignore',
    `(retourne ${result.action})`);
  check('statut est 200', result.status === 200);
}

{
  const payload = JSON.stringify({
    id: 'evt_wrong_amount',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_wrong', payment_status: 'paid', amount_total: 9999, currency: 'eur', metadata: { product: 'bot-wow-lifetime' } } },
  });
  const header = buildSignatureHeader(payload, secret);
  const state = createMemoryEventState();
  const result = handleWebhookEvent(payload, { secret, header, payload, eventId: 'evt_wrong_amount', state, priceTable: priceTable, productKey });
  check('montant incohérent est rejeté', result.action === 'reject',
    `(retourne ${result.action})`);
  check('statut est 400', result.status === 400, `(reçu ${result.status})`);
}

{
  const payload = JSON.stringify({
    id: 'evt_unpaid',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_unpaid', payment_status: 'unpaid', amount_total: 2000, currency: 'eur', metadata: { product: 'bot-wow-lifetime' } } },
  });
  const header = buildSignatureHeader(payload, secret);
  const state = createMemoryEventState();
  const result = handleWebhookEvent(payload, { secret, header, payload, eventId: 'evt_unpaid', state });
  check('statut non payé est différé', result.action === 'defer',
    `(retourne ${result.action})`);
  check('statut est 200', result.status === 200);
}

{
  const payload = JSON.stringify({
    id: 'evt_dup_2',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_dup_2', payment_status: 'paid', amount_total: 2000, currency: 'eur', metadata: { product: 'bot-wow-lifetime' } } },
  });
  const header = buildSignatureHeader(payload, secret);
  const state = createMemoryEventState(['evt_dup_2']);
  const result = handleWebhookEvent(payload, { secret, header, payload, eventId: 'evt_dup_2', state });
  check('rejet d un paiement déjà traité -> duplicate', result.action === 'duplicate',
    `(retourne ${result.action})`);
  check('statut est 200', result.status === 200);
}

{
  const payload = JSON.stringify({
    id: 'evt_wrong_amount2',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_wrong2', payment_status: 'paid', amount_total: 2000, currency: 'usd', metadata: { product: 'bot-wow-lifetime' } } },
  });
  const header = buildSignatureHeader(payload, secret);
  const state = createMemoryEventState();
  const result = handleWebhookEvent(payload, { secret, header, payload, eventId: 'evt_wrong_amount2', state, priceTable: { 'bot-wow-lifetime': { amount: 2000, currency: 'eur' } }, productKey: 'bot-wow-lifetime' });
  check('devise incohérente est rejetée', result.action === 'reject',
    `(retourne ${result.action})`);
  check('statut est 400', result.status === 400, `(reçu ${result.status})`);
}

console.log('');
console.log('=== 5. REMBOURSEMENT ET LITIGE ===');

{
  const payload = JSON.stringify({
    id: 'evt_refund_1',
    type: 'charge.refunded',
    data: { object: { id: 'ch_test_1', payment_intent: 'pi_test_1', amount_refunded: 2000, currency: 'eur' } },
  });
  const header = buildSignatureHeader(payload, secret);
  const state = createMemoryEventState();
  const result = handleWebhookEvent(payload, { secret, header, payload, state });
  check('remboursement : action refund', result.action === 'refund',
    `(retourne ${result.action})`);
  check('remboursement : statut 200', result.status === 200);
  check('remboursement : eventId correct', result.eventId === 'evt_refund_1');
}

{
  const payload = JSON.stringify({
    id: 'evt_dispute_1',
    type: 'charge.dispute.created',
    data: { object: { id: 'dp_test_1', payment_intent: 'pi_test_1', amount: 2000, currency: 'eur' } },
  });
  const header = buildSignatureHeader(payload, secret);
  const state = createMemoryEventState();
  const result = handleWebhookEvent(payload, { secret, header, payload, state });
  check('litige : action dispute', result.action === 'dispute',
    `(retourne ${result.action})`);
  check('litige : statut 200', result.status === 200);
}

console.log('');
console.log('=== 6. EVENEMENT HORS ORDRE ===');

{
  // Un payment_intent.payment_failed arrive AVANT le checkout.session.completed.
  // Le checkout.session.completed doit quand meme etre differe si payment_status != paid.
  const payloadFailed = JSON.stringify({
    id: 'evt_failed_first',
    type: 'payment_intent.payment_failed',
    data: { object: { id: 'pi_test_fail', status: 'requires_payment_method' } },
  });
  const headerFailed = buildSignatureHeader(payloadFailed, secret);
  const state = createMemoryEventState();
  const r1 = handleWebhookEvent(payloadFailed, { secret, header: headerFailed, payload: payloadFailed, state });
  check('échec premier : action payment_failed', r1.action === 'payment_failed',
    `(retourne ${r1.action})`);

  // Ensuite, le checkout.session.completed arrive avec payment_status paid.
  // Il doit quand meme etre traite (fulfill) car le paiement a finalement reussi.
  const payloadCompleted = JSON.stringify({
    id: 'evt_completed_later',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_later', payment_status: 'paid', amount_total: 2000, currency: 'eur', metadata: { product: 'bot-wow-lifetime' } } },
  });
  const headerCompleted = buildSignatureHeader(payloadCompleted, secret);
  const r2 = handleWebhookEvent(payloadCompleted, { secret, header: headerCompleted, payload: payloadCompleted, state, priceTable, productKey });
  check('succès après échec : action fulfill', r2.action === 'fulfill',
    `(retourne ${r2.action})`);
}

console.log('');
console.log('=== 7. LICENCE NON ACCORDEE AVANT PAIEMENT CONFIRME ===');

{
  // Un checkout.session.completed avec payment_status unpaid ne doit PAS accorder de licence.
  const payload = JSON.stringify({
    id: 'evt_unpaid_license',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_unpaid_lic', payment_status: 'unpaid', amount_total: 2000, currency: 'eur', metadata: { product: 'bot-wow-lifetime' } } },
  });
  const header = buildSignatureHeader(payload, secret);
  const state = createMemoryEventState();
  const result = handleWebhookEvent(payload, { secret, header, payload, state, priceTable, productKey });
  check('non payé : action defer', result.action === 'defer',
    `(retourne ${result.action})`);
  check('non payé : pas de fulfill', result.action !== 'fulfill');
}

{
  // Un montant manipulé côté client est rejeté.
  const payload = JSON.stringify({
    id: 'evt_manipulated',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_manip', payment_status: 'paid', amount_total: 1, currency: 'eur', metadata: { product: 'bot-wow-lifetime' } } },
  });
  const header = buildSignatureHeader(payload, secret);
  const state = createMemoryEventState();
  const result = handleWebhookEvent(payload, { secret, header, payload, state, priceTable, productKey });
  check('montant manipulé : rejeté', result.action === 'reject',
    `(retourne ${result.action})`);
  check('montant manipulé : statut 400', result.status === 400);
}

console.log('');
console.log('=== 8. PRICE ID STRIPE ===');

{
  const config = fixtureConfig({ priceId: 'price_1UbIoARnrMmUAHDtUOiNMeir' });
  const body = buildCheckoutSessionBody(config);
  const params = {};
  for (const [k, v] of body) params[k] = v;
  check('priceId est utilisé', params['line_items[0][price]'] === 'price_1UbIoARnrMmUAHDtUOiNMeir',
    `(reçu ${params['line_items[0][price]']})`);
  check('pas de price_data si priceId', params['line_items[0][price_data][currency]'] === undefined);
}

{
  const config = fixtureConfig({ priceId: 'invalid_price' });
  let threw = false;
  try { validateConfig(config, { 'bot-wow-lifetime': { amount: 2000, currency: 'eur', stripePriceId: 'price_1UbIoARnrMmUAHDtUOiNMeir' } }); } catch (e) { threw = e instanceof Error && e.code === 'stripe_config_invalid'; }
  check('priceId invalide est rejeté', threw);
}

{
  const config = fixtureConfig({ priceId: 'price_1UbIoARnrMmUAHDtUOiNMeir' });
  const result = validateConfig(config, { 'bot-wow-lifetime': { amount: 2000, currency: 'eur', stripePriceId: 'price_1UbIoARnrMmUAHDtUOiNMeir' } });
  check('priceId valide est accepté', result === true);
}

console.log('');
console.log(failures === 0 ? 'STRIPE ADAPTER : OK' : `STRIPE ADAPTER : ${failures} ÉCHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
