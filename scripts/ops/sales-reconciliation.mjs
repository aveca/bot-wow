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
 *
 * DICTIONNAIRE KPI (tableau de bord) - definitions exactes, sans raccourci :
 *   session            = journey_id distinct, agrege par D1. Ce n'est NI une
 *                        personne NI un visiteur unique : un parcours peut
 *                        couvrir plusieurs onglets et certains evenements
 *                        n'ont pas de journey_id (comptes a part).
 *   page_view          = une page a ete vue. Ne prouve ni interet ni achat.
 *   offer_view         = la section d'offre est devenue visible
 *                        (step = buy | pricing). Voir une offre n'est pas
 *                        un achat.
 *   cta_click          = clic sur un CTA generique. Un clic N'EST PAS une
 *                        vente.
 *   demo_open          = ouverture de la demonstration.
 *   demo_cta_view      = le CTA de la demo est devenu visible.
 *   demo_cta_click     = clic sur le CTA de la demo.
 *   paywall_open       = affichage du paywall.
 *   paywall_blocked    = tentative d'action verrouillee (step = export |
 *                        save_list | journal | load), une par action et par
 *                        session cote client. C'est une intention, pas une
 *                        vente.
 *   paywall_cta_click  = clic sur le CTA du paywall.
 *   plan_selected      = un plan a ete choisi. Ce n'est pas un paiement.
 *   checkout_requested = une session de paiement a ete demandee. Ce n'est
 *                        PAS un paiement : aucun argent n'est encaisse.
 *   payment_return     = retour depuis la page de paiement
 *                        (success | cancel | error). Ce N'EST PAS un
 *                        paiement : un retour peut suivre un echec.
 *   payment_confirmed  = paiement confirme par le webhook. SEULE preuve
 *                        d'une vente encaissee (avec une commande `paid`).
 *   license_created    = licence creee apres paiement.
 *   delivery_sent      = e-mail de livraison envoye.
 *   license_activated  = activation mesuree. Ce n'est pas un revenu.
 *   test=1             = evenement QA (?telemetry_test=...), exclu de
 *                        TOUTES les statistiques commerciales : la requete
 *                        D1 filtre `test = 0` et le dashboard re-filtre.
 *
 * RATIO PAYWALL (protocole decide 2026-12-14) :
 *   paywall_attempts_per_demo_session = occurrences paywall_blocked /
 *   sessions distinctes demo_open. Interpretation : >= 5 % = trafic
 *   commercial ; < 1 % = trafic non commercial ; entre les deux,
 *   indetermine. Affiche n/a si le denominateur n'est pas > 0.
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
 *
 * `funnel` contient des lignes agregees { event, step?, n, sessions? } :
 *   n        = nombre d'evenements (les lignes test=1 sont re-filtrees ici) ;
 *   sessions = journey_id distincts, fourni par D1. Absent d'une fixture ou
 *              d'un ancien schema : on affiche n/a, jamais 0 invente.
 */
