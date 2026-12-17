// QA visuelle ciblee : panneau de quetes de la demo (etats reellement declenches).
import { chromium } from '@playwright/test';

const base = 'http://127.0.0.1:8765';
const out = 'proofs/wow-gamify';
const browser = await chromium.launch();

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(base + '/demo.html');
const panel = page.locator('.panel--quests');
await panel.screenshot({ path: out + '/quests-initial.png' });

// Interactions reelles : mode exploration, 4 bancs, selection d'un banc.
await page.selectOption('#mode', 'exploration');
const ms = page.locator('#maxspots');
await ms.evaluate((el) => { el.value = '4'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.locator('#oasis g.node').first().locator('circle').last().dispatchEvent('click');
await page.waitForTimeout(500);
await panel.screenshot({ path: out + '/quests-after.png' });

// Troisieme mode + 6 bancs : fin de toutes les quetes.
await page.selectOption('#mode', 'prudent');
await page.selectOption('#mode', 'equilibre');
await ms.evaluate((el) => { el.value = '6'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(500);
await panel.screenshot({ path: out + '/quests-complete.png' });

// Verrou du metering : valeurs accessibles coherentes.
const meter = await page.locator('#questMeter').getAttribute('aria-valuenow');
console.log('aria-valuenow apres interactions :', meter);

// Mobile FR : lisibilite du panneau a 390 px.
const page2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page2.goto(base + '/fr/demo.html');
await page2.locator('.panel--quests').screenshot({ path: out + '/fr-quests-mobile.png' });

// Mascotte de l'accueil : element seul, desktop et mobile.
const page3 = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page3.goto(base + '/index.html');
await page3.locator('.mascot-showcase').screenshot({ path: out + '/home-mascot-desktop.png' });
const page4 = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page4.goto(base + '/index.html');
await page4.locator('.mascot-showcase').screenshot({ path: out + '/home-mascot-mobile.png' });

await browser.close();
console.log('captures OK');
