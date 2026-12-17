// QA du parcours de conversion : intercepte les envois RÉELS vers /api/track
// (sendBeacon et fetch) et verifie chaque evenement, sans doublon.
import { chromium } from '@playwright/test';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

const sent = [];
await page.route('**/api/track', async (route) => {
  try { sent.push(JSON.parse(route.request().postData())); } catch { /* corps illisible */ }
  await route.fulfill({ status: 204, body: '' });
});
// sendBeacon ne passe pas par page.route : on le capture dans la page.
await page.addInitScript(() => {
  window.__beacons = [];
  const orig = navigator.sendBeacon && navigator.sendBeacon.bind(navigator);
  if (orig) {
    navigator.sendBeacon = (url, blob) => {
      try { blob.text().then((t) => window.__beacons.push(JSON.parse(t))); } catch (e) { /* noop */ }
      return orig(url, blob);
    };
  }
});

await page.goto('http://127.0.0.1:8765/demo.html');
await page.selectOption('#mode', 'exploration');
await page.selectOption('#mode', 'prudent');
await page.locator('#maxspots').evaluate((el) => { el.value = '4'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.locator('#oasis g.node').first().locator('circle').last().dispatchEvent('click');
await page.waitForTimeout(500);

const beacons = await page.evaluate(() => window.__beacons);
const all = sent; // page.route capture fetch ET sendBeacon : compter aussi les beacons doublerait
const summary = all.map((e) => e.event + (e.props && e.props.step ? ':' + e.props.step : '') + (e.props && e.props.mode ? ':' + e.props.mode : ''));
const counts = summary.reduce((acc, s) => { acc[s] = (acc[s] || 0) + 1; return acc; }, {});
console.log('evenements recus par /api/track :', JSON.stringify(counts, null, 2));
const dupes = Object.entries(counts).filter(([, n]) => n > 1);
console.log(dupes.length ? 'DOUBLONS: ' + JSON.stringify(dupes) : 'aucun doublon');
const sensitive = all.some((e) => JSON.stringify(e).match(/email|@|session_id/i));
console.log(sensitive ? 'DONNEE SENSIBLE PRESENTE' : 'aucune donnee personnelle dans les evenements');
await browser.close();