export function dashboard(data, { now = Date.now(), recentDays = 30 } = {}) {
  const orders = data.orders || [];
  const licenses = data.licenses || [];
  const deliveries = data.deliveries || [];
  // Defense en profondeur : la requete D1 filtre deja test = 0.
  const funnel = (data.funnel || []).filter((e) => Number(e.test || 0) === 0);
  const activations = data.activations || [];
  const count = (ev) => funnel.filter((e) => e.event === ev).reduce((n, e) => n + Number(e.n || 0), 0);

  /* Sessions = journey_id distincts deja agreges par D1. On ne les additionne
     JAMAIS entre deux etapes (un meme parcours peut voir les deux) : une
     valeur absente ou ambigue vaut null, jamais 0 par defaut.
     Source exacte : data.sessions (une ligne par denominateur, requete
     dediee). A defaut (fixture ancienne) : les lignes du funnel. */
  const sessionRows = Array.isArray(data.sessions) ? data.sessions : null;
  const sessions = (ev, step) => {
    if (sessionRows) {
      const key = ev === 'offer_view' && step === 'buy' ? 'offer_view:buy' : ev;
      const row = sessionRows.find((s) => String(s.k || s.event || '') === key);
      if (!row) return null;
      const s = row.sessions;
      return s === undefined || s === null ? null : Number(s);
    }
    const rows = funnel.filter((e) => e.event === ev && (step === undefined ? e.step == null : e.step === step));
    if (rows.length !== 1) return null;
    const s = rows[0].sessions;
    return s === undefined || s === null ? null : Number(s);
  };
  /* Ratio en pourcentage uniquement si le denominateur est un nombre > 0 ;
     sinon null (affiche n/a, jamais "0 %" ni NaN). */
  const ratio = (num, den) => (den === null || !(den > 0) ? null : Math.round((1000 * num) / den) / 10);
  const missingJourney = funnel.reduce((n, e) => n + Number(e.no_session || 0), 0);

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
  const steps = [
    'page_view', 'offer_view', 'cta_click',
    'demo_open', 'demo_cta_view', 'demo_cta_click',
    'paywall_open', 'paywall_blocked', 'paywall_cta_click', 'plan_selected',
    'checkout_requested', 'payment_return',
    'payment_confirmed', 'license_created', 'delivery_sent', 'license_activated',
  ];
  /* Taux par etape uniquement dans la chaine de paiement continue : les
     autres evenements appartiennent a des parcours differents (demo, offre). */
  const chain = ['checkout_requested', 'payment_confirmed', 'license_created', 'delivery_sent', 'license_activated'];
  const funnelRows = steps.map((step) => {
    const n = count(step);
    const i = chain.indexOf(step);
    const rate = i > 0 ? ratio(n, count(chain[i - 1])) : null;
    return { event: step, n, rate };
  });

  /* Denominateurs honnetes : des sessions, pas des personnes ni des ventes. */
  const denominators = {
    pageView: sessions('page_view'),
    demo: sessions('demo_open'),
    buy: sessions('offer_view', 'buy'),
    checkoutRequested: sessions('checkout_requested'),
  };

  /* Tentatives d'action verrouillee : `paywall_blocked` porte l'action dans
     `step` (export | save_list | journal | load). Chaque ligne est agregee ;
     un step absent ou inconnu est conserve sous `unknown`, jamais perdu. */
  const paywallRows = funnel.filter((e) => e.event === 'paywall_blocked');
  const paywallAttempts = paywallRows.reduce((n, e) => n + Number(e.n || 0), 0);
  const paywallByAction = {};
  for (const e of paywallRows) {
    const action = e.step === undefined || e.step === null || e.step === '' ? 'unknown' : String(e.step);
    paywallByAction[action] = (paywallByAction[action] || 0) + Number(e.n || 0);
  }
  const paywallPerDemo = ratio(paywallAttempts, denominators.demo);
  /* Protocole : >= 5 % commercial, < 1 % non commercial, entre les deux
     indetermine. null (n/a) quand le denominateur n'est pas > 0. */
  const paywallBand = paywallPerDemo === null ? null
    : paywallPerDemo >= 5 ? 'commercial'
      : paywallPerDemo < 1 ? 'non_commercial'
        : 'indeterminate';

  const ratios = {
    demoOpenFromPageView: ratio(count('demo_open'), denominators.pageView),
    demoCtaClickFromDemo: ratio(count('demo_cta_click'), denominators.demo),
    checkoutRequestedFromBuy: ratio(count('checkout_requested'), denominators.buy),
    paymentConfirmedFromCheckout: ratio(count('payment_confirmed'), denominators.checkoutRequested),
    paywallAttemptsPerDemoSession: paywallPerDemo,
  };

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
    denominators,
    ratios,
    paywall: {
      attempts: paywallAttempts,
      byAction: paywallByAction,
      band: paywallBand,
    },
    missingJourney,
  };
}

/* Les evenements de test (?telemetry_test=...) sont marques test=1 et exclus
   des statistiques commerciales (convention QA du depot). `sessions` compte
   des journey_id distincts - pas des personnes - et `no_session` garde la
   trace des evenements sans journey_id pour ne pas les faire disparaitre. */
