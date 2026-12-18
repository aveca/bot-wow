#!/usr/bin/env node
/** Tests synthétiques du rapport revenue : migrations réelles, SQLite read-only,
 * D1 Wrangler simulé. Aucun accès réseau, aucune requête production, aucun paiement.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  buildReport,
  createRemoteQuery,
  main,
  parseWranglerRows,
  renderHuman,
} from '../scripts/revenue-report.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'botwow-revenue-report-'));
const productionPath = path.join(temp, 'production.sqlite');
const analyticsPath = path.join(temp, 'analytics.sqlite');
const now = Date.now();
const paymentRef = (id) => createHash('sha256').update('botwow-conversion-v1|' + id).digest('hex').slice(0, 16);

// On Windows the report script launches the Wrangler CLI through a temporary
// cmd.exe wrapper (the launch-shim fix itself). Test doubles below must observe
// the real command line, so the wrapper is decoded back into the original
// binary and arguments instead of asserting on cmd.exe arguments. On other
// platforms the invocation is already the direct spawn.
const WINDOWS_SHIM = process.platform === 'win32';

function unwrapWranglerInvocation(bin, args) {
  if (!WINDOWS_SHIM) return { bin, args };
  if (!(Array.isArray(args) && args.length === 3 && args[0] === '/d' && args[1] === '/c')) {
    return { bin, args };
  }
  const batch = fs.readFileSync(args[2], 'utf8');
  const command = batch
    .split(/\r?\n/)
    .filter((line) => line !== '' && !line.startsWith('@echo') && !line.startsWith('setlocal'))
    .join(' ');
  const tokens = [];
  const pattern = /"([^"]*)"|(\S+)/g;
  let match = pattern.exec(command);
  while (match !== null) {
    // In a .cmd file, %% is the escape for one literal percent.
    tokens.push((match[1] === undefined ? match[2] : match[1]).replace(/%%/g, '%'));
    match = pattern.exec(command);
  }
  if (tokens.length < 2) throw new Error('Wrapper Windows illisible : commande absente.');
  return { bin: tokens[0], args: tokens.slice(1) };
}

function apply(db, relativePaths) {
  for (const relativePath of relativePaths) {
    db.exec(fs.readFileSync(path.join(ROOT, relativePath), 'utf8'));
  }
}

try {
  const production = new DatabaseSync(productionPath);
  apply(production, [
    'migrations/production/0002_botwow_licenses.sql',
    'migrations/production/0003_botwow_payment_integrity.sql',
  ]);
  const insertOrder = production.prepare(`
    INSERT INTO orders (id, provider, provider_id, email, amount, currency, status, metadata, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'eur', ?, ?, ?, ?)
  `);
  const orders = [
    ['ord_stripe_confirmed', 'stripe', 'cs_confirmed', 'private-one@example.test', 2000, 'paid', '{"product":"planner"}'],
    ['ord_stripe_unverified', 'stripe', 'cs_unverified', 'private-two@example.test', 2900, 'paid', '{"product":"studio"}'],
    ['ord_stripe_usd_confirmed', 'stripe', 'cs_usd', 'private-usd@example.test', 1000, 'paid', '{"product":"planner"}'],
    ['ord_manual_paid', 'bitcoin_manual', 'manual-ref', 'private-three@example.test', 2000, 'paid', '{"product":"planner"}'],
    ['ord_mollie_failed', 'mollie', 'tr_failed', 'private-four@example.test', 2000, 'failed', '{"product":"planner"}'],
    ['ord_stripe_rejected', 'stripe', 'cs_rejected', 'private-five@example.test', 2000, 'rejected', '{"product":"planner"}'],
    ['ord_stripe_refunded', 'stripe', 'cs_refunded', 'private-six@example.test', 2900, 'refunded', '{"product":"studio"}'],
    ['ord_stripe_test_mode', 'stripe', 'cs_test_mode', 'private-test@example.test', 900, 'paid', '{"product":"planner"}'],
    ['ord_stripe_unknown_mode', 'stripe', 'cs_unknown_mode', 'private-unknown@example.test', 900, 'paid', '{"product":"planner"}'],
  ];
  for (const [id, provider, providerId, email, amount, status, metadata] of orders) {
    insertOrder.run(id, provider, providerId, email, amount, status, metadata, now - 1000, now - 1000);
  }
  production.prepare("UPDATE orders SET currency = 'usd' WHERE id = 'ord_stripe_usd_confirmed'").run();
  production.prepare('INSERT INTO webhook_events (id, provider, processed_at) VALUES (?, ?, ?)')
    .run('payment:cs_confirmed', 'stripe', now);
  production.prepare('INSERT INTO webhook_events (id, provider, processed_at) VALUES (?, ?, ?)')
    .run('payment:cs_usd', 'stripe', now);
  production.prepare('INSERT INTO webhook_events (id, provider, processed_at) VALUES (?, ?, ?)')
    .run('payment:cs_unverified', 'mollie', now);
  production.prepare('INSERT INTO webhook_events (id, provider, processed_at) VALUES (?, ?, ?)')
    .run('payment:manual-ref', 'bitcoin_manual', now);
  production.prepare('INSERT INTO webhook_events (id, provider, processed_at) VALUES (?, ?, ?)')
    .run('payment:cs_test_mode', 'stripe', now);
  production.prepare('INSERT INTO webhook_events (id, provider, processed_at) VALUES (?, ?, ?)')
    .run('payment:cs_unknown_mode', 'stripe', now);
  const insertLicense = production.prepare(`
    INSERT INTO licenses (key, order_id, email, lang, status, max_activations, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'active', 1, ?, ?)
  `);
  insertLicense.run('SECRET-LICENSE-1', 'ord_stripe_confirmed', 'private-one@example.test', 'en', now, now);
  // Two license rows for one provider-confirmed order must still count as one order.
  insertLicense.run('SECRET-LICENSE-2', 'ord_stripe_confirmed', 'private-one@example.test', 'en', now, now);
  insertLicense.run('SECRET-LICENSE-TEST', 'ord_stripe_test_mode', 'private-test@example.test', 'fr', now, now);
  production.prepare(`
    INSERT INTO downloads (token, license_id, expires_at, count, max_count, created_at)
    VALUES (?, 1, ?, 2, 3, ?)
  `).run('SECRET-DOWNLOAD-TOKEN', now + 86400000, now);
  production.prepare(`
    INSERT INTO activations (license_id, machine_id, ip, user_agent, activated_at, last_seen_at)
    VALUES (1, ?, ?, ?, ?, ?)
  `).run('SECRET-MACHINE-ID', '192.0.2.10', 'private-agent', now, now);
  production.prepare(`
    INSERT INTO deliveries (email, subject, body, kind, status, created_at, sent_at)
    VALUES (?, 'subject', 'private body', 'delivery', 'sent', ?, ?)
  `).run('private-one@example.test', now, now);
  production.prepare(`
    INSERT INTO deliveries (email, subject, body, kind, status, created_at)
    VALUES (?, 'subject', 'private body', 'delivery', 'pending', ?)
  `).run('private-two@example.test', now);
  production.close();

  const analytics = new DatabaseSync(analyticsPath);
  apply(analytics, [
    'migrations/analytics/0001_telemetry_events.sql',
    'migrations/analytics/0003_telemetry_journey_id.sql',
  ]);
  const insertEvent = analytics.prepare(`
    INSERT INTO events (ts, event, page, lang, cta, step, test, source, journey_id)
    VALUES (?, ?, ?, 'en', ?, ?, ?, ?, ?)
  `);
  const insertPaymentProvenance = analytics.prepare(`
    INSERT INTO events (ts, event, page, lang, step, ref, test, source)
    VALUES (?, 'payment_confirmed', '/api/stripe-webhook', 'en', 'payment_confirmed', ?, ?, 'server')
  `);
  insertEvent.run(now - 86400000, 'page_view', '/', null, null, 0, 'organic', 'journey-1');
  // URL réellement servie par Pages : sans extension (sitemap canonique).
  insertEvent.run(now - 86000000, 'cta_click', '/demo', 'demo-primary', null, 0, 'organic', 'journey-1');
  insertEvent.run(now - 85000000, 'checkout_requested', '/customer-jane-doe', 'buy-planner', 'checkout_requested', 0, 'private-source@example.test', null);
  insertEvent.run(now - 84000000, 'page_view', '/fr/', null, null, 0, 'direct', null);
  insertEvent.run(now - 83000000, 'payment_confirmed', '/api/stripe-webhook', null, 'payment_confirmed', 1, 'test', 'test-journey');
  insertEvent.run(now - 82000000, 'payment_failed', '/api/stripe-webhook', null, 'payment_failed', 0, 'stripe', 'journey-2');
  insertPaymentProvenance.run(now - 81000000, paymentRef('cs_confirmed'), 0);
  insertPaymentProvenance.run(now - 80000000, paymentRef('cs_usd'), 0);
  insertPaymentProvenance.run(now - 79000000, paymentRef('cs_test_mode'), 1);
  analytics.close();

  const productionRO = new DatabaseSync(productionPath, { readOnly: true });
  assert.throws(() => productionRO.exec('CREATE TABLE should_not_exist (id INTEGER)'), /readonly|read-only/i);
  const analyticsRO = new DatabaseSync(analyticsPath, { readOnly: true });
  const report = buildReport({
    productionQuery: (sql) => productionRO.prepare(sql).all(),
    analyticsQuery: (sql) => analyticsRO.prepare(sql).all(),
  });
  productionRO.close();
  analyticsRO.close();

  assert.equal(report.funnel.commandesCreees, 9);
  assert.equal(report.funnel.commandesStatutPaid, 6);
  assert.equal(report.funnel.paiementsConfirmesParWebhook, 2);
  assert.deepEqual(report.funnel.montantsConfirmesParDevise, [
    { currency: 'EUR', count: 1, cents: 2000 },
    { currency: 'USD', count: 1, cents: 1000 },
  ]);
  assert.equal(report.funnel.paiementsStripeTestExclus, 1);
  assert.deepEqual(report.funnel.montantsStripeTestExclusParDevise, [
    { currency: 'EUR', count: 1, cents: 900 },
  ]);
  assert.equal(report.funnel.paiementsStripeModeNonVerifie, 1, 'Stripe orders without test/live provenance fail closed');
  assert.deepEqual(report.funnel.montantsStripeModeNonVerifieParDevise, [
    { currency: 'EUR', count: 1, cents: 900 },
  ]);
  assert.equal(report.funnel.statutsPaidManuelsNonVerifies, 1);
  assert.deepEqual(report.funnel.montantsStatutPaidManuelNonVerifiesParDevise, [
    { currency: 'EUR', count: 1, cents: 2000 },
  ]);
  assert.equal(report.funnel.statutsPaidNonVerifies, 4);
  assert.deepEqual(report.funnel.montantsStatutPaidNonVerifiesParDevise, [
    { currency: 'EUR', count: 4, cents: 6700 },
  ]);
  assert.equal(report.funnel.commandesRejetees, 1);
  assert.equal(report.funnel.commandesEchoueesOuRejetees, 2);
  assert.equal(report.funnel.commandesRemboursees, 1);
  assert.deepEqual(report.parLangue, [
    { lang: 'en', licenses: 2, providerConfirmedPaidOrders: 1 },
    { lang: 'fr', licenses: 1, providerConfirmedPaidOrders: 0 },
  ]);
  assert.equal(report.funnel.licencesDelivrees, 3);
  assert.equal(report.funnel.licencesJointesAUneCommande, 3);
  assert.equal(report.funnel.activations, 1);
  assert.equal(report.funnel.livraisonsMarqueesEnvoyees, 1);
  assert.equal(report.funnel.livraisonsEnAttenteDeRejeu, 1);

  assert.equal(report.telemetry.events, 7);
  assert.equal(report.telemetry.journeysDistincts, 2);
  assert.equal(report.telemetry.eventsSansJourneyId, 4);
  assert.equal(report.telemetry.pageViews, 2);
  assert.equal(report.telemetry.ctaClicks, 1);
  assert.equal(report.telemetry.checkoutRequested, 1);
  assert.equal(report.telemetry.checkoutFailed, 0, 'checkout_failed remains a separate event');
  assert.equal(report.telemetry.paymentFailed, 1, 'payment_failed processor event is counted separately');
  assert.equal(report.telemetry.paymentConfirmed, 2, 'only test=0 Stripe provenance events enter telemetry totals');
  assert.equal(report.telemetry.byCtaAndCheckout.length, 4);
  assert.equal(report.telemetry.byCtaAndCheckout.some((row) => row.page === '/demo'), true, 'canonical public routes remain useful');
  assert.equal(report.telemetry.byCtaAndCheckout.some((row) => row.page === '(other)'), true, 'unknown paths are aggregated');
  const humanOutput = renderHuman(report);
  assert.match(humanOutput, /payment_failed \(paiement processeur\): 1/);
  assert.match(humanOutput, /paiements Stripe test exclus\s*: 1/);
  assert.match(humanOutput, /paiements Stripe mode inconnu\s*: 1/);
  assert.match(humanOutput, /--- par canal/);
  assert.match(humanOutput, /canal=stripe devise=EUR commandes=6 statuts_paid=4 confirmees_webhook=1 paid_manuels_non_verifies=0 montant_webhook=EUR 20\.00/);
  assert.match(humanOutput, /canal=bitcoin_manual devise=EUR commandes=1 statuts_paid=1 confirmees_webhook=0 paid_manuels_non_verifies=1 montant_webhook=EUR 0\.00/);
  assert.match(humanOutput, /--- par offre/);
  assert.match(humanOutput, /offre=planner devise=EUR commandes=6 statuts_paid=4 confirmees_webhook=1 montant_webhook=EUR 20\.00/);
  assert.match(humanOutput, /--- par langue/);
  assert.match(humanOutput, /langue=en licences=2 commandes_confirmees_distinctes=1/);

  const hostileOutput = renderHuman({
    ...report,
    parCanal: [{ provider: 'buyer@example.test', currency: 'EUR', orders: 1, paidStatus: 0, providerConfirmed: 0, manualPaid: 0, confirmedCents: 0 }],
    parOffre: [{ product: 'buyer@example.test', currency: 'EUR', orders: 1, paidStatus: 0, providerConfirmed: 0, confirmedCents: 0 }],
    parLangue: [{ lang: 'buyer@example.test', licenses: 0, providerConfirmedPaidOrders: 0 }],
  });
  assert.equal(hostileOutput.includes('buyer@example.test'), false, 'untrusted segment labels must be masked');

  const serialized = JSON.stringify(report);
  for (const secret of [
    'private-one@example.test', 'private-usd@example.test', 'SECRET-LICENSE-1', 'SECRET-DOWNLOAD-TOKEN',
    'SECRET-MACHINE-ID', 'SECRET-LICENSE-TEST', '192.0.2.10', 'private-agent', 'private body', 'private-source@example.test', 'private-test@example.test', 'private-unknown@example.test', 'cs_test_mode', 'cs_unknown_mode', paymentRef('cs_test_mode'), paymentRef('cs_confirmed'), 'customer-jane-doe',
  ]) assert.equal(serialized.includes(secret), false, `PII/secret leaked: ${secret}`);

  assert.throws(() => buildReport({
    productionQuery: () => { throw new Error('no such table: orders'); },
    analyticsQuery: () => [],
  }), /no such table: orders/);

  const badDbPath = path.join(temp, 'empty.sqlite');
  new DatabaseSync(badDbPath).close();
  let failClosedError = '';
  const failClosedCode = main([badDbPath, '--json'], {}, {
    stdout: () => {},
    stderr: (value) => { failClosedError += value; },
  });
  assert.equal(failClosedCode, 1);
  assert.match(failClosedError, /aucune valeur zéro de repli/);

  assert.deepEqual(parseWranglerRows(JSON.stringify({
    success: true,
    results: [{ success: true, results: [{ count: 7 }] }],
    errors: [],
  })), [{ count: 7 }]);
  assert.throws(() => parseWranglerRows('not-json'), /sortie non JSON/);
  assert.throws(() => parseWranglerRows(JSON.stringify({ success: false, errors: [{ message: 'denied' }] })), /erreur D1/);

  const remoteCalls = [];
  const fakeRunner = (bin, args) => {
    // Platform-neutral: on Windows the call goes through the cmd.exe wrapper
    // first, so decode it back to the real wrangler command line (see above).
    const call = unwrapWranglerInvocation(bin, args);
    const database = call.args[call.args.indexOf('execute') + 1];
    const sql = call.args[call.args.indexOf('--command') + 1];
    assert.equal(call.args.includes('--remote'), true);
    assert.equal(call.args.includes('--json'), true);
    assert.equal(call.bin, 'wrangler');
    assert.equal(call.args.includes('--no-install'), false);
    assert.match(sql, /^SELECT\b/i);
    assert.equal(sql.includes(';'), false);
    remoteCalls.push(database);
    const rows = sql.includes('COUNT(*) AS count FROM orders')
      ? [{ count: 1 }]
      : [];
    return JSON.stringify({ success: true, results: [{ success: true, results: rows }], errors: [] });
  };
  let remoteOutput = '';
  const remoteCode = main(['botwow-production', '--remote', '--confirm', '--json'], {
    CLOUDFLARE_ACCOUNT_ID: 'synthetic-account-only',
  }, {
    runWrangler: fakeRunner,
    stdout: (value) => { remoteOutput = value; },
    stderr: (value) => { throw new Error(value); },
  });
  assert.equal(remoteCode, 0);
  assert.equal(JSON.parse(remoteOutput).funnel.commandesCreees, 1);
  assert.equal(remoteCalls.includes('botwow-production'), true);
  assert.equal(remoteCalls.includes('botwow-analytics'), true);

  const windowsShimCases = [
    { bin: 'C:\\Program Files\\Cloudflare\\wrangler.cmd', usesNpx: false },
    { bin: 'C:\\Program Files\\nodejs\\npx.cmd', usesNpx: true },
  ];
  for (const scenario of windowsShimCases) {
    let invocation;
    const windowsQuery = createRemoteQuery('botwow-production', {
      runner: (bin, args, options) => {
        invocation = { bin, args, options };
        assert.equal(bin, 'cmd.exe');
        assert.deepEqual(args.slice(0, 2), ['/d', '/c']);
        assert.equal(args.length, 3);
        const batchPath = args[2];
        const batch = fs.readFileSync(batchPath, 'utf8');
        assert.match(batch, /^@echo off\r\nsetlocal DisableDelayedExpansion\r\n/);
        assert.ok(batch.includes('"' + scenario.bin + '"'));
        assert.ok(batch.includes('"d1" "execute" "botwow-production"'));
        assert.ok(batch.includes('"--command" "SELECT COUNT(*) AS count FROM orders WHERE status LIKE \'checkout_%%\'"'));
        assert.equal(batch.includes('"--no-install" "wrangler"'), scenario.usesNpx);
        return JSON.stringify({
          success: true,
          results: [{ success: true, results: [{ count: 1 }] }],
          errors: [],
        });
      },
      wranglerBin: scenario.bin,
      platform: 'win32',
      comspec: 'cmd.exe',
    });
    assert.deepEqual(
      windowsQuery("SELECT COUNT(*) AS count FROM orders WHERE status LIKE 'checkout_%'"),
      [{ count: 1 }],
    );
    assert.equal(invocation.options.windowsHide, true);
    assert.equal(invocation.options.shell, undefined);
    assert.equal(fs.existsSync(invocation.args[2]), false, 'temporary .cmd wrapper must be removed');
  }

  assert.throws(() => createRemoteQuery('botwow-production', {
    runner: () => { throw new Error('runner must not be called'); },
    wranglerBin: 'C:\\Tools\\bad".cmd',
    platform: 'win32',
  })('SELECT 1'), /wrapper Windows/);

  let missingWranglerError = '';
  const missingWranglerCode = main(['botwow-production', '--remote', '--confirm', '--json'], {
    CLOUDFLARE_ACCOUNT_ID: 'synthetic-account-only',
  }, {
    runWrangler: () => {
      const error = new Error('spawn wrangler ENOENT');
      error.code = 'ENOENT';
      throw error;
    },
    stdout: () => {},
    stderr: (value) => { missingWranglerError += value; },
  });
  assert.equal(missingWranglerCode, 1);
  assert.match(missingWranglerError, WINDOWS_SHIM ? /cmd\.exe ou shim Wrangler introuvable/ : /Wrangler CLI introuvable/);
  assert.match(missingWranglerError, /WRANGLER_BIN/);
  assert.match(missingWranglerError, /Aucune requête D1 n’a été lancée/);

  let callsWithoutConfirm = 0;
  const noConfirmCode = main(['botwow-production', '--remote', '--json'], {
    CLOUDFLARE_ACCOUNT_ID: 'synthetic-account-only',
  }, {
    runWrangler: () => { callsWithoutConfirm += 1; return '{}'; },
    stdout: () => {}, stderr: () => {},
  });
  assert.equal(noConfirmCode, 2);
  assert.equal(callsWithoutConfirm, 0);

  const noAccountCode = main(['botwow-production', '--remote', '--confirm', '--json'], {}, {
    runWrangler: () => { callsWithoutConfirm += 1; return '{}'; },
    stdout: () => {}, stderr: () => {},
  });
  assert.equal(noAccountCode, 2);
  assert.equal(callsWithoutConfirm, 0);

  assert.throws(() => createRemoteQuery('unapproved-db'), /Base distante non autorisée/);
  assert.throws(() => createRemoteQuery('botwow-production')('DELETE FROM orders'), /seul un SELECT unique/);

  console.log('revenue-report: PASS — local read-only, fail-closed SQL, webhook reconciliation, manual-paid separation, aggregate telemetry, Wrangler remote mocked; 0 production queries.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
