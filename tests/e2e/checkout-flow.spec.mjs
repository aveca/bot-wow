import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const artifactDir = path.join(process.cwd(), 'artifacts', 'ui');

async function captureScreenshot(page, testInfo, name) {
  fs.mkdirSync(artifactDir, { recursive: true });
  await page.screenshot({
    path: path.join(artifactDir, name + '-' + testInfo.project.name + '.png'),
    fullPage: true,
    animations: 'disabled'
  });
}

for (const [lang, route, reservationLabel] of [
  ['en', '/buy.html', 'beta reservation'],
  ['fr', '/fr/buy.html', 'réservation bêta'],
  ['home-en', '/', 'beta reservation'],
  ['home-fr', '/fr/', 'réservation bêta'],
]) {
  test('beta reservation: Stripe offer is visible without local email collection (' + lang + ')', async ({ page }, testInfo) => {
    const response = await page.goto(route, { waitUntil: 'domcontentloaded' });
    expect(response && response.ok(), route).toBeTruthy();
    await expect(page.locator('.price-card--offer').first()).toBeVisible();
    await expect(page.locator('body')).toContainText('9,00 €');
    await expect(page.locator('body')).toContainText('29,00 €');
    await expect(page.locator('a[data-price-key="planner"]').first()).toBeVisible();
    await expect(page.locator('#buyForm')).toHaveCount(0);
    await expect(page.locator('#buyBtn')).toHaveCount(0);
    await expect(page.locator('input[type="email"]')).toHaveCount(0);
    await captureScreenshot(page, testInfo, 'beta-reservation-' + lang);
  });
}

test('reservation page navigation never calls internal checkout', async ({ page }) => {
  const checkoutRequests = [];
  page.on('request', request => {
    if (request.url().includes('/api/checkout')) checkoutRequests.push(request.url());
  });
  const response = await page.goto('/buy.html', { waitUntil: 'domcontentloaded' });
  expect(response && response.ok()).toBeTruthy();
  await expect(page.locator('.price-card--offer')).toBeVisible();
  const statusLink = page.locator('a[data-cta-id="buy-status-primary"]');
  if (await statusLink.count()) await statusLink.click();
  expect(checkoutRequests).toEqual([]);
});

/* CORRECTION 2026-12-04 (mesure reelle, 8 viewports, mission P0 Factory V3) :
   l ancienne regle rendait `.mbar` visible EN PERMANENCE sous 760 px. Mesure au
   centre et au bord inferieur du CTA du hero : `elementFromPoint` renvoyait
   `div.mbar.is-on`, 62 px du bouton etaient donc incliquables. La regle est
   desormais unique desktop/mobile : la barre n apparait que lorsque le CTA du
   hero a quitte l ecran. Ce test verifie les DEUX etats, pas seulement l un. */
test('reservation: mobile sticky bar stays hidden while the hero CTA is on screen, then shows the price and delivery terms', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [lang, route, label] of [['en', '/buy.html', 'beta reservation'], ['fr', '/fr/buy.html', 'réservation bêta']]) {
    const response = await page.goto(route, { waitUntil: 'domcontentloaded' });
    expect(response && response.ok(), route).toBeTruthy();
    const mbar = page.locator('.mbar');
    // 1. au repos le CTA du hero est a l ecran : la barre doit etre masquee,
    //    sinon elle le recouvre et il devient incliquable.
    await expect(page.locator('.hero__cta').first()).toBeVisible();
    await expect(mbar).toBeHidden();
    // 2. le contenu reste honnete (prix reel + conditions), meme masque.
    await expect(mbar).toContainText('9,00 €');
    await expect(mbar).toContainText(/Planner/i);
    // 3. une fois le CTA du hero HORS ecran, la barre revient au dessus du
    //    contenu (defilement explicite : le CTA doit etre entierement sorti,
    //    sinon aucun etat intermediaire n est verifiable).
    await page.evaluate(() => {
      const cta = document.querySelector('.hero__cta');
      if (!cta) return;
      const r = cta.getBoundingClientRect();
      window.scrollBy({ top: r.bottom + 24, behavior: 'instant' });
    });
    // 3b. CORRECTION 2026-12-29 : sur /buy, ce defilement amene les cartes
    //     tarifaires a l'ecran ; la barre doit rester masquee tant qu'une
    //     zone d'achat (.price-wrap/.pay-link) est visible, sinon elle
    //     recouvre le bouton de paiement Studio (constat visiteur desktop).
    await expect(page.locator('.price-wrap').first()).toBeVisible();
    await expect(mbar).toBeHidden();
    // 3c. hors hero ET hors zone d'achat (bas de page), la barre revient.
    await page.evaluate(() => {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    });
    await expect(mbar).toBeVisible();
    await expect(mbar).toContainText('9,00 €');
    await expect(mbar).toContainText(/Planner/i);
    await captureScreenshot(page, testInfo, 'mobile-status-' + lang);
  }
});

test('reservation: desktop sticky bar remains attached', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const response = await page.goto('/buy.html', { waitUntil: 'domcontentloaded' });
  expect(response && response.ok()).toBeTruthy();
  await expect(page.locator('.mbar')).toBeAttached();
  await expect(page.locator('.mbar')).toContainText('9,00 €');
  await expect(page.locator('.mbar')).toContainText(/Planner/i);
  await captureScreenshot(page, testInfo, 'desktop-status');
});