export const FUNNEL_SQL = "SELECT event, step, COUNT(*) AS n, COUNT(DISTINCT journey_id) AS sessions, "
  + "SUM(CASE WHEN journey_id IS NULL OR journey_id = '' THEN 1 ELSE 0 END) AS no_session "
  + "FROM events WHERE test = 0 AND ts > (strftime('%s','now')*1000 - 2592000000) GROUP BY event, step";

/* Un denominateur = un seul comptage exact de journey_id distincts, jamais la
   somme de plusieurs etapes (un parcours peut voir #buy et #pricing). */
export const SESSIONS_SQL = "SELECT CASE WHEN event = 'offer_view' THEN event || ':' || step ELSE event END AS k, "
  + "COUNT(DISTINCT journey_id) AS sessions "
  + "FROM events WHERE test = 0 AND ts > (strftime('%s','now')*1000 - 2592000000) "
  + "AND (event IN ('page_view','demo_open','checkout_requested') OR (event = 'offer_view' AND step = 'buy')) GROUP BY k";

const SQL = {
  orders: "SELECT id, provider, provider_id, status, amount, currency, metadata, created_at FROM orders WHERE provider = 'stripe'",
  licenses: "SELECT id, order_id, key, status, created_at FROM licenses",
  deliveries: "SELECT status, email, body, created_at FROM deliveries",
  funnel: FUNNEL_SQL,
  sessions: SESSIONS_SQL,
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
    sessions: d1('botwow-analytics', SQL.sessions),
    activations: d1('botwow-analytics', SQL.activations),
  };
}

function pct(v) {
  return v === null ? 'n/a' : v + ' %';
}

function num(v) {
  return v === null ? 'n/a' : String(v);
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
  console.log('funnel 30 j (evenements reels, test=1 exclus) :');
  for (const row of d.funnel) {
    console.log(`  ${row.event.padEnd(20)} ${String(row.n).padStart(6)}${row.rate === null ? '' : '   (' + row.rate + ' % de l etape precedente)'}`);
  }
  console.log('denominateurs de sessions (journey_id distincts, pas des personnes) :');
  console.log(`  page_view : ${num(d.denominators.pageView)}   demo_open : ${num(d.denominators.demo)}   offer_view (buy) : ${num(d.denominators.buy)}   checkout_requested : ${num(d.denominators.checkoutRequested)}`);
  if (d.missingJourney > 0) {
    console.log(`  ${d.missingJourney} evenement(s) sans journey_id, exclus des sessions`);
  }
  console.log('ratios (affiches seulement si le denominateur > 0) :');
  console.log(`  demo_open / sessions page_view          : ${pct(d.ratios.demoOpenFromPageView)}`);
  console.log(`  demo_cta_click / sessions demo          : ${pct(d.ratios.demoCtaClickFromDemo)}`);
  console.log(`  checkout_requested / sessions buy       : ${pct(d.ratios.checkoutRequestedFromBuy)}`);
  console.log(`  payment_confirmed / sessions checkout   : ${pct(d.ratios.paymentConfirmedFromCheckout)}`);
  const paywallBand = d.paywall.band === null ? ''
    : d.paywall.band === 'commercial' ? ' -> trafic commercial (>= 5 %)'
      : d.paywall.band === 'non_commercial' ? ' -> trafic non commercial (< 1 %)'
        : ' -> indetermine (entre 1 % et 5 %)';
  console.log(`  paywall_blocked / sessions demo         : ${pct(d.ratios.paywallAttemptsPerDemoSession)}${paywallBand}  (seuils : >= 5 % commercial / < 1 % non commercial)`);
  const paywallActions = Object.entries(d.paywall.byAction);
  if (paywallActions.length) {
    console.log(`    tentatives par action : ${paywallActions.map(([k, v]) => k + '=' + v).join('  ')}`);
  }
  console.log('Rappel : un clic ou un payment_return n\'est PAS une vente ; une session Stripe ouverte non plus ; seul payment_confirmed (webhook) cree une vente.');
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
