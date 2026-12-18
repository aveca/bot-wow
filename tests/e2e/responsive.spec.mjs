import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const artifactDir = path.join(process.cwd(), 'artifacts', 'ui');

function collectPageErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

async function captureScreenshot(page, testInfo, name) {
  fs.mkdirSync(artifactDir, { recursive: true });
  await page.screenshot({
    path: path.join(artifactDir, name + '-' + testInfo.project.name + '.png'),
    fullPage: true,
    animations: 'disabled'
  });
}

async function expectNoHorizontalOverflow(page) {
  const dimensions = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth
  }));
  expect(dimensions.documentWidth).toBeLessThanOrEqual(dimensions.viewportWidth + 1);
}

/* ─────────────────────────────
   RESPONSIVE — viewports
   ───────────────────────────── */

const viewports = [
  { name: 'mobile', width: 390, height: 844, isMobile: true },
  { name: 'iphone-se', width: 375, height: 667, isMobile: true },
  { name: 'ipad', width: 768, height: 1024, isMobile: false },
  { name: 'desktop', width: 1440, height: 900, isMobile: false },
  { name: 'desktop-wide', width: 1920, height: 1080, isMobile: false },
];

for (const vp of viewports) {
  test(`responsive: buy.html renders without horizontal overflow on ${vp.name}`, async ({ page }, testInfo) => {
    const errors = collectPageErrors(page);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const response = await page.goto('/buy.html', { waitUntil: 'domcontentloaded' });
    expect(response && response.ok()).toBeTruthy();

    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.price-card--offer')).toBeVisible();
    await expect(page.locator('#buyForm')).toHaveCount(0);
    await expect(page.locator('#buyBtn')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);

    await captureScreenshot(page, testInfo, `responsive-buy-${vp.name}`);
    expect(errors).toEqual([]);
  });

  test(`responsive: fr/buy.html renders without horizontal overflow on ${vp.name}`, async ({ page }, testInfo) => {
    const errors = collectPageErrors(page);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const response = await page.goto('/fr/buy.html', { waitUntil: 'domcontentloaded' });
    expect(response && response.ok()).toBeTruthy();

    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.price-card--offer')).toBeVisible();
    await expect(page.locator('#buyForm')).toHaveCount(0);
    await expect(page.locator('#buyBtn')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);

    await captureScreenshot(page, testInfo, `responsive-buy-fr-${vp.name}`);
    expect(errors).toEqual([]);
  });

  test(`responsive: index.html renders without horizontal overflow on ${vp.name}`, async ({ page }, testInfo) => {
    const errors = collectPageErrors(page);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const response = await page.goto('/', { waitUntil: 'domcontentloaded' });
    expect(response && response.ok()).toBeTruthy();

    await expect(page.locator('h1')).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await captureScreenshot(page, testInfo, `responsive-index-${vp.name}`);
    expect(errors).toEqual([]);
  });
}

/* 320 px n'est pas dans la matrice ci-dessus : la table comparative de
   l'accueil y depassait le document (right=341 mesure, contenu coupe par
   body{overflow-x:hidden}). Le conteneur .cmptable-wrap defile desormais
   horizontalement au lieu d'elargir la page. */
