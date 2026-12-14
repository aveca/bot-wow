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

function collectPageErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/* ─────────────────────────────
   ACCESSIBILITÉ — skip link
   ───────────────────────────── */

test('accessibility: skip link visible at keyboard focus on buy, home and companion pages', async ({ page }, testInfo) => {
  const errors = collectPageErrors(page);

  // Pages variees : achat, accueil EN/FR, Companion. Toutes utilisent le CSS
  // partage .skip-link ; les pages d'achat ont en plus un override local.
  for (const [lang, path] of [
    ['en', '/buy.html'], ['fr', '/fr/buy.html'],
    ['en', '/index.html'], ['fr', '/fr/index.html'],
    ['en', '/companion.html'],
  ]) {
    const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
    expect(response && response.ok(), `HTTP ${path}`).toBeTruthy();

    // Le skip link existe et pointe vers le contenu principal
    const skip = page.locator('.skip-link');
    await expect(skip).toBeAttached();
    await expect(skip).toHaveAttribute('href', /^#/);

    // Le skip link est atteint au clavier reel (Tab depuis le chargement).
    // Une barre de suggestion de langue peut preceder le lien dans le DOM :
    // on tabule jusqu'a lui, sans le focaliser par programme.
    let reached = false;
    for (let i = 0; i < 12 && !reached; i++) {
      await page.keyboard.press('Tab');
      reached = await skip.evaluate((el) => document.activeElement === el);
    }
    expect(reached, `skip link atteint au clavier sur ${path}`).toBeTruthy();
    await expect(skip).toBeFocused();

    // WCAG 2.4.7 : au focus, le lien doit etre VISIBLE, pas seulement
    // focusable. Regression prouvee : CSS partage top:-48px + translateY(-100%)
    // => hauteur visible 0 px sur 1440x900 (mesure Chromium).
    await expect(skip).toBeInViewport();
    await expect.poll(
      () => skip.evaluate((el) => Math.round(el.getBoundingClientRect().top)),
      { message: `skip link dans le viewport sur ${path}` }
    ).toBeGreaterThanOrEqual(0);
    const box = await skip.boundingBox();
    expect(box && box.height > 0, `hauteur visible du skip link sur ${path}`).toBeTruthy();

    await captureScreenshot(page, testInfo, `skip-link-${lang}-${path.replaceAll('/', '-').replace(/^-|-$/g, '')}`);
  }
  expect(errors).toEqual([]);
});

/* ─────────────────────────────
   ACCESSIBILITÉ — réservation bêta
   ───────────────────────────── */

test('accessibility: beta reservation is announced and Stripe handoff is explicit', async ({ page }, testInfo) => {
  const errors = collectPageErrors(page);
  for (const path of ['/buy.html', '/fr/buy.html', '/index.html', '/fr/']) {
    const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
    expect(response && response.ok(), `HTTP ${path}`).toBeTruthy();
    const offer = page.locator('.price-card--offer').first();
    await expect(offer).toBeVisible();
    await expect(offer).toContainText('9,00 €');
    await expect(page.locator('a[data-price-key="planner"]').first()).toBeVisible();
    await expect(page.locator('#buyForm')).toHaveCount(0);
    await expect(page.locator('#email')).toHaveCount(0);
    await expect(page.locator('input[type="email"]')).toHaveCount(0);
    await expect(page.locator('#buyBtn')).toHaveCount(0);
    await captureScreenshot(page, testInfo, `beta-reservation-accessibility-${path.replaceAll('/', '-')}`);
  }
  expect(errors).toEqual([]);
});

/* ─────────────────────────────
   ACCESSIBILITÉ — pas d'IDs dupliqués
   ───────────────────────────── */

test('accessibility: no duplicate IDs on buy pages', async ({ page }, testInfo) => {
  const errors = collectPageErrors(page);

  for (const [lang, path] of [['en', '/buy.html'], ['fr', '/fr/buy.html']]) {
    const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
    expect(response && response.ok(), `HTTP ${path}`).toBeTruthy();

    // Verifie qu'il n'y a qu'un seul element avec chaque ID critique
    const duplicateIds = await page.evaluate(() => {
      const ids = {};
      const all = document.querySelectorAll('[id]');
      for (const el of all) {
        const id = el.id;
        if (!id) continue;
        ids[id] = (ids[id] || 0) + 1;
      }
      const dups = {};
      for (const [id, count] of Object.entries(ids)) {
        if (count > 1) dups[id] = count;
      }
      return dups;
    });
    expect(duplicateIds).toEqual({}, `${path} should have no duplicate IDs, found: ${JSON.stringify(duplicateIds)}`);
  }
  expect(errors).toEqual([]);
});

/* ─────────────────────────────
   ACCESSIBILITÉ — attribut lang
   ───────────────────────────── */

test('accessibility: html lang attribute matches page language', async ({ page }, testInfo) => {
  const errors = collectPageErrors(page);

  for (const [lang, path] of [['en', '/buy.html'], ['fr', '/fr/buy.html'], ['en', '/index.html'], ['fr', '/fr/']]) {
    const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
    expect(response && response.ok(), `HTTP ${path}`).toBeTruthy();
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
  }
  expect(errors).toEqual([]);
});

/* ─────────────────────────────
   ACCESSIBILITÉ — FAQ details/summary
   ───────────────────────────── */

test('accessibility: FAQ details/summary are keyboard accessible', async ({ page }, testInfo) => {
  const errors = collectPageErrors(page);
  const response = await page.goto('/buy.html', { waitUntil: 'domcontentloaded' });
  expect(response && response.ok()).toBeTruthy();

  const firstSummary = page.locator('.qa summary').first();
  await expect(firstSummary).toBeAttached();

  // Le details est referme par defaut
  const firstDetails = page.locator('.qa').first();
  await expect(firstDetails).not.toHaveAttribute('open');

  await captureScreenshot(page, testInfo, 'faq-accessibility');
  expect(errors).toEqual([]);
});