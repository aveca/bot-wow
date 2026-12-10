#!/usr/bin/env node
/**
 * scripts/ops/sales-reconciliation.mjs - reconciliation operationnelle des ventes.
 *
 * Lecture seule. Aucune ecriture D1, aucun paiement, aucun secret.
 *
 *   node scripts/ops/sales-reconciliation.mjs            # interroge D1 en production
 *   node scripts/ops/sales-reconciliation.mjs --json     # sortie machine
 *   node scripts/ops/sales-reconciliation.mjs --fixture fichier.json  # hors ligne (tests)
 *
 * Anomalies recherchees (mission 2026-12-10) :
 *   - commande Stripe payee sans licence ;
 *   - licence sans livraison e-mail envoyee ;
 *   - livraison en echec ou en attente ;
 *   - paiement confirme sans creation de licence dans le funnel ;
 *   - licence creee sans envoi de livraison.
 * Toute anomalie fait sortir le script en code 1 (utilisable en tache planifiee).
 */
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function analyze(data, { now = Date.now(), recentDays = 30 } = {}) {
  const orders = data.orders || [];
  const licenses = data.licenses || [];
  const deliveries = data.deliveries || [];
  const funnel = data.funnel || [];
  const licenseIds = new Set(licenses.map((l) => String(l.order_id)));
  const sentBodies = deliveries.filter((d) => d.status === 'sent').map((d) => String(d.body || ''));
  const count = (event) => funnel.filter((e) => e.event === event).reduce((n, e) => n + Number(e.n || 0), 0);
  const cutoff = now - recentDays * 86400000;
  const isRecent = (l) => !l.created_at || Number(l.created_at) > cutoff;

  const paidWithoutLicense = orders.filter((o) => o.status === 'paid' && !licenseIds.has(String(o.id)));
  const licenseWithoutDelivery = licenses.filter(
    (l) => isRecent(l) && !sentBodies.some((b) => b.includes('companion:' + l.key) || b.includes('automation-withheld:' + l.key))
  );
  const failedDeliveries = deliveries.filter((d) => d.status !== 'sent');
  const paymentConfirmed = count('payment_confirmed');
  const licenseCreated = count('license_created');
  const deliverySent = count('delivery_sent');
  const funnelGaps = [];
  if (paymentConfirmed > licenseCreated) funnelGaps.push(`payment_confirmed=${paymentConfirmed} > license_created=${licenseCreated}`);
  if (licenseCreated > deliverySent) funnelGaps.push(`license_created=${licenseCreated} > delivery_sent=${deliverySent}`);

  const anomalies = [
    ...paidWithoutLicense.map((o) => ({ type: 'paid_without_license', ref: String(o.provider_id || o.id) })),
    ...licenseWithoutDelivery.map((l) => ({ type: 'license_without_delivery', ref: mask(l.key) })),
    ...failedDeliveries.map((d) => ({ type: 'delivery_not_sent', ref: String(d.status) + ' ' + mask(d.email) })),
    ...funnelGaps.map((g) => ({ type: 'funnel_gap', ref: g })),
  ];
  return {
    ok: anomalies.length === 0,
    counts: {
      stripeOrders: orders.filter((o) => o.provider === 'stripe').length,
      licenses: licenses.length,
      deliveries: deliveries.length,
      paymentConfirmed,
      licenseCreated,
      deliverySent,
      licenseActivated: count('license_activated'),
    },
    anomalies,
  };
}

export function mask(v) {
  const s = String(v || '');
  if (s.includes('@')) { const [a, d] = s.split('@'); return (a.slice(0, 2) || '') + '***@' + (d || ''); }
  return s.length > 10 ? s.slice(0, 6) + '...' + s.slice(-4) : '***';
}

/**
 * Vue operationnelle minimale : ventes confirmees, CA encaisse, Planner vs
 * Studio, livraisons, activations et conversions par etape. Une session
 * Stripe n'est JAMAIS comptee comme un paiement : seule une commande `paid`
 * creee par le webhook entre dans le CA.
 */
export function dashboard(data, { now = Date.now(), recentDays = 30 } = {}) {
  const orders = data.orders || [];
  const licenses = data.licenses || [];
  const deliveries = data.deliveries || [];
  const funnel = data.funnel || [];
  const activations = data.activations || [];
  const count = (ev) => funnel.filter((e) => e.event === ev).reduce((n, e) => n + Number(e.n || 0), 0);

  const paid = orders.filter((o) => o.status === 'paid');
  const revenueEur = paid.reduce((n, o) => n + Number(o.amount || 0), 0) / 100;
  const planOf = (o) => {
    try { const m = JSON.parse(o.metadata || '{}'); return m.price_key || m.product || 'unknown'; } catch (e) { return 'unknown'; }
  };
  const planner = paid.filter((o) => planOf(o) === 'planner').length;
  const studio = paid.filter((o) => planOf(o) === 'studio').length;
  const sent = deliveries.filter((d) => d.status === 'sent').length;
  const pending = deliveries.filter((d) => d.status === 'pending').length;
  const failed = deliveries.filter((d) => d.status !== 'sent' && d.status !== 'pending').length;

  const cutoff = now - recentDays * 86400000;
  const recent = licenses.filter((l) => !l.created_at || Number(l.created_at) > cutoff);
  const recentDelivered = recent.filter((l) => deliveries.some((d) => d.status === 'sent' && String(d.body || '').includes('companion:' + l.key))).length;
  const recentDeliveryRate = recent.length ? Math.round((1000 * recentDelivered) / recent.length) / 10 : null;

  const act = (k) => activations.filter((a) => a.k === k).reduce((n, a) => n + Number(a.n || 0), 0);
  const steps = ['page_view', 'paywall_open', 'paywall_cta_click', 'plan_selected', 'checkout_requested',
    'payment_confirmed', 'license_created', 'delivery_sent', 'license_activated'];
  /* Taux calcule uniquement dans la chaine de paiement continue : les autres
     evenements appartiennent a des parcours differents (Compagnon, achat). */
  const chain = new Set(['checkout_requested', 'payment_confirmed', 'license_created', 'delivery_sent', 'license_activated']);
  const funnelRows = steps.map((step, i) => {
    const n = count(step);
    const prevEvent = i ? steps[i - 1] : null;
    const prev = prevEvent ? count(prevEvent) : null;
    const rate = prev && chain.has(step) && chain.has(prevEvent) ? Math.round((1000 * n) / prev) / 10 : null;
    return { event: step, n, rate };
  });

  return {
    revenueEur,
    sales: paid.length,
    planner,
    studio,
    licenses: licenses.length,
    legacyActive: licenses.filter((l) => l.status === 'active').length,
    delivered: sent,
    deliveryPending: pending,
    deliveryFailed: failed,
    recentDeliveryRate,
    activationAttributed: act('attributed'),
    activationUnattributed: act('unattributed'),
    funnel: funnelRows,
  };
}

