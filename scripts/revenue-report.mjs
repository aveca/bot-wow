#!/usr/bin/env node
/**
 * revenue-report.mjs — rapport de l'entonnoir BOT-WOW, strictement en lecture seule.
 *
 * Les statuts `paid` ne sont pas tous des paiements encaissés : les lignes
 * `bitcoin_manual` restent des déclarations manuelles. Le montant confirmé
 * par webhook est calculé séparément et ne constitue pas une preuve bancaire
 * de règlement.
 *
 * Local :
 *   node --experimental-sqlite scripts/revenue-report.mjs ./botwow-production.sqlite --telemetry-db ./botwow-analytics.sqlite --json
 * Remote (opt-in explicite, jamais exécuté par les tests/CI) :
 *   CLOUDFLARE_ACCOUNT_ID=... node --experimental-sqlite scripts/revenue-report.mjs botwow-production --remote --confirm --json
 *
 * Le mode distant utilise uniquement `wrangler d1 execute --remote --json`
 * avec des SELECT internes allowlistés. Aucune SQL fournie par l'utilisateur.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRODUCTION_DB = 'botwow-production';
const ANALYTICS_DB = 'botwow-analytics';
const READ_ONLY_DATABASES = new Set([PRODUCTION_DB, ANALYTICS_DB]);

function assertSelectOnly(sql) {
  const normalized = String(sql).trim();
  if (!/^SELECT\b/i.test(normalized) || normalized.includes(';')) {
    throw new Error('Requête distante refusée : seul un SELECT unique est autorisé.');
  }
}

export function parseWranglerRows(stdout) {
  let parsed;
  try {
    parsed = JSON.parse(String(stdout).trim());
  } catch {
    throw new Error('Wrangler a renvoyé une sortie non JSON ; rapport distant interrompu.');
  }

  const topErrors = Array.isArray(parsed?.errors) ? parsed.errors : [];
  if (parsed?.success === false || topErrors.length) {
    throw new Error('Wrangler a signalé une erreur D1 ; aucun zéro synthétique ne sera produit.');
  }

  let first;
  if (Array.isArray(parsed)) first = parsed[0];
  else if (Array.isArray(parsed?.result)) first = parsed.result[0];
  else first = parsed;

  if (!first || first.success === false || (Array.isArray(first.errors) && first.errors.length)) {
    throw new Error('Wrangler n’a pas retourné un jeu de résultats D1 valide.');
  }
  if (Array.isArray(first.results)) {
    const nested = first.results[0];
    if (nested && Array.isArray(nested.results)) {
      if (nested.success === false || (Array.isArray(nested.errors) && nested.errors.length)) {
        throw new Error('Wrangler a signalé une erreur dans le résultat D1.');
      }
      return nested.results;
    }
    return first.results;
  }
  if (Array.isArray(first.result?.results)) return first.result.results;
  throw new Error('Format JSON Wrangler inattendu : tableau `results` absent.');
}

function quoteWindowsBatchToken(value) {
  const token = String(value);
  if (/["\r\n]/.test(token)) {
    throw new Error('Argument incompatible avec le wrapper Windows : guillemets et retours à la ligne sont interdits.');
  }
  // In a .cmd file, %% produces one literal percent. Delayed expansion is
  // disabled in the wrapper so exclamation marks stay literal as well.
  return '"' + token.replace(/%/g, '%%') + '"';
}

function runWrangler(runner, wranglerBin, args, options, {
  platform = process.platform,
  comspec = process.env.ComSpec || process.env.COMSPEC || 'cmd.exe',
} = {}) {
  if (platform !== 'win32') return runner(wranglerBin, args, options);

  const command = [wranglerBin, ...args].map(quoteWindowsBatchToken).join(' ');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'botwow-wrangler-'));
  const scriptPath = path.join(directory, 'run.cmd');
  try {
    // The shim is the final command: do not use CALL, which causes a second
    // percent-expansion pass over the already-escaped SQL argument.
    fs.writeFileSync(
      scriptPath,
      '@echo off\r\nsetlocal DisableDelayedExpansion\r\n' + command + '\r\n',
      'utf8',
    );
    return runner(comspec, ['/d', '/c', scriptPath], {
      ...options,
      windowsHide: true,
    });
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

export function createRemoteQuery(databaseName, {
  runner = execFileSync,
  wranglerBin = process.env.WRANGLER_BIN || 'wrangler',
  cwd = ROOT,
  platform = process.platform,
  comspec = process.env.ComSpec || process.env.COMSPEC || 'cmd.exe',
} = {}) {
  if (!READ_ONLY_DATABASES.has(databaseName)) {
    throw new Error('Base distante non autorisée : ' + databaseName);
  }

  return (sql) => {
    assertSelectOnly(sql);
    const executableName = path.win32.basename(String(wranglerBin)).toLowerCase();
    const prefixArgs = executableName === 'npx' || executableName === 'npx.cmd'
      ? ['--no-install', 'wrangler']
      : [];
    const args = [
      ...prefixArgs,
      'd1', 'execute', databaseName,
      '--remote', '--json', '--command', String(sql).trim(),
    ];
    let stdout;
    try {
      stdout = runWrangler(runner, wranglerBin, args, {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        maxBuffer: 4 * 1024 * 1024,
      }, { platform, comspec });
    } catch (error) {
      if (error?.code === 'ENOENT') {
        const missing = platform === 'win32' ? 'cmd.exe ou shim Wrangler' : 'Wrangler CLI';
        throw new Error(missing + ' introuvable. Installez Wrangler localement ou définissez WRANGLER_BIN sur son chemin. Aucune requête D1 n’a été lancée.');
      }
      throw error;
    }
    return parseWranglerRows(stdout);
  };
}
function rows(query, sql) {
  const result = query(sql);
  if (!Array.isArray(result)) throw new Error('La requête SQL n’a pas retourné de lignes exploitables.');
  return result.map((row) => ({ ...row }));
}


function one(query, sql) {
  return rows(query, sql)[0] || {};
}

// Must match worker/index.js hashPaymentReference(). Only the truncated hash
// is compared with telemetry; raw Stripe session IDs never enter report output.
function stripePaymentReference(paymentId) {
  return createHash('sha256')
    .update('botwow-conversion-v1|' + String(paymentId || ''))
    .digest('hex')
    .slice(0, 16);
}

function aggregateAmounts(items) {
  const grouped = new Map();
  for (const row of items) {
    const currency = String(row.currency || '?').toUpperCase();
    const current = grouped.get(currency) || { currency, count: 0, cents: 0 };
    current.count += 1;
    current.cents += Number(row.amount || 0);
    grouped.set(currency, current);
  }
  return [...grouped.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

function mergeConfirmedMetrics(baseRows, confirmedRows, keyOf) {
  const grouped = new Map();
  for (const row of confirmedRows) {
    const key = keyOf(row);
    const current = grouped.get(key) || { count: 0, cents: 0 };
    current.count += 1;
    current.cents += Number(row.amount || 0);
    grouped.set(key, current);
  }
  return baseRows.map((row) => {
    const metric = grouped.get(keyOf(row)) || { count: 0, cents: 0 };
    return { ...row, providerConfirmed: metric.count, confirmedCents: metric.cents };
  });
}

function publicPagePathSqlExpression() {
  let sitemap;
  try {
    sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  } catch {
    return "'(other)'";
  }

  const paths = [...new Set([...sitemap.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)]
    .map((match) => {
      try {
        const url = new URL(match[1].trim());
        return url.origin === 'https://bot-wow.com' && !url.search && !url.hash
          ? url.pathname
          : null;
      } catch {
        return null;
      }
    })
    .filter(Boolean))];

  if (!paths.length) return "'(other)'";
  const literals = paths.map((value) => "'" + value.replace(/'/g, "''") + "'");
  return `CASE WHEN page IN (${literals.join(', ')}) THEN page ELSE '(other)' END`;
}


export function buildReport({ productionQuery, analyticsQuery, source = 'SQLite locale (lecture seule)' }) {
  if (typeof productionQuery !== 'function' || typeof analyticsQuery !== 'function') {
    throw new Error('Sources SQL absentes : le rapport refuse de fabriquer des zéros.');
  }

  // Stripe does not persist livemode on orders. The webhook writes a truncated
  // payment reference plus test=0/1 to first-party telemetry. Only an explicit,
  // non-conflicting test=0 reference may qualify a Stripe order as confirmed.
  // Missing/conflicting provenance fails closed and remains unverified.
  const stripeProvenanceRows = rows(analyticsQuery, [
    'SELECT ref, MIN(test) AS minTest, MAX(test) AS maxTest',
    'FROM events',
    "WHERE event IN ('payment_confirmed', 'conversion')",
    "AND ref IS NOT NULL AND ref <> ''",
    'GROUP BY ref',
  ].join(' '));
  const stripeModeByRef = new Map();
  for (const row of stripeProvenanceRows) {
    const ref = String(row.ref || '');
    if (!/^[a-f0-9]{16}$/i.test(ref)) continue;
    stripeModeByRef.set(ref, {
      minTest: Number(row.minTest),
      maxTest: Number(row.maxTest),
    });
  }

  const safeProductExpression = "CASE WHEN json_valid(o.metadata) AND json_extract(o.metadata, '$.product') GLOB '*[^A-Za-z0-9_-]*' THEN '(other)' WHEN json_valid(o.metadata) THEN COALESCE(substr(json_extract(o.metadata, '$.product'), 1, 40), '(inconnu)') ELSE '(inconnu)' END";
  const providerConfirmedCandidates = rows(productionQuery, [
    'SELECT o.id, o.provider, o.provider_id, o.amount,',
    "UPPER(COALESCE(o.currency, '?')) AS currency,",
    safeProductExpression + ' AS product',
    'FROM orders o',
    "WHERE o.status = 'paid' AND o.provider IN ('stripe', 'mollie')",
    'AND o.provider_id IS NOT NULL',
    'AND EXISTS (SELECT 1 FROM webhook_events w',
    "WHERE w.id = 'payment:' || o.provider_id AND w.provider = o.provider)",
  ].join(' '));

  const confirmedOrderRows = [];
  const stripeTestModeRows = [];
  const stripeModeUnverifiedRows = [];
  for (const row of providerConfirmedCandidates) {
    if (row.provider === 'mollie') {
      confirmedOrderRows.push(row);
      continue;
    }
    const provenance = stripeModeByRef.get(stripePaymentReference(row.provider_id));
    if (provenance && provenance.minTest === 0 && provenance.maxTest === 0) {
      confirmedOrderRows.push(row);
    } else if (provenance && provenance.minTest === 1 && provenance.maxTest === 1) {
      stripeTestModeRows.push(row);
    } else {
      stripeModeUnverifiedRows.push(row);
    }
  }

  const confirmedOrderIds = new Set(confirmedOrderRows.map((row) => String(row.id)));
  const providerConfirmedByCurrency = aggregateAmounts(confirmedOrderRows);
  const stripeTestModeByCurrency = aggregateAmounts(stripeTestModeRows);
  const stripeModeUnverifiedByCurrency = aggregateAmounts(stripeModeUnverifiedRows);

  const ordersTotal = Number(one(productionQuery, 'SELECT COUNT(*) AS count FROM orders').count || 0);
  const byStatusRows = rows(productionQuery, 'SELECT status, COUNT(*) AS count FROM orders GROUP BY status ORDER BY status');
  const byStatus = Object.fromEntries(byStatusRows.map((row) => [row.status, Number(row.count || 0)]));
  const manualPaidByCurrency = rows(productionQuery, [
    "SELECT UPPER(COALESCE(currency, '?')) AS currency,",
    'COUNT(*) AS count, COALESCE(SUM(amount), 0) AS cents',
    'FROM orders',
    "WHERE status = 'paid' AND provider = 'bitcoin_manual'",
    "GROUP BY UPPER(COALESCE(currency, '?')) ORDER BY currency",
  ].join(' '));
  const paidOrderRows = rows(productionQuery, [
    "SELECT id, UPPER(COALESCE(currency, '?')) AS currency, amount",
    'FROM orders',
    "WHERE status = 'paid'",
  ].join(' '));
  const unverifiedPaidByCurrency = aggregateAmounts(
    paidOrderRows.filter((row) => !confirmedOrderIds.has(String(row.id))),
  );
  const sumCount = (items) => items.reduce((total, row) => total + Number(row.count || 0), 0);

  const licenses = Number(one(productionQuery, 'SELECT COUNT(*) AS count FROM licenses').count || 0);
  const licensesWithOrder = Number(one(productionQuery, [
    'SELECT COUNT(*) AS count FROM licenses l JOIN orders o ON o.id = l.order_id',
  ].join(' ')).count || 0);
  const downloads = one(productionQuery, [
    'SELECT COUNT(*) AS count, COALESCE(SUM(count), 0) AS uses FROM downloads',
  ].join(' '));
  const activations = Number(one(productionQuery, 'SELECT COUNT(*) AS count FROM activations').count || 0);
  const deliveryRows = rows(productionQuery, 'SELECT status, COUNT(*) AS count FROM deliveries GROUP BY status ORDER BY status');
  const deliveries = Object.fromEntries(deliveryRows.map((row) => [row.status, Number(row.count || 0)]));

  const byChannelBase = rows(productionQuery, [
    'SELECT',
    'o.provider,',
    "UPPER(COALESCE(o.currency, '?')) AS currency,",
    'COUNT(*) AS orders,',
    "SUM(CASE WHEN o.status = 'paid' THEN 1 ELSE 0 END) AS paidStatus,",
    "SUM(CASE WHEN o.status = 'paid' AND o.provider = 'bitcoin_manual' THEN 1 ELSE 0 END) AS manualPaid",
    'FROM orders o',
    "GROUP BY o.provider, UPPER(COALESCE(o.currency, '?'))",
    'ORDER BY orders DESC',
  ].join(' '));
  const byChannelRows = mergeConfirmedMetrics(
    byChannelBase,
    confirmedOrderRows,
    (row) => String(row.provider) + '|' + String(row.currency),
  );

  const byOfferBase = rows(productionQuery, [
    'SELECT',
    safeProductExpression + ' AS product,',
    "UPPER(COALESCE(o.currency, '?')) AS currency,",
    'COUNT(*) AS orders,',
    "SUM(CASE WHEN o.status = 'paid' THEN 1 ELSE 0 END) AS paidStatus",
    'FROM orders o',
    "GROUP BY product, UPPER(COALESCE(o.currency, '?'))",
    'ORDER BY orders DESC',
  ].join(' '));
  const byOfferRows = mergeConfirmedMetrics(
    byOfferBase,
    confirmedOrderRows,
    (row) => String(row.product) + '|' + String(row.currency),
  );

  const byLangBase = rows(productionQuery, [
    "SELECT COALESCE(l.lang, '(aucune)') AS lang, COUNT(*) AS licenses",
    'FROM licenses l',
    'GROUP BY l.lang',
    'ORDER BY licenses DESC',
  ].join(' '));
  const licenseOrderRows = rows(productionQuery, [
    "SELECT COALESCE(l.lang, '(aucune)') AS lang, o.id AS orderId",
    'FROM licenses l',
    'LEFT JOIN orders o ON o.id = l.order_id',
  ].join(' '));
  const confirmedOrdersByLang = new Map();
  for (const row of licenseOrderRows) {
    const orderId = String(row.orderId || '');
    if (!orderId || !confirmedOrderIds.has(orderId)) continue;
    const lang = String(row.lang || '(aucune)');
    const orderIds = confirmedOrdersByLang.get(lang) || new Set();
    orderIds.add(orderId);
    confirmedOrdersByLang.set(lang, orderIds);
  }
  const byLangRows = byLangBase.map((row) => ({
    ...row,
    providerConfirmedPaidOrders: (confirmedOrdersByLang.get(String(row.lang)) || new Set()).size,
  }));

  const telemetryTotals = one(analyticsQuery, [
    'SELECT COUNT(*) AS events,',
    'COUNT(DISTINCT journey_id) AS journeys,',
    "SUM(CASE WHEN journey_id IS NULL OR journey_id = '' THEN 1 ELSE 0 END) AS missingJourneyEvents",
    'FROM events',
    "WHERE test = 0 AND ts >= (unixepoch('now') - 7 * 86400) * 1000",
  ].join(' '));
  const telemetryByEvent = rows(analyticsQuery, [
    'SELECT',
    "CASE WHEN event GLOB '*[^A-Za-z0-9_-]*' THEN '(other)' ELSE substr(event, 1, 40) END AS event,",
    'COUNT(*) AS events,',
    'COUNT(DISTINCT journey_id) AS journeys,',
    "SUM(CASE WHEN journey_id IS NULL OR journey_id = '' THEN 1 ELSE 0 END) AS missingJourneyEvents",
    'FROM events',
    "WHERE test = 0 AND ts >= (unixepoch('now') - 7 * 86400) * 1000",
    'GROUP BY event',
    'ORDER BY events DESC',
  ].join(' '));
  const safeTelemetryPage = publicPagePathSqlExpression();
  const telemetryByCta = rows(analyticsQuery, [
    'SELECT',
    "CASE WHEN event GLOB '*[^A-Za-z0-9_-]*' THEN '(other)' ELSE substr(event, 1, 40) END AS event,",
    safeTelemetryPage + ' AS page,',
    "CASE WHEN cta IS NULL THEN '(aucun)' WHEN cta GLOB '*[^A-Za-z0-9_-]*' THEN '(other)' ELSE substr(cta, 1, 40) END AS cta,",
    'COUNT(*) AS events, COUNT(DISTINCT journey_id) AS journeys',
    'FROM events',
    'WHERE test = 0',
    "AND ts >= (unixepoch('now') - 7 * 86400) * 1000",
    "AND (cta IS NOT NULL OR event LIKE 'checkout_%' OR event LIKE 'payment_%')",
    'GROUP BY event, ' + safeTelemetryPage + ', cta',
    'ORDER BY events DESC LIMIT 50',
  ].join(' '));
  const telemetryBySource = rows(analyticsQuery, [
    "SELECT CASE WHEN source IS NULL OR source = '' THEN '(inconnu)' WHEN source GLOB '*[^A-Za-z0-9_-]*' THEN '(other)' ELSE substr(source, 1, 40) END AS source,",
    'COUNT(*) AS events, COUNT(DISTINCT journey_id) AS journeys',
    'FROM events',
    "WHERE test = 0 AND ts >= (unixepoch('now') - 7 * 86400) * 1000",
    'GROUP BY source ORDER BY events DESC',
  ].join(' '));
  const telemetryByLang = rows(analyticsQuery, [
    "SELECT CASE WHEN lang IS NULL OR lang = '' THEN '(inconnu)' WHEN lang GLOB '*[^A-Za-z0-9_-]*' THEN '(other)' ELSE substr(lang, 1, 20) END AS lang,",
    'COUNT(*) AS events, COUNT(DISTINCT journey_id) AS journeys',
    'FROM events',
    "WHERE test = 0 AND ts >= (unixepoch('now') - 7 * 86400) * 1000",
    'GROUP BY lang ORDER BY events DESC',
  ].join(' '));
  const eventCount = (name) => Number(telemetryByEvent.find((row) => row.event === name)?.events || 0);

  const failedOrRejected = (byStatus.failed || 0) + (byStatus.expired || 0)
    + (byStatus.canceled || 0) + (byStatus.rejected || 0);

  return {
    generatedAt: new Date().toISOString(),
    source,
    funnel: {
      commandesCreees: ordersTotal,
      commandesParStatut: byStatus,
      commandesStatutPaid: byStatus.paid || 0,
      commandesEchoueesOuRejetees: failedOrRejected,
      commandesRejetees: byStatus.rejected || 0,
      commandesRemboursees: byStatus.refunded || 0,
      paiementsConfirmesParWebhook: sumCount(providerConfirmedByCurrency),
      montantsConfirmesParDevise: providerConfirmedByCurrency,
      paiementsStripeTestExclus: sumCount(stripeTestModeByCurrency),
      montantsStripeTestExclusParDevise: stripeTestModeByCurrency,
      paiementsStripeModeNonVerifie: sumCount(stripeModeUnverifiedByCurrency),
      montantsStripeModeNonVerifieParDevise: stripeModeUnverifiedByCurrency,
      statutsPaidManuelsNonVerifies: sumCount(manualPaidByCurrency),
      montantsStatutPaidManuelNonVerifiesParDevise: manualPaidByCurrency,
      statutsPaidNonVerifies: sumCount(unverifiedPaidByCurrency),
      montantsStatutPaidNonVerifiesParDevise: unverifiedPaidByCurrency,
      licencesDelivrees: licenses,
      licencesJointesAUneCommande: licensesWithOrder,
      jetonsTelechargement: Number(downloads.count || 0),
      usagesTelechargement: Number(downloads.uses || 0),
      activations,
      livraisonsMarqueesEnvoyees: deliveries.sent || 0,
      livraisonsEnAttenteDeRejeu: deliveries.pending || 0,
      livraisonsParStatut: deliveries,
    },
    telemetry: {
      windowDays: 7,
      events: Number(telemetryTotals.events || 0),
      journeysDistincts: Number(telemetryTotals.journeys || 0),
      eventsSansJourneyId: Number(telemetryTotals.missingJourneyEvents || 0),
      pageViews: eventCount('page_view'),
      ctaClicks: eventCount('cta_click'),
      checkoutRequested: eventCount('checkout_requested'),
      checkoutStart: eventCount('checkout_start'),
      checkoutCreated: eventCount('checkout_created'),
      checkoutFailed: eventCount('checkout_failed'),
      paymentFailed: eventCount('payment_failed'),
      checkoutExpired: eventCount('checkout_expired'),
      paymentConfirmed: eventCount('payment_confirmed'),
      paymentSuccess: eventCount('payment_success'),
      byEvent: telemetryByEvent,
      byCtaAndCheckout: telemetryByCta,
      bySource: telemetryBySource,
      byLang: telemetryByLang,
      attributionLimitations: 'Le schéma D1 ne stocke pas de domaine ni de device ; aucune attribution n’est inventée.',
    },
    parCanal: byChannelRows,
    parOffre: byOfferRows,
    parLangue: byLangRows,
    gardeFou: {
      ecriture: 'aucune (SQLite readOnly / Wrangler SELECT uniquement)',
      donneesPersonnelles: 'aucune donnée personnelle ou ligne brute affichée ; les références Stripe restent hachées et internes',
      statutPaidManuel: 'bitcoin_manual n’est jamais compté comme paiement confirmé',
      revenu: 'Mollie exige son webhook ; Stripe exige son webhook et une provenance telemetry test=0. Le mode test, absent ou conflictuel est exclu des montants confirmés. Un webhook ne prouve pas à lui seul le règlement bancaire.',
      livraison: 'une ligne deliveries ne prouve pas la réception en boîte mail',
      telemetry: 'un événement n’est pas une personne ; journey_id n’est pas nécessairement un visiteur unique ; seuls les chemins canoniques du sitemap sont affichés, les autres sont agrégés sous (other)',
    },
  };
}

export function renderHuman(report) {
  const f = report.funnel;
  const t = report.telemetry;
  const formatAmounts = (items) => items.length
    ? items.map((row) => `${row.currency} ${(Number(row.cents || 0) / 100).toFixed(2)} (${row.count} paiements)`).join('; ')
    : 'aucun';
  const safeLabel = (value) => {
    const label = String(value ?? '');
    if (['(aucune)', '(inconnu)', '(other)', '?'].includes(label)) return label;
    return /^[A-Za-z0-9_-]{1,40}$/.test(label) ? label : '(other)';
  };
  const safeCurrency = (value) => /^[A-Z]{3}$/.test(String(value ?? '')) ? String(value) : '?';
  const count = (value) => Number.isFinite(Number(value)) ? String(Number(value)) : '?';
  const formatSegmentAmount = (currency, cents) => {
    const amount = Number(cents);
    return Number.isFinite(amount) ? `${safeCurrency(currency)} ${(amount / 100).toFixed(2)}` : 'indisponible';
  };
  const segmentLines = (items, render) => Array.isArray(items) && items.length
    ? items.map((row) => `  ${render(row)}`)
    : ['  aucun'];
  const lines = [
    '=== BOT-WOW — RAPPORT REVENUE (LECTURE SEULE) ===',
    `source                         : ${report.source}`,
    `commandes creees               : ${f.commandesCreees}`,
    `statuts paid (pas du cash prouve): ${f.commandesStatutPaid}`,
    `paiements confirmes par webhook: ${f.paiementsConfirmesParWebhook}`,
    `montants confirmes par webhook: ${formatAmounts(f.montantsConfirmesParDevise)} (pas une preuve bancaire)`,
    `paiements Stripe test exclus  : ${f.paiementsStripeTestExclus} (${formatAmounts(f.montantsStripeTestExclusParDevise)})`,
    `paiements Stripe mode inconnu : ${f.paiementsStripeModeNonVerifie} (${formatAmounts(f.montantsStripeModeNonVerifieParDevise)})`,
    `statuts paid manuels non verifies: ${f.statutsPaidManuelsNonVerifies} (${formatAmounts(f.montantsStatutPaidManuelNonVerifiesParDevise)})`,
    `statuts paid non verifies      : ${f.statutsPaidNonVerifies} (${formatAmounts(f.montantsStatutPaidNonVerifiesParDevise)})`,
    `commandes echouees/rejetees    : ${f.commandesEchoueesOuRejetees} (rejetees: ${f.commandesRejetees})`,
    `licences / commandes liees     : ${f.licencesDelivrees} / ${f.licencesJointesAUneCommande}`,
    `activations                   : ${f.activations}`,
    `livraisons marquees envoyees  : ${f.livraisonsMarqueesEnvoyees} (${f.livraisonsEnAttenteDeRejeu} en attente)`,
    '',
    `--- telemetry ${t.windowDays} jours (test=0) ---`,
    `evenements                    : ${t.events}`,
    `journeys distincts             : ${t.journeysDistincts} (pas des personnes)`,
    `evenements sans journey_id     : ${t.eventsSansJourneyId}`,
    `page_view / cta_click          : ${t.pageViews} / ${t.ctaClicks}`,
    `checkout_requested/start      : ${t.checkoutRequested} / ${t.checkoutStart}`,
    `checkout_created/failed       : ${t.checkoutCreated} / ${t.checkoutFailed}`,
    `payment_failed (paiement processeur): ${t.paymentFailed}`,
    `payment_confirmed/success     : ${t.paymentConfirmed} / ${t.paymentSuccess}`,
    '',
    '--- par canal (commandes et paiements confirmes) ---',
    ...segmentLines(report.parCanal, (row) => `canal=${safeLabel(row.provider)} devise=${safeCurrency(row.currency)} commandes=${count(row.orders)} statuts_paid=${count(row.paidStatus)} confirmees_webhook=${count(row.providerConfirmed)} paid_manuels_non_verifies=${count(row.manualPaid)} montant_webhook=${formatSegmentAmount(row.currency, row.confirmedCents)}`),
    '--- par offre (commandes et paiements confirmes) ---',
    ...segmentLines(report.parOffre, (row) => `offre=${safeLabel(row.product)} devise=${safeCurrency(row.currency)} commandes=${count(row.orders)} statuts_paid=${count(row.paidStatus)} confirmees_webhook=${count(row.providerConfirmed)} montant_webhook=${formatSegmentAmount(row.currency, row.confirmedCents)}`),
    '--- par langue (licences et commandes confirmees distinctes) ---',
    ...segmentLines(report.parLangue, (row) => `langue=${safeLabel(row.lang)} licences=${count(row.licenses)} commandes_confirmees_distinctes=${count(row.providerConfirmedPaidOrders)}`),
    '',
    'NB : un statut paid manuel, un clic, une demande checkout ou un événement analytics ne sont pas une vente confirmée.',
    '    Un webhook fournisseur confirmé ne prouve pas à lui seul le règlement bancaire.',
  ];
  return lines.join('\n');
}

function parseArgs(argv) {
  const parsed = { target: null, telemetryDbPath: null, json: false, remote: false, confirm: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') parsed.json = true;
    else if (arg === '--remote') parsed.remote = true;
    else if (arg === '--confirm') parsed.confirm = true;
    else if (arg === '--telemetry-db') {
      parsed.telemetryDbPath = argv[i + 1];
      if (!parsed.telemetryDbPath || parsed.telemetryDbPath.startsWith('--')) {
        throw new Error('--telemetry-db exige un chemin de base SQLite.');
      }
      i += 1;
    } else if (arg.startsWith('--')) {
      throw new Error(`Option inconnue : ${arg}`);
    } else if (!parsed.target) parsed.target = arg;
    else throw new Error(`Argument inattendu : ${arg}`);
  }
  return parsed;
}

export function main(argv = process.argv.slice(2), env = process.env, deps = {}) {
  const stdout = deps.stdout || ((value) => console.log(value));
  const stderr = deps.stderr || ((value) => console.error(value));
  const Database = deps.DatabaseSync || DatabaseSync;
  try {
    const args = parseArgs(argv);
    if (!args.target) {
      stderr('Usage : node scripts/revenue-report.mjs <sqlite|botwow-production> [--telemetry-db <sqlite>] [--json] [--remote --confirm]');
      return 2;
    }
    if (args.confirm && !args.remote) {
      stderr('--confirm n’est autorisé qu’avec --remote.');
      return 2;
    }

    let report;
    if (args.remote) {
      if (!args.confirm) {
        stderr('REFUS : le mode distant exige simultanément --remote --confirm.');
        return 2;
      }
      if (!env.CLOUDFLARE_ACCOUNT_ID) {
        stderr('REFUS : CLOUDFLARE_ACCOUNT_ID absent ; aucune requête distante lancée.');
        return 2;
      }
      if (args.target !== PRODUCTION_DB || args.telemetryDbPath) {
        stderr(`REFUS : cible distante attendue = ${PRODUCTION_DB} ; la télémétrie est lue depuis ${ANALYTICS_DB}.`);
        return 2;
      }
      const runner = deps.runWrangler || execFileSync;
      const productionQuery = createRemoteQuery(PRODUCTION_DB, { runner, wranglerBin: env.WRANGLER_BIN || 'wrangler' });
      const analyticsQuery = createRemoteQuery(ANALYTICS_DB, { runner, wranglerBin: env.WRANGLER_BIN || 'wrangler' });
      report = buildReport({
        productionQuery,
        analyticsQuery,
        source: 'D1 botwow-production + botwow-analytics (lecture seule via Wrangler)',
      });
    } else {
      if (!fs.existsSync(args.target)) {
        stderr(`Base SQLite introuvable : ${args.target}`);
        return 2;
      }
      const telemetryPath = args.telemetryDbPath || args.target;
      if (!fs.existsSync(telemetryPath)) {
        stderr(`Base telemetry SQLite introuvable : ${telemetryPath}`);
        return 2;
      }
      const productionDb = new Database(args.target, { readOnly: true });
      const analyticsDb = telemetryPath === args.target
        ? productionDb
        : new Database(telemetryPath, { readOnly: true });
      try {
        report = buildReport({
          productionQuery: (sql) => productionDb.prepare(sql).all(),
          analyticsQuery: (sql) => analyticsDb.prepare(sql).all(),
          source: 'SQLite locale (lecture seule)',
        });
      } finally {
        if (analyticsDb !== productionDb) analyticsDb.close();
        productionDb.close();
      }
    }

    stdout(args.json ? JSON.stringify(report, null, 2) : renderHuman(report));
    return 0;
  } catch (error) {
    stderr(`ERREUR — rapport interrompu, aucune valeur zéro de repli : ${String(error?.message || error)}`);
    return 1;
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath && invokedPath === path.resolve(fileURLToPath(import.meta.url))) {
  process.exitCode = main();
}
