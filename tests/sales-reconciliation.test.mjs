#!/usr/bin/env node
/**
 * tests/sales-reconciliation.test.mjs - logique de reconciliation des ventes.
 *
 * Aucun acces reseau : analyze() est alimente par des fixtures qui reproduisent
 * les etats D1 (commande payee, licence, livraison, funnel). Verifie aussi que
 * les references sont masquees (jamais de cle ni d'e-mail complets).
 */
import { analyze, dashboard, mask } from '../scripts/ops/sales-reconciliation.mjs';

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log('  ok   ' + name);
  else { failures += 1; console.log('  FAIL ' + name + (detail ? ' ' + detail : '')); }
}

const healthy = {
  orders: [{ id: 'ord_1', provider: 'stripe', provider_id: 'cs_1', status: 'paid', amount: 900, currency: 'eur', metadata: '{"price_key":"planner"}' }],
  licenses: [{ id: 1, order_id: 'ord_1', key: 'BOTW-AAAA-BBBB-CCCC-DDDD', status: 'planner' }],
  deliveries: [{ status: 'sent', email: 'buyer@example.invalid', body: 'companion:BOTW-AAAA-BBBB-CCCC-DDDD hello' }],
  funnel: [{ event: 'payment_confirmed', n: 1 }, { event: 'license_created', n: 1 }, { event: 'delivery_sent', n: 1 }],
  activations: [{ k: 'attributed', n: 1 }, { k: 'unattributed', n: 1 }],
};

console.log('=== RECONCILIATION DES VENTES (fixtures) ===');
{
  const r = analyze(healthy);
  check('jeu sain : aucune anomalie', r.ok === true, JSON.stringify(r.anomalies));
  check('jeu sain : compteurs exacts', r.counts.stripeOrders === 1 && r.counts.licenses === 1 && r.counts.deliverySent === 1, JSON.stringify(r.counts));
}
{
  const r = analyze({ ...healthy, licenses: [] });
  check('commande payee sans licence detectee', !r.ok && r.anomalies.some((a) => a.type === 'paid_without_license'));
}
{
  const r = analyze({ ...healthy, deliveries: [] });
  check('licence sans livraison detectee', !r.ok && r.anomalies.some((a) => a.type === 'license_without_delivery'));
}
{
  const old = { ...healthy, deliveries: [], orders: [{ id: 'ord_old', provider: 'stripe', provider_id: 'cs_old', status: 'paid' }], licenses: [{ id: 9, order_id: 'ord_old', key: 'BOTW-OLD0-AAAA-BBBB-ZZZZ', status: 'active', created_at: Date.now() - 60 * 86400000 }] };
  const r = analyze(old);
  check('licence historique (> 30 j) sans livraison non signalee', r.ok === true, JSON.stringify(r.anomalies));
}
{
  const r = analyze({ ...healthy, deliveries: [{ status: 'pending', email: 'buyer@example.invalid', body: 'companion:BOTW-AAAA-BBBB-CCCC-DDDD' }] });
  check('livraison en echec detectee', !r.ok && r.anomalies.some((a) => a.type === 'delivery_not_sent'));
}
{
  const r = analyze({ ...healthy, funnel: [{ event: 'payment_confirmed', n: 2 }, { event: 'license_created', n: 1 }, { event: 'delivery_sent', n: 1 }] });
  check('trou de funnel paiement -> licence detecte', !r.ok && r.anomalies.some((a) => a.type === 'funnel_gap'));
}
{
  const r = analyze({ ...healthy, funnel: [{ event: 'payment_confirmed', n: 2 }, { event: 'license_created', n: 2 }, { event: 'delivery_sent', n: 1 }] });
  check('trou de funnel licence -> livraison detecte', !r.ok && r.anomalies.some((a) => a.type === 'funnel_gap'));
}
{
  const key = 'BOTW-AAAA-BBBB-CCCC-DDDD';
  const hidden = mask(key);
  check('cle masquee (pas de valeur complete)', hidden !== key && hidden.startsWith('BOTW-A') && hidden.endsWith('DDDD'), hidden);
  const mail = mask('buyer@example.invalid');
  check('e-mail masque', !mail.includes('buyer') && mail.includes('***@'), mail);
}

/* Tableau de bord : le CA ne compte QUE les commandes payees. */
{
  const d = dashboard(healthy);
  check('dashboard : 1 vente, 9 EUR encaisses', d.sales === 1 && d.revenueEur === 9, JSON.stringify(d));
  check('dashboard : Planner identifie', d.planner === 1 && d.studio === 0);
  check('dashboard : taux de livraison 100 %', d.recentDeliveryRate === 100, String(d.recentDeliveryRate));
  check('dashboard : activations attribuees separees des non attribuees',
    d.activationAttributed === 1 && d.activationUnattributed === 1);
  const paidStep = d.funnel.find((f) => f.event === 'license_created');
  check('dashboard : conversion par etape calculee', paidStep && paidStep.rate === 100, JSON.stringify(paidStep));
}
{
  const d = dashboard({
    ...healthy,
    orders: [
      ...healthy.orders,
      { id: 'ord_2', provider: 'stripe', provider_id: 'cs_2', status: 'pending_payment', amount: 2900, currency: 'eur', metadata: '{"price_key":"studio"}' },
    ],
  });
  check('dashboard : une session non payee n\'est pas du CA', d.sales === 1 && d.revenueEur === 9, JSON.stringify({ sales: d.sales, revenue: d.revenueEur }));
}

console.log('');
console.log(failures === 0 ? 'RECONCILIATION DES VENTES : OK' : 'RECONCILIATION DES VENTES : ' + failures + ' ECHEC(S)');
process.exit(failures === 0 ? 0 : 1);
