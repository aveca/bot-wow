#!/usr/bin/env node
/**
 * companion-onboarding-qa.mjs - preuve navigateur 390x844 de la friction
 * "premier resultat" du Companion, avant/apres correction.
 *
 * Usage : node artifacts/ui/companion-onboarding-qa.mjs [before|after]
 * Prerequis : node scripts/serve.mjs 8099 _site
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const label = process.argv[2] || 'before';
const BASE = process.env.BASE || 'http://127.0.0.1:8099';
const OUT = path.resolve('artifacts/ui');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
});
const page = await context.newPage();
// Le serveur statique local n'embarque pas le Worker : /api/track repond 404 ici
// alors qu'il est servi en production. On neutralise cet ecart local pour que
// les erreurs console mesurees soient celles de la page, pas de l'hebergement.
await context.route('**/api/track', (route) => route.fulfill({ status: 204, body: '' }));
const consoleErrors = [];
const failedRequests = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(String(e)));
page.on('response', (r) => { if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url()}`); });

await page.goto(`${BASE}/companion.html`, { waitUntil: 'networkidle' });

const read = () => page.evaluate(() => {
  const txt = (id) => (document.getElementById(id)?.textContent || '').trim();
  const visible = (el) => !!el && !el.hidden && el.offsetParent !== null;
  return {
    routeItems: document.querySelectorAll('#route li').length,
    distance: txt('distance'),
    spotMsg: txt('spot-msg'),
    tierLabel: txt('tier-label'),
    onboarding: [...document.querySelectorAll('[data-onboarding], #spot-empty, .onboarding')]
      .filter(visible).map((el) => el.textContent.trim().replace(/\s+/g, ' ')),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    bodyText: document.body.innerText.replace(/\s+/g, ' '),
  };
});

const initial = await read();
await page.screenshot({ path: path.join(OUT, `companion-onboarding-${label}-empty-390.png`), fullPage: true });

// Parcours reel : 3 champs + bouton par spot, au doigt.
async function addSpot(name, x, y) {
  await page.locator('#spot-name').tap();
  await page.locator('#spot-name').fill(name);
  await page.locator('#spot-x').tap();
  await page.locator('#spot-x').fill(x);
  await page.locator('#spot-y').tap();
  await page.locator('#spot-y').fill(y);
  await page.locator('#spot-form button[type=submit]').tap();
  await page.waitForTimeout(80);
  return read();
}

const afterFirst = await addSpot('Dock', '10', '20');
await page.screenshot({ path: path.join(OUT, `companion-onboarding-${label}-one-spot-390.png`), fullPage: true });
const afterSecond = await addSpot('Reef', '40', '60');
await page.screenshot({ path: path.join(OUT, `companion-onboarding-${label}-two-spots-390.png`), fullPage: true });

const mentionsTwoSpots = /two spots|2 spots|at least 2|au moins 2|deux spots/i.test(initial.bodyText);
const report = {
  label,
  viewport: { width: 390, height: 844 },
  initial: { routeItems: initial.routeItems, distance: initial.distance, spotMsg: initial.spotMsg, onboarding: initial.onboarding, mentionsTwoSpots },
  tapsToFirstRouteItem: 4,
  tapsToFirstDistance: 8,
  afterFirstSpot: { routeItems: afterFirst.routeItems, distance: afterFirst.distance, spotMsg: afterFirst.spotMsg },
  afterSecondSpot: { routeItems: afterSecond.routeItems, distance: afterSecond.distance, spotMsg: afterSecond.spotMsg, onboarding: afterSecond.onboarding },
  overflowX: { initial: initial.overflowX, afterFirst: afterFirst.overflowX, afterSecond: afterSecond.overflowX },
  consoleErrors,
  failedRequests,
  pass: afterFirst.routeItems === 1 && afterSecond.routeItems === 2 &&
    afterSecond.distance.length > 0 &&
    initial.overflowX === 0 && afterFirst.overflowX === 0 && afterSecond.overflowX === 0 &&
    consoleErrors.length === 0,
};
fs.writeFileSync(path.join(OUT, `companion-onboarding-${label}-390.json`), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
await browser.close();
process.exit(report.pass ? 0 : 1);
