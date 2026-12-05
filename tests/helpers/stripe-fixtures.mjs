/**
 * stripe-fixtures.mjs — fixtures Stripe signées pour exécuter réellement
 * `handleStripeWebhook` du Worker, sans Stripe et sans paiement.
 *
 * La signature est calculée avec le même algorithme que la fonction de
 * vérification du Worker (`HMAC-SHA256(secret, `${t}.${payload}`)`), avec un
 * secret de test. Rien n'est contouré : le Worker vérifie vraiment la
 * signature, et les scénarios "signature invalide" et "secret modifié"
 * échouent donc réellement.
 */
import { createHmac } from 'node:crypto';

export const WEBHOOK_SECRET = 'whsec_botwow_test_mock_secret';
export const STRIPE_SECRET_KEY = 'sk_test_botwow_mock_key';

/** Builds a Checkout Session payload (Stripe shape). */
export function buildSession(overrides = {}) {
  const base = {
    id: 'cs_test_a1Planner001',
    object: 'checkout.session',
    mode: 'payment',
    livemode: false,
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
      journey_id: 'journey_test_1',
    },
    payment_intent: 'pi_3MqPlanner001',
  };
  return { ...base, ...overrides };
}

/** Wraps a session in a `checkout.session.completed` event. */
export function completedEvent(session) {
  return { id: 'evt_' + session.id + '_completed', type: 'checkout.session.completed', data: { object: session } };
}

/** Any event with an explicit type and object. */
export function event(type, object, id = 'evt_' + type) {
  return { id, type, data: { object } };
}

/** Signs a payload exactly like Stripe does and returns the header. */
export function signPayload(payload, { secret = WEBHOOK_SECRET, timestamp = Math.floor(Date.now() / 1000) } = {}) {
  const signature = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
  return `t=${timestamp},v1=${signature}`;
}

/** Builds a signed webhook Request ready for `worker.fetch`. */
export function webhookRequest(object, { secret = WEBHOOK_SECRET, header = null } = {}) {
  const payload = JSON.stringify(object);
  const signature = header === null ? signPayload(payload, { secret }) : header;
  return new Request('https://api.bot-wow.com/api/stripe-webhook', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Stripe-Signature': signature,
    },
    body: payload,
  });
}