#!/usr/bin/env node
/**
 * scripts/ops/first-sale-check.mjs - verification de la chaine de la PREMIERE vente.
 *
 * Lecture seule. Aucune ecriture D1, aucun paiement, aucun secret modifie.
 * A lancer quand la premiere vente Stripe arrive (alerte e-mail admin, cron de
 * surveillance ou dashboard Stripe), avant toute autre action.
 *
 *   node scripts/ops/first-sale-check.mjs               # derniere commande Stripe payee
 *   node scripts/ops/first-sale-check.mjs --ref <id>    # commande ciblee (ord_..., cs_..., pi_...)
 *   node scripts/ops/first-sale-check.mjs --json        # sortie machine
 *   node scripts/ops/first-sale-check.mjs --fixture f.json  # hors ligne (tests)
 *
 * Chaine verifiee pour une commande payee :
 *   1. commande      : la commande Stripe existe et son statut est `paid` ;
 *   2. licence       : au moins une licence est liee a cette commande
 *                      (licenses.order_id = orders.id) ;
 *   3. livraison     : une livraison `delivery` envoyee porte le marqueur de la
 *                      licence (`companion:<cle>` ou `automation-withheld:<cle>`) ;
 *   4. devise/montant: devise ISO 4217, montant positif, coherent avec les
 *                      metadonnees de la commande, et egal a la grille serveur
 *                      en EUR (ou devise etrangere acceptee sans conversion) ;
 *   5. activation    : information seulement - une activation enregistree est
 *                      normale apres usage client, son absence n'est PAS un KO.
 *
 * Sortie : tableau etape / attendu / observe / OK-KO puis resume.
 * Code de sortie : 0 = chaine complete (une information en attente reste 0),
 * 1 = au moins une etape KO, 2 = erreur d'usage ou de fixture.
 *
 * Aucune vente n'est rejouee par ce script : la recuperation se fait par un
 * rejeu du WEBHOOK Stripe ou par /api/resend, jamais en refacturant.
 * Procedure complete : reports/operations/2026-12-16-first-sale-runbook.md
 */
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/* Grille serveur des offres actives (worker/index.js, PRICES) : centimes, EUR.
   Dupliquee ici parce que le Worker n'expose aucun module importable ; toute
   evolution de la grille doit etre reportee ici (test de coherence dans
   tests/first-sale-check.test.mjs). */
export const PRICE_GRID = { planner: 900, studio: 2900, 'bot-wow-lifetime': 2000 };

/* Marqueurs ecrits dans deliveries.body par sendCompanionEmail2
   (worker/index.js) : `companion:` pour un palier, `automation-withheld:`
   pour une livraison retenue. */
export const DELIVERY_MARKERS = ['companion:', 'automation-withheld:'];

export function mask(v) {
  const s = String(v || '');
  if (s.includes('@')) { const [a, d] = s.split('@'); return (a.slice(0, 2) || '') + '***@' + (d || ''); }
  return s.length > 10 ? s.slice(0, 6) + '...' + s.slice(-4) : '***';
}

export function parseFixture(text) {
  try {
    const data = JSON.parse(String(text));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('objet JSON attendu');
    return data;
  } catch (e) {
    throw new Error('fixture JSON invalide : ' + (e && e.message ? e.message : String(e)));
  }
}

function metadataOf(order) {
  const m = order && order.metadata;
  if (!m) return {};
  if (typeof m === 'object') return m;
  try { return JSON.parse(m) || {}; } catch (e) { return {}; }
}

function deliveryFor(deliveries, license) {
  const key = String(license.key || '');
  const hits = deliveries.filter((d) => DELIVERY_MARKERS.some((marker) => String(d.body || '').includes(marker + key)));
  if (hits.some((d) => d.status === 'sent')) return { status: 'OK', observed: 'envoye (' + mask(key) + ')' };
  if (hits.length) return { status: 'KO', observed: hits.map((d) => 'status=' + (d.status || '?')).join(',') + ' (' + mask(key) + ')' };
  return { status: 'KO', observed: 'marqueur absent (' + mask(key) + ')' };
}

