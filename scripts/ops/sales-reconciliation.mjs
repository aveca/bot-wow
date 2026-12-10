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

const SQL = {
  orders: "SELECT id, provider, provider_id, status FROM orders WHERE provider = 'stripe'",
  licenses: "SELECT id, order_id, key, status, created_at FROM licenses",
  deliveries: "SELECT status, email, body FROM deliveries",
  funnel: "SELECT event, COUNT(*) AS n FROM events WHERE ts > (strftime('%s','now')*1000 - 2592000000) GROUP BY event",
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
  };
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
  const fixtureIdx = args.indexOf('--fixture');
  const data = fixtureIdx !== -1 ? JSON.parse(readFileSync(args[fixtureIdx + 1], 'utf8')) : fromProduction();
  const result = analyze(data);
  if (json) console.log(JSON.stringify(result, null, 2));
  else printReport(result);
  process.exit(result.ok ? 0 : 1);
}
