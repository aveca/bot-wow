#!/usr/bin/env node
/**
 * tests/sales-reconciliation.test.mjs - logique de reconciliation des ventes.
 *
 * Aucun acces reseau : analyze() est alimente par des fixtures qui reproduisent
 * les etats D1 (commande payee, licence, livraison, funnel). Verifie aussi que
 * les references sont masquees (jamais de cle ni d'e-mail complets).
 */
import { analyze, dashboard, mask, FUNNEL_SQL, SESSIONS_SQL } from '../scripts/ops/sales-reconciliation.mjs';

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

/* Tableau de bord : funnel instrumente (demo, offre, CTA, paywall, retour). */
const instrumented = {
  ...healthy,
  funnel: [
    { event: 'page_view', n: 40, sessions: 30, no_session: 5 },
    { event: 'offer_view', step: 'buy', n: 12, sessions: 10 },
    { event: 'offer_view', step: 'pricing', n: 3, sessions: 2 },
    { event: 'cta_click', n: 9 },
    { event: 'demo_open', n: 6, sessions: 5 },
    { event: 'demo_cta_view', n: 6 },
    { event: 'demo_cta_click', n: 2 },
    { event: 'paywall_open', n: 4 },
    { event: 'paywall_cta_click', n: 3 },
    { event: 'plan_selected', n: 3 },
    { event: 'checkout_requested', n: 4, sessions: 4 },
    { event: 'payment_return', n: 2 },
    { event: 'payment_confirmed', n: 2 },
    { event: 'license_created', n: 2 },
    { event: 'delivery_sent', n: 2 },
    { event: 'license_activated', n: 1 },
    { event: 'payment_confirmed', n: 99, test: 1 },
  ],
};
{
  const d = dashboard(instrumented);
  for (const ev of ['demo_open', 'demo_cta_view', 'demo_cta_click', 'cta_click', 'offer_view', 'paywall_open', 'paywall_cta_click', 'payment_return']) {
    check(`dashboard : ${ev} present dans le funnel`, d.funnel.some((f) => f.event === ev));
  }
  check('dashboard : offer_view cumule ses etapes', d.funnel.find((f) => f.event === 'offer_view').n === 15);
  check('dashboard : payment_confirmed test=1 exclu', d.funnel.find((f) => f.event === 'payment_confirmed').n === 2,
    String(d.funnel.find((f) => f.event === 'payment_confirmed').n));
  check('dashboard : denominateurs = sessions distinctes',
    d.denominators.pageView === 30 && d.denominators.demo === 5 && d.denominators.buy === 10 && d.denominators.checkoutRequested === 4,
    JSON.stringify(d.denominators));
  check('dashboard : evenements sans journey_id comptes a part', d.missingJourney === 5, String(d.missingJourney));
  check('dashboard : ratios calcules quand le denominateur > 0',
    d.ratios.demoOpenFromPageView === 20 && d.ratios.demoCtaClickFromDemo === 40
      && d.ratios.checkoutRequestedFromBuy === 40 && d.ratios.paymentConfirmedFromCheckout === 50,
    JSON.stringify(d.ratios));
}

/* Tableau de bord : tentatives d'action verrouillee (paywall_blocked).
   Le denominateur est le nombre de sessions demo_open distinctes ; le ratio
   n'est affiche que si ce denominateur est > 0. Protocole : >= 5 % commercial,
   < 1 % non commercial, entre les deux indetermine. */