function moneyRow(order) {
  const m = metadataOf(order);
  const amount = Number(order.amount);
  const amountOk = Number.isFinite(amount) && amount > 0;
  const currency = String(order.currency || '').toUpperCase();
  const expected = 'EUR dans la grille (900/2900/2000) ou devise ISO 4217 etrangere';
  if (!/^[A-Z]{3}$/.test(currency) || !amountOk) {
    return { expected, observed: 'devise=' + (currency || '?') + ' montant=' + (amountOk ? amount : '?'), status: 'KO' };
  }
  if (m.amount !== undefined && Number(m.amount) !== amount) {
    return { expected, observed: 'orders.amount=' + amount + ' != metadata.amount=' + Number(m.amount), status: 'KO' };
  }
  if (m.currency !== undefined && String(m.currency).toUpperCase() !== currency) {
    return { expected, observed: 'orders.currency=' + currency + ' != metadata.currency=' + String(m.currency).toUpperCase(), status: 'KO' };
  }
  if (currency !== 'EUR') {
    /* Même regle que le webhook : une devise etrangere ISO 4217 est acceptee
       sans taux de change ; le montant reel reste dans orders. */
    return { expected, observed: currency + ' ' + amount + ' - devise etrangere acceptee, montant non comparable sans taux de change', status: 'OK' };
  }
  const key = m.price_key ? String(m.price_key) : null;
  const grid = key && PRICE_GRID[key] !== undefined ? PRICE_GRID[key] : null;
  if (grid !== null) {
    return amount === grid
      ? { expected, observed: 'EUR ' + amount + ' = grille ' + key, status: 'OK' }
      : { expected, observed: 'EUR ' + amount + ' != grille ' + key + ' (' + grid + ')', status: 'KO' };
  }
  return Object.values(PRICE_GRID).includes(amount)
    ? { expected, observed: 'EUR ' + amount + ' - montant present dans la grille, offre non identifiee', status: 'OK' }
    : { expected, observed: 'EUR ' + amount + ' hors grille', status: 'KO' };
}

function finish(reference, steps) {
  const failures = steps.filter((s) => s.status === 'KO').length;
  const warnings = steps.filter((s) => s.status === 'ATTENTE').length;
  return { ok: failures === 0, reference, steps, failures, warnings };
}

/**
 * Verifie la chaine d'UNE commande a partir des lignes D1 (ou d'une fixture).
 * `data` : { order, licenses[], deliveries[], activations[] } (+ `orders[]`
 * accepte en entree de fixture : la premiere ligne est utilisee).
 */
export function checkSale(data) {
  const d = data || {};
  const order = d.order || (Array.isArray(d.orders) ? d.orders[0] : null);
  const licenses = Array.isArray(d.licenses) ? d.licenses : [];
  const deliveries = Array.isArray(d.deliveries) ? d.deliveries : [];
  const activations = Array.isArray(d.activations) ? d.activations : [];
  const steps = [];
  const row = (step, expected, observed, status) => steps.push({ step, expected, observed, status });

  if (!order) {
    row('commande', 'une commande Stripe payee', 'aucune commande Stripe en base', 'KO');
    row('licence', '1 licence liee a la commande', 'non verifiable sans commande', 'ATTENTE');
    row('livraison', 'marqueur de livraison envoye', 'non verifiable sans licence', 'ATTENTE');
    row('devise/montant', 'devise et montant coherents', 'non verifiable sans commande', 'ATTENTE');
    row('activation', 'information (non bloquant)', 'non verifiable sans licence', 'ATTENTE');
    return finish(null, steps);
  }

  const ref = mask(order.provider_id || order.id);
  const paid = String(order.status || '') === 'paid';
  row('commande', 'commande Stripe status=paid',
    (order.provider || '?') + ' ' + ref + ' status=' + (order.status || '?'),
    paid ? 'OK' : 'KO');

  const linked = licenses.filter((l) => String(l.order_id) === String(order.id));
  row('licence', '1 licence liee a la commande',
    linked.length
      ? linked.length + ' licence(s) : ' + linked.map((l) => mask(l.key) + ' (' + (l.status || '?') + ')').join(', ')
      : 'aucune licence',
    linked.length ? 'OK' : 'KO');

  if (linked.length) {
    const results = linked.map((l) => deliveryFor(deliveries, l));
    row('livraison', 'marqueur de livraison envoye (companion:/automation-withheld:)',
      results.map((r) => r.observed).join(' | '),
      results.some((r) => r.status === 'KO') ? 'KO' : 'OK');
  } else {
    row('livraison', 'marqueur de livraison envoye', 'non verifiable sans licence', 'ATTENTE');
  }

  const money = moneyRow(order);
  row('devise/montant', money.expected, money.observed, money.status);

  if (linked.length) {
    const acts = activations.filter((a) => linked.some((l) => String(a.license_id) === String(l.id)));
    row('activation', 'information (non bloquant)',
      acts.length ? acts.length + ' activation(s) enregistree(s)' : 'aucune activation - le client n a pas encore utilise sa cle',
      acts.length ? 'OK' : 'ATTENTE');
  } else {
    row('activation', 'information (non bloquant)', 'non verifiable sans licence', 'ATTENTE');
  }

  return finish(ref, steps);
}

function truncate(v, n) {
  const s = String(v);
  return s.length > n ? s.slice(0, n - 3) + '...' : s;
}

export function formatTable(result) {
  const header = ['etape', 'attendu', 'observe', 'resultat'];
  const rows = result.steps.map((s) => [s.step, s.expected, s.observed, s.status]);
  const all = [header, ...rows];
  const widths = header.map((h, i) => Math.min(72, Math.max(...all.map((r) => String(r[i]).length))));
  const line = (r) => r.map((c, i) => truncate(c, widths[i]).padEnd(widths[i])).join('  ').trimEnd();
  return [line(header), widths.map((w) => '-'.repeat(w)).join('  '), ...rows.map(line)].join('\n');
}