const SQL = {
  orders: "SELECT id, provider, provider_id, status, amount, currency, metadata, created_at FROM orders WHERE provider = 'stripe'",
  licenses: "SELECT id, order_id, key, status, created_at FROM licenses",
  deliveries: "SELECT status, email, body, created_at FROM deliveries",
  // Les evenements de test (?telemetry_test=...) sont marques test=1 et
  // exclus des statistiques commerciales (convention QA du depot).
  funnel: "SELECT event, COUNT(*) AS n FROM events WHERE test = 0 AND ts > (strftime('%s','now')*1000 - 2592000000) GROUP BY event",
  activations: "SELECT CASE WHEN journey_id IS NULL THEN 'unattributed' ELSE 'attributed' END AS k, COUNT(*) AS n FROM events WHERE event = 'license_activated' GROUP BY k",
};

function d1(db, command) {
  const sql = String(command).replace(/"/g, '\\"');
  const raw = execSync(`npx wrangler d1 execute ${db} --remote --json --command "${sql}"`, {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  const start = raw.indexOf('[');
  const parsed = JSON.parse(raw.slice(start));
  return (parsed[0] && parsed[0].results) || [];
}

function fromProduction() {
  return {
    orders: d1('botwow-production', SQL.orders),
    licenses: d1('botwow-production', SQL.licenses),
    deliveries: d1('botwow-production', SQL.deliveries),
    funnel: d1('botwow-analytics', SQL.funnel),
    activations: d1('botwow-analytics', SQL.activations),
  };
}

function printDashboard(d) {
  console.log('=== TABLEAU DE BORD COMMERCIAL BOT-WOW (lecture seule, D1 reel) ===');
  console.log(`ventes confirmees (commandes payees) : ${d.sales}`);
  console.log(`chiffre d'affaires encaisse          : ${d.revenueEur.toFixed(2)} EUR`);
  console.log(`  Planner : ${d.planner}   Studio : ${d.studio}`);
  console.log(`licences en base : ${d.licenses} (dont heritees active : ${d.legacyActive})`);
  console.log(`livraisons envoyees : ${d.delivered}   en attente : ${d.deliveryPending}   en echec : ${d.deliveryFailed}`);
  console.log(`taux de livraison (licences 30 j) : ${d.recentDeliveryRate === null ? 'n/a (aucune licence recente)' : d.recentDeliveryRate + ' %'}`);
  console.log(`activations mesurees : ${d.activationAttributed} attribuees (client) / ${d.activationUnattributed} non attribuees (QA ou sans journey_id)`);
  console.log('funnel 30 j (evenements reels) :');
  for (const row of d.funnel) {
    console.log(`  ${row.event.padEnd(20)} ${String(row.n).padStart(6)}${row.rate === null ? '' : '   (' + row.rate + ' % de l etape precedente)'}`);
  }
  console.log('Rappel : une session Stripe ouverte n\'est PAS un paiement encaisse ; seul payment_confirmed (webhook) cree une vente.');
}

function printReport(result) {
  console.log('=== RECONCILIATION DES VENTES BOT-WOW (lecture seule) ===');
  const c = result.counts;
  console.log(`commandes Stripe : ${c.stripeOrders}`);
  console.log(`licences         : ${c.licenses}`);
  console.log(`livraisons       : ${c.deliveries}`);
  console.log(`funnel 30 j      : payment_confirmed=${c.paymentConfirmed} license_created=${c.licenseCreated} delivery_sent=${c.deliverySent} license_activated=${c.licenseActivated}`);
  if (result.ok) {
    console.log('AUCUNE ANOMALIE');
  } else {
    console.log(`ANOMALIES (${result.anomalies.length}) :`);
    for (const a of result.anomalies) console.log(`  - ${a.type} : ${a.ref}`);
    console.log('Aucune vente n\'est rejouee automatiquement : corriger via /api/resend (client) ou la re-livraison admin, jamais en refacturant.');
  }
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const dashboardMode = args.includes('--dashboard');
  const fixtureIdx = args.indexOf('--fixture');
  const data = fixtureIdx !== -1 ? JSON.parse(readFileSync(args[fixtureIdx + 1], 'utf8')) : fromProduction();
  const result = analyze(data);
  if (dashboardMode) {
    const d = dashboard(data);
    if (json) console.log(JSON.stringify({ dashboard: d, reconciliation: result }, null, 2));
    else { printDashboard(d); console.log(''); printReport(result); }
  } else if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    printReport(result);
  }
  process.exit(result.ok ? 0 : 1);
}