const paywall = {
  ...instrumented,
  funnel: [
    ...instrumented.funnel,
    { event: 'paywall_blocked', step: 'export', n: 1 },
    { event: 'paywall_blocked', step: 'export', n: 1 },
    { event: 'paywall_blocked', step: 'save_list', n: 1 },
    { event: 'paywall_blocked', step: 'journal', n: 3 },
    { event: 'paywall_blocked', step: 'load', n: 1 },
    { event: 'paywall_blocked', step: 'journal', n: 99, test: 1 },
  ],
};
{
  const d = dashboard(paywall);
  check('dashboard : paywall_blocked present dans le funnel', d.funnel.some((f) => f.event === 'paywall_blocked'));
  check('dashboard : paywall_blocked cumule, test=1 exclu',
    d.funnel.find((f) => f.event === 'paywall_blocked').n === 7,
    String(d.funnel.find((f) => f.event === 'paywall_blocked').n));
  check('dashboard : tentatives paywall totales hors test', d.paywall.attempts === 7, String(d.paywall.attempts));
  check('dashboard : ventilation par action (export, save_list, journal, load)',
    d.paywall.byAction.export === 2 && d.paywall.byAction.save_list === 1
      && d.paywall.byAction.journal === 3 && d.paywall.byAction.load === 1,
    JSON.stringify(d.paywall.byAction));
  check('dashboard : ventilation = total des tentatives',
    Object.values(d.paywall.byAction).reduce((n, v) => n + v, 0) === d.paywall.attempts,
    JSON.stringify(d.paywall));
  check('dashboard : ratio tentatives / sessions demo calcule',
    d.ratios.paywallAttemptsPerDemoSession === 140, String(d.ratios.paywallAttemptsPerDemoSession));
  check('dashboard : ratio >= 5 % classe commercial', d.paywall.band === 'commercial', String(d.paywall.band));
}
{
  const d = dashboard({ ...paywall, sessions: [{ k: 'demo_open', sessions: 1000 }] });
  check('dashboard : ratio < 1 % classe non commercial',
    d.ratios.paywallAttemptsPerDemoSession === 0.7 && d.paywall.band === 'non_commercial',
    JSON.stringify({ ratio: d.ratios.paywallAttemptsPerDemoSession, band: d.paywall.band }));
}
{
  const d = dashboard({ ...paywall, sessions: [{ k: 'demo_open', sessions: 200 }] });
  check('dashboard : entre 1 % et 5 % -> indetermine',
    d.ratios.paywallAttemptsPerDemoSession === 3.5 && d.paywall.band === 'indeterminate',
    JSON.stringify({ ratio: d.ratios.paywallAttemptsPerDemoSession, band: d.paywall.band }));
}
{
  const d = dashboard({
    ...healthy,
    funnel: [
      { event: 'demo_open', n: 3, sessions: 0 },
      { event: 'paywall_blocked', step: 'export', n: 4 },
    ],
  });
  check('dashboard : denominateur demo nul -> ratio n/a',
    d.ratios.paywallAttemptsPerDemoSession === null && d.paywall.band === null,
    JSON.stringify({ ratio: d.ratios.paywallAttemptsPerDemoSession, band: d.paywall.band }));
  check('dashboard : ventilation conservee meme sans denominateur', d.paywall.byAction.export === 4,
    JSON.stringify(d.paywall.byAction));
}
{
  const d = dashboard({
    ...healthy,
    funnel: [
      { event: 'paywall_blocked', n: 2 },
      { event: 'paywall_blocked', step: 'mystery', n: 1 },
    ],
  });
  check('dashboard : action absente ou inconnue conservee, jamais perdue',
    d.paywall.byAction.unknown === 2 && d.paywall.byAction.mystery === 1,
    JSON.stringify(d.paywall.byAction));
}
{
  const d = dashboard({
    ...instrumented,
    funnel: [
      ...instrumented.funnel,
      { event: 'cta_click', n: 500 },
      { event: 'demo_cta_click', n: 500 },
      { event: 'payment_return', n: 500 },
    ],
  });
  check('dashboard : clics et retours de paiement ne changent ni ventes ni CA',
    d.sales === 1 && d.revenueEur === 9, JSON.stringify({ sales: d.sales, revenue: d.revenueEur }));
}
{
  const d = dashboard({
    ...healthy,
    funnel: [
      { event: 'page_view', n: 0, sessions: 0 },
      { event: 'demo_open', n: 0, sessions: 0 },
      { event: 'offer_view', step: 'buy', n: 0, sessions: 0 },
      { event: 'checkout_requested', n: 0, sessions: 0 },
      { event: 'demo_cta_click', n: 0 },
      { event: 'payment_confirmed', n: 0 },
    ],
  });
  check('dashboard : denominateur 0 -> aucun ratio (jamais de division par zero)',
    Object.values(d.ratios).every((r) => r === null) && Object.values(d.denominators).every((v) => v === 0),
    JSON.stringify({ ratios: d.ratios, denominators: d.denominators }));
  check('dashboard : aucun taux affiche sans denominateur',
    d.funnel.every((f) => f.rate === null), JSON.stringify(d.funnel.filter((f) => f.rate !== null)));
}
{
  const d = dashboard({ ...healthy, funnel: [] });
  check('dashboard : funnel vide -> n/a partout, aucun NaN',
    Object.values(d.ratios).every((r) => r === null)
      && Object.values(d.denominators).every((v) => v === null)
      && !JSON.stringify(d).includes('NaN'));
}
{
  const d = dashboard({
    ...healthy,
    funnel: [{ event: 'page_view', n: 5, sessions: 3 }, { event: 'page_view', n: 2, sessions: 2 }],
  });
  check('dashboard : sessions jamais additionnees entre lignes ambiguës', d.denominators.pageView === null,
    String(d.denominators.pageView));
}
{
  const d = dashboard({
    ...instrumented,
    sessions: [
      { k: 'page_view', sessions: 20 },
      { k: 'demo_open', sessions: 4 },
      { k: 'offer_view:buy', sessions: 8 },
      { k: 'checkout_requested', sessions: 2 },
    ],
  });
  check('dashboard : sessions lues depuis la requete dediee',
    d.denominators.pageView === 20 && d.denominators.demo === 4 && d.denominators.buy === 8 && d.denominators.checkoutRequested === 2,
    JSON.stringify(d.denominators));
}
{
  check('requete D1 : evenements test=1 exclus', /test\s*=\s*0/.test(FUNNEL_SQL), FUNNEL_SQL);
  check('requete D1 : sessions = journey_id distincts', /COUNT\(DISTINCT journey_id\)\s+AS\s+sessions/i.test(FUNNEL_SQL), FUNNEL_SQL);
  check('requete D1 : evenements sans journey_id conserves', /AS\s+no_session/i.test(FUNNEL_SQL), FUNNEL_SQL);
  check('requete D1 : funnel ventile par (event, step), actions paywall separees', /GROUP BY event, step/i.test(FUNNEL_SQL), FUNNEL_SQL);
  check('requete D1 sessions : test=1 exclu et comptage exact', /test\s*=\s*0/.test(SESSIONS_SQL) && /COUNT\(DISTINCT journey_id\)/.test(SESSIONS_SQL), SESSIONS_SQL);
  check('requete D1 sessions : offer_view limite a buy', /offer_view' AND step = 'buy'/.test(SESSIONS_SQL), SESSIONS_SQL);
}

console.log('');
console.log(failures === 0 ? 'RECONCILIATION DES VENTES : OK' : 'RECONCILIATION DES VENTES : ' + failures + ' ECHEC(S)');
process.exit(failures === 0 ? 0 : 1);