export function summarize(result) {
  if (result.ok) {
    return result.warnings
      ? 'CHAINE COMPLETE (' + result.warnings + ' information(s) en attente, non bloquante(s))'
      : 'CHAINE COMPLETE';
  }
  return 'CHAINE INCOMPLETE : ' + result.failures + ' etape(s) KO, ' + result.warnings + ' en attente';
}

const HINTS = {
  commande: "aucune commande payee : verifier le webhook Stripe ; ne jamais re-payer.",
  licence: "licence absente : rejouer l'evenement Stripe depuis le dashboard (webhook), jamais un paiement.",
  livraison: "e-mail non envoye : rejouer le webhook ; ancien format ZIP : /api/resend ou /api/admin/licenses/resend.",
  'devise/montant': "verifier devise et montant reels dans orders ; aucune conversion manuelle, aucun prix modifie.",
  activation: "activation absente : normal avant usage client ; relancer plus tard, ne rien forcer.",
};

export function hints(result) {
  return result.steps.filter((s) => s.status === 'KO' && HINTS[s.step]).map((s) => '- ' + s.step + ' : ' + HINTS[s.step]);
}

/* Même style d'acces D1 en lecture seule que scripts/ops/sales-reconciliation.mjs
   (npx wrangler d1 execute --remote --json). Aucune ecriture. */
function d1(db, command) {
  const sql = String(command).replace(/"/g, '\\"');
  const raw = execSync('npx wrangler d1 execute ' + db + ' --remote --json --command "' + sql + '"', {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  const start = raw.indexOf('[');
  const parsed = JSON.parse(raw.slice(start));
  return (parsed[0] && parsed[0].results) || [];
}

function sql(v) {
  return "'" + String(v).replace(/'/g, "''") + "'";
}

const ORDER_COLUMNS = 'id, provider, provider_id, email, amount, currency, status, metadata, created_at';

function fromProduction(ref) {
  const db = 'botwow-production';
  if (ref !== null && ref !== undefined && !/^[A-Za-z0-9_\-]{3,128}$/.test(String(ref))) {
    throw new Error('reference invalide : attendu un identifiant de commande (ord_...) ou de session Stripe (cs_..., pi_...)');
  }
  const order = ref
    ? d1(db, 'SELECT ' + ORDER_COLUMNS + " FROM orders WHERE provider = 'stripe' AND (id = " + sql(ref) + ' OR provider_id = ' + sql(ref) + ') ORDER BY created_at DESC LIMIT 1')[0]
    : d1(db, 'SELECT ' + ORDER_COLUMNS + " FROM orders WHERE provider = 'stripe' AND status = 'paid' ORDER BY created_at DESC LIMIT 1")[0];
  if (!order) return { order: null, licenses: [], deliveries: [], activations: [] };
  const licenses = d1(db, 'SELECT id, key, order_id, email, status, created_at FROM licenses WHERE order_id = ' + sql(order.id));
  const deliveries = [];
  const activations = [];
  for (const license of licenses) {
    deliveries.push(...d1(db, "SELECT status, email, body, created_at, sent_at FROM deliveries WHERE kind = 'delivery' AND body LIKE " + sql('%' + license.key + '%')));
    if (license.id !== null && license.id !== undefined) {
      activations.push(...d1(db, 'SELECT id, license_id, machine_id, activated_at FROM activations WHERE license_id = ' + (Number(license.id) || 0)));
    }
  }
  return { order, licenses, deliveries, activations };
}

const USAGE = [
  'Usage : node scripts/ops/first-sale-check.mjs [--ref <id>] [--json] [--fixture <fichier.json>]',
  '  (sans option) verifie la derniere commande Stripe payee en production (lecture seule D1)',
  '  --ref <id>    cible une commande : orders.id (ord_...) ou provider_id Stripe (cs_..., pi_...)',
  '  --json        sortie machine',
  '  --fixture f   verifie un fichier JSON local, aucun reseau (tests)',
].join('\n');

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(USAGE);
    process.exit(0);
  }
  const json = args.includes('--json');
  const fixtureIdx = args.indexOf('--fixture');
  const refIdx = args.indexOf('--ref');
  try {
    let data;
    if (fixtureIdx !== -1) {
      const file = args[fixtureIdx + 1];
      if (!file) throw new Error('--fixture attend un chemin de fichier JSON');
      data = parseFixture(readFileSync(file, 'utf8'));
    } else {
      data = fromProduction(refIdx !== -1 ? args[refIdx + 1] : null);
    }
    const result = checkSale(data);
    if (json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log('=== PREMIERE VENTE BOT-WOW - chaine de livraison (lecture seule) ===');
      console.log('reference : ' + (result.reference || 'derniere commande Stripe payee'));
      console.log(formatTable(result));
      console.log('RESULTAT : ' + summarize(result));
      const h = hints(result);
      if (h.length) console.log('A faire (voir le runbook, sans jamais re-payer) :\n' + h.join('\n'));
    }
    process.exit(result.ok ? 0 : 1);
  } catch (e) {
    console.error('first-sale-check: ' + (e && e.message ? e.message : String(e)));
    process.exit(2);
  }
}
