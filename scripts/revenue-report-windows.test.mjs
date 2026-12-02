#!/usr/bin/env node
/** Régression Windows pour le lancement des shims Wrangler .cmd/.bat. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRemoteQuery } from './revenue-report.mjs';

const scenarios = [
  { bin: 'C:\\Program Files\\Cloudflare\\wrangler.cmd', usesNpx: false },
  { bin: 'C:\\Program Files\\nodejs\\npx.cmd', usesNpx: true },
];

for (const scenario of scenarios) {
  let invocation;
  const query = createRemoteQuery('botwow-production', {
    runner: (bin, args, options) => {
      invocation = { bin, args, options };
      assert.equal(bin, 'cmd.exe');
      assert.deepEqual(args.slice(0, 2), ['/d', '/c']);
      assert.equal(args.length, 3);
      const batch = fs.readFileSync(args[2], 'utf8');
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
    query("SELECT COUNT(*) AS count FROM orders WHERE status LIKE 'checkout_%'"),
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

console.log('revenue-report-windows: PASS — wrangler.cmd/npx.cmd launch through a private temporary cmd.exe wrapper; percent arguments preserved; wrapper removed.');