test('responsive: index.html does not overflow at 320px (comparison table)', async ({ page }) => {
  const errors = collectPageErrors(page);
  await page.setViewportSize({ width: 320, height: 568 });
  const response = await page.goto('/', { waitUntil: 'domcontentloaded' });
  expect(response && response.ok()).toBeTruthy();

  // La webfont Sora est plus large que la police de secours : mesurer une
  // fois les polices chargees, sinon le defaut peut passer inapercu.
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('.cmptable')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

/* ─────────────────────────────
   RESPONSIVE — aperçu de tournée du hero (accueil).
   La preuve interactive du premier écran doit être VISIBLE SANS DÉFILEMENT :
   la carte de tournée (4 spots reliés, distance calculée depuis
   assets/demo-map.json par assets/route-planner.js) doit tenir entièrement
   dans le viewport des deux projets. Couvert en EN et FR ; les 6 autres
   langues sont mesurées dans le rapport de mission.
   ───────────────────────────── */

const homeTourCases = [
  { path: '/', simulated: /simulated data/i },
  { path: '/fr/', simulated: /simulées/i },
];

for (const home of homeTourCases) {
  test(`responsive: ${home.path} hero tour preview is visible without scrolling`, async ({ page }) => {
    const errors = collectPageErrors(page);
    const response = await page.goto(home.path, { waitUntil: 'domcontentloaded' });
    expect(response && response.ok()).toBeTruthy();
    await page.evaluate(() => document.fonts.ready);

    const card = page.locator('[data-aha-preview]');
    await expect(card).toBeVisible();
    // Libellé honnête : données simulées, jamais une session de jeu.
    await expect(card.locator('.hero-tour__tag')).toHaveText(home.simulated);

    // La tournée vient des données simulées existantes : 4 spots, 3 trajets.
    await expect(card.locator('.tour-node')).toHaveCount(4);
    await expect(card.locator('.tour-leg')).toHaveCount(3);
    const distance = Number(await card.locator('[data-tour-distance]').textContent());
    expect(distance).toBeGreaterThan(0);

    // Preuve visible sans défilement : la carte est entièrement dans le viewport.
    const box = await card.boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);

    await expectNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  });
}

/* ─────────────────────────────
   RESPONSIVE — accueils localises a 320 px.
   Le hero gardait des CTA en white-space:nowrap : leur largeur min-content
   (jusqu'a 349 px mesuree sur /pl/) elargissait .hero__wrapper au-dela du
   viewport, puis .hero{overflow:hidden} coupait chaque ligne sans scroll
   possible. Comme body est en overflow-x:hidden, documentElement.scrollWidth
   restait a 320 : expectNoHorizontalOverflow seul ne pouvait pas voir le
   defaut. On mesure donc chaque element du hero, en ignorant uniquement le
   contenu d'un conteneur qui defile volontairement.
   ───────────────────────────── */

const localizedHomepages = ['/de/', '/es/', '/fr/', '/it/', '/pl/', '/pt-br/', '/ru/'];

async function clippedElementsIn(page, rootSelector) {
  return page.evaluate((rootSelector) => {
    const root = document.querySelector(rootSelector);
    const viewportWidth = document.documentElement.clientWidth;
    const clipped = [];
    for (const el of root.querySelectorAll('*')) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      if (rect.right <= viewportWidth + 1 && rect.left >= -1) continue;
      let ancestor = el.parentElement;
      let scrollable = false;
      while (ancestor && ancestor !== document.body) {
        const overflowX = getComputedStyle(ancestor).overflowX;
        if (overflowX === 'auto' || overflowX === 'scroll') { scrollable = true; break; }
        ancestor = ancestor.parentElement;
      }
      if (scrollable) continue;
      const cls = el.getAttribute('class');
      clipped.push({
        el: el.tagName.toLowerCase() + (cls ? '.' + cls.trim().split(/\s+/).join('.') : ''),
        left: Math.round(rect.left),
        right: Math.round(rect.right)
      });
    }
    return clipped;
  }, rootSelector);
}

for (const path of localizedHomepages) {
  test(`responsive: ${path} hero content fits at 320px`, async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.setViewportSize({ width: 320, height: 568 });
    const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
    expect(response && response.ok()).toBeTruthy();

    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.pixel-hero h1')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    expect(await clippedElementsIn(page, '.pixel-hero')).toEqual([]);
    expect(errors).toEqual([]);
  });
}

/* ─────────────────────────────
   RESPONSIVE — mobile navigation
   ───────────────────────────── */

test('responsive: mobile nav hides nav-links and shows lang switcher', async ({ page }, testInfo) => {
  const errors = collectPageErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.goto('/buy.html', { waitUntil: 'domcontentloaded' });
  expect(response && response.ok()).toBeTruthy();

  // Sur mobile, les liens de nav sont caches (CSS @media max-width:900px)
  const navLinks = page.locator('.nav-links');
  await expect(navLinks).toBeHidden();

  // Le switcher de langue reste accessible : selecteur compact, liens reels
  // conserves dans le DOM et affiches a l'ouverture.
  const summary = page.locator('.lang-menu summary');
  await expect(summary).toBeVisible();
  await expect(page.locator('.langs')).toBeHidden();
  await summary.click();
  await expect(page.locator('.langs')).toBeVisible();

  await captureScreenshot(page, testInfo, 'responsive-mobile-nav');
  expect(errors).toEqual([]);
});

/* ─────────────────────────────
   LANG MENU OVERFLOW
   Mesure : à 320 px, .langs (colonne, max-height:70vh, overflow:auto)
   héritait de .langs{flex-wrap:wrap;justify-content:flex-end} (≤900 px) :
   le 8e lien (PL) était rejeté dans une 2e colonne, d'où un scrollWidth
   interne de 94 px pour un clientWidth de 61 px, et un lien à right=332
   hors viewport. À 390 px, aucun débordement n'était visible.
   ───────────────────────────── */

const langMenuViewports = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'narrow', width: 320, height: 568 },
];

for (const vp of langMenuViewports) {
  test(`responsive: mobile language menu fits without horizontal overflow on ${vp.name}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const response = await page.goto('/buy.html', { waitUntil: 'domcontentloaded' });
    expect(response && response.ok()).toBeTruthy();
    await page.evaluate(() => document.fonts.ready);

    const summary = page.locator('.lang-menu summary');
    await expect(summary).toBeVisible();
    // Menu compact mobile livré en #322 : cible tactile de 44 px.
    expect((await summary.boundingBox()).height).toBeGreaterThanOrEqual(44);

    await summary.click();
    const langs = page.locator('.langs');
    await expect(langs).toBeVisible();
    // Les 8 langues réelles sont conservées.
    await expect(langs.locator('a')).toHaveCount(8);

    const metrics = await langs.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const links = [...el.querySelectorAll('a')].map((a) => {
        const r = a.getBoundingClientRect();
        return { right: r.right, height: r.height };
      });
      const first = el.querySelector('a').getBoundingClientRect();
      el.scrollTop = el.scrollHeight;
      const last = [...el.querySelectorAll('a')].at(-1).getBoundingClientRect();
      el.scrollTop = 0;
      return {
        clientWidth: el.clientWidth,
        scrollWidth: el.scrollWidth,
        menuRight: rect.right,
        viewportWidth,
        links,
        firstReachable: first.top >= rect.top - 1,
        lastReachable: last.bottom <= rect.bottom + 1
      };
    });

    // Preuve négative du défaut : avant correctif, scrollWidth=94 > clientWidth=61
    // et le lien PL sortait à right≈332 > 320.
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
    expect(metrics.menuRight).toBeLessThanOrEqual(metrics.viewportWidth + 1);
    for (const link of metrics.links) {
      expect(link.height).toBeGreaterThanOrEqual(44);
      expect(link.right).toBeLessThanOrEqual(metrics.viewportWidth + 1);
    }
    // Le menu reste utilisable : premier et dernier lien atteignables.
    expect(metrics.firstReachable).toBe(true);
    expect(metrics.lastReachable).toBe(true);
  });
}

/* "Tabellenkalkulation" en h2 à 28 px : 288,9 px dans une boîte de 254 px,
   sans coupure possible → documentElement.scrollWidth = 322 à 320 px. */
test('responsive: de/product.html has no horizontal overflow at 320px', async ({ page }) => {
  const errors = collectPageErrors(page);
  await page.setViewportSize({ width: 320, height: 568 });
  const response = await page.goto('/de/product.html', { waitUntil: 'domcontentloaded' });
  expect(response && response.ok()).toBeTruthy();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('h1')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

/* ─────────────────────────────
   RESPONSIVE — price card
   ───────────────────────────── */

test('responsive: beta reservation price card is visible on all viewports', async ({ page }, testInfo) => {
  const errors = collectPageErrors(page);

  for (const vp of viewports.slice(0, 3)) { // mobile, iphone-se, ipad
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const response = await page.goto('/buy.html', { waitUntil: 'domcontentloaded' });
    expect(response && response.ok()).toBeTruthy();

    await expect(page.locator('.price-card--offer').first()).toBeVisible();
    await expect(page.locator('.price-card--offer').first()).toContainText('9,00 €');
    await expect(page.locator('a[data-price-key="planner"]').first()).toBeVisible();
    await expect(page.locator('#buyForm')).toHaveCount(0);
    await expect(page.locator('#buyBtn')).toHaveCount(0);
    await expect(page.locator('input[type="email"]')).toHaveCount(0);

    await captureScreenshot(page, testInfo, `responsive-blocked-${vp.name}`);
  }
  expect(errors).toEqual([]);
});

/* ─────────────────────────────
   P0.56 — Responsive coverage for the secondary EN/FR routes.
   Mission viewports: 320 · 375 · 391 · 430 · 768 · 1280.
   Each secondary route must render without horizontal overflow and expose a
   neutral purchase-status link — never an immediate-purchase CTA.
   ───────────────────────────── */

const p056Viewports = [
  { name: '320', width: 320, height: 568 },
  { name: '375', width: 375, height: 667 },
  { name: '391', width: 391, height: 844 },
  { name: '430', width: 430, height: 932 },
  { name: '768', width: 768, height: 1024 },
  { name: '1280', width: 1280, height: 800 },
];

const p056Routes = [
  // URLs réellement servies (sans extension) : le site répond en 308 depuis
  // la forme .html, les liens publiés pointent donc directement sur /buy.
  { path: '/demo.html', statusHref: './buy', lang: 'en' },
  { path: '/fr/demo.html', statusHref: './buy', lang: 'fr' },
  { path: '/features.html', statusHref: './buy', lang: 'en' },
  { path: '/fr/features.html', statusHref: './buy', lang: 'fr' },
  { path: '/fishing.html', statusHref: './buy', lang: 'en' },
  { path: '/fr/fishing.html', statusHref: './buy', lang: 'fr' },
  { path: '/faq.html', statusHref: './buy', lang: 'en' },
  { path: '/fr/faq.html', statusHref: './buy', lang: 'fr' },
  { path: '/getting-started.html', statusHref: './buy', lang: 'en' },
  { path: '/fr/getting-started.html', statusHref: './buy', lang: 'fr' },
  { path: '/compatibility.html', statusHref: './buy', lang: 'en' },
  { path: '/fr/compatibility.html', statusHref: './buy', lang: 'fr' },
  { path: '/roadmap.html', statusHref: './buy', lang: 'en' },
  { path: '/fr/roadmap.html', statusHref: './buy', lang: 'fr' },
  { path: '/success.html', statusHref: './buy', lang: 'en' },
  { path: '/fr/success.html', statusHref: './buy', lang: 'fr' },
  { path: '/cancel.html', statusHref: './buy', lang: 'en' },
  { path: '/fr/cancel.html', statusHref: './buy', lang: 'fr' },
  { path: '/docs/install.html', statusHref: '../buy', lang: 'en' },
  { path: '/docs/fr/install.html', statusHref: '../../fr/buy', lang: 'fr' },
  { path: '/docs/license.html', statusHref: '../buy', lang: 'en' },
  { path: '/docs/fr/license.html', statusHref: '../../fr/buy', lang: 'fr' },
  { path: '/docs/index.html', statusHref: '../buy', lang: 'en' },
  { path: '/docs/fr/index.html', statusHref: '../../fr/buy', lang: 'fr' },
];

const p056StaleCta = /Buy — €20\.00|Acheter — 20,00 €|Get the lifetime licence|Prendre la licence à vie|Buy licence|Acheter la licence/i;

for (const route of p056Routes) {
  for (const vp of p056Viewports) {
    test(`responsive: ${route.path} is honest and overflow-free at ${vp.width}px`, async ({ page }, testInfo) => {
      const errors = collectPageErrors(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const response = await page.goto(route.path, { waitUntil: 'domcontentloaded' });
      expect(response && response.ok()).toBeTruthy();

      await expect(page.locator('h1')).toBeVisible();
      await expectNoHorizontalOverflow(page);

      // Aucun CTA d'achat immédiat résiduel sur la page servie.
      const html = await page.content();
      expect(p056StaleCta.test(html), `stale purchase CTA on ${route.path}`).toBe(false);

      // Un lien de statut valide est disponible dans la page.
      const statusLinks = page.locator(`a[href="${route.statusHref}"]`);
      expect(await statusLinks.count(), `no purchase-status link on ${route.path}`).toBeGreaterThan(0);

      await captureScreenshot(page, testInfo, `p056-${route.path.replace(/[/.]/g, '-')}-${vp.width}w`);
      expect(errors).toEqual([]);
    });
  }
}

/* ─────────────────────────────
   P0.56 — Deterministic narrow-viewport guard (no webfont).
   The webfont Sora is loaded from Google Fonts. Until it arrives — or when
   the request is blocked — the browser lays the page out with the system
   fallback, whose glyphs are wider. On Linux CI runners this made the
   word "Documentation" (332px at 40px) wider than the 286px of usable
   width at 320px, so the document scrolled horizontally and this suite
   failed on a defect no local run could reproduce.

   Blocking the webfont makes that state deterministic everywhere: the
   layout must not overflow with the FALLBACK font either.
   ───────────────────────────── */

for (const route of p056Routes) {
  test(`responsive: ${route.path} does not overflow at 320px without the webfont`, async ({ page }) => {
    await page.route('**://fonts.googleapis.com/**', route => route.abort());
    await page.route('**://fonts.gstatic.com/**', route => route.abort());
    await page.setViewportSize({ width: 320, height: 568 });
    const response = await page.goto(route.path, { waitUntil: 'domcontentloaded' });
    expect(response && response.ok()).toBeTruthy();

    await expect(page.locator('h1')).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
}