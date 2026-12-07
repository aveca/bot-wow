/**
 * fish-without-a-bot.spec.mjs â€” non-rÃ©gression de la page
 * guides/fish-without-a-bot/ (crÃ©ee le 2026-12-07, cycle de croissance 4).
 *
 * POURQUOI CE TEST
 *   La page couvre une intention de recherche que le dÃ©pÃ´t ne couvrait pas
 *   (Â« pÃªcher dans WoW sans bot Â») : mesure AVANT le 2026-12-07, GET
 *   /guides/fish-without-a-bot/ renvoyait 404 aux trois viewports (375x812,
 *   390x844, 1440x900), aucun contenu, aucune mesure. Le risque de rÃ©gression
 *   n'est donc pas le contenu mais les trois acquis des cycles prÃ©cÃ©dents,
 *   mesurÃ©s un par un sur le guide planner :
 *     1. page instrumentÃ©e (analytics.js + favicon + CTA trackÃ©s) â€” sans Ã§a,
 *        la page naÃ®t aveugle et impossible Ã  mesurer (cycle 1) ;
 *     2. sommaire dont chaque ancre atterrit rÃ©ellement (cycle 2) ;
 *     3. CTA de proximitÃ© AVANT les 3/4 de la page (cycle 3), avec des ids
 *        distincts par bloc (analytics.js dÃ©duplique par event|page|cta).
 *   La page naÃ®t aussi avec son lien entrant depuis le guide (l'exigence de
 *   tests/internal-linking-coverage.test.mjs) et son entrÃ©e sitemap
 *   (tests/sitemap-coverage.test.mjs) â€” contrÃ´lÃ©s par les tests statiques.
 *
 * MÃ‰THODE (identitÃ© avec guide-instrumentation.spec.mjs) : vrais clics, jamais
 * d'interception du mÃ©canisme vÃ©rifiÃ© ; endpoint /api/track stubÃ© en 202 pour
 * captter la charge rÃ©elle ; pageerror (et non console) pour les exceptions JS.
 */
import { test, expect } from '@playwright/test';

const GUIDE = '/guides/fish-without-a-bot/';

test.describe('guides/fish-without-a-bot â€” page de croissance', () => {
  test('guide: loads 200, carries favicon, analytics.js and og:image', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    const response = await page.goto(GUIDE, { waitUntil: 'domcontentloaded' });
    expect(response && response.status(), 'la page doit rÃ©pondre 200 (404 avant crÃ©ation)').toBe(200);

    await expect(page.locator('link[rel="icon"]')).toHaveCount(1);
    await expect(page.locator('script[src*="analytics.js"]')).toHaveCount(1);

    // AperÃ§u de partage complet : la page porte og:title/og:description/og:url,
    // donc tests/guide-share-preview.test.mjs exige un og:image. MÃªme asset que
    // les 16 pages qui le portent dÃ©jÃ  (une URL relative serait ignorÃ©e).
    await expect(page.locator('meta[property="og:image"][content="https://bot-wow.com/assets/pixel/og-botwow.png"]')).toHaveCount(1);
    await expect(page.locator('meta[property="og:image:width"][content="1200"]')).toHaveCount(1);
    await expect(page.locator('meta[property="og:image:height"][content="630"]')).toHaveCount(1);
    await expect(page.locator('meta[name="twitter:card"][content="summary_large_image"]')).toHaveCount(1);

    expect(pageErrors, 'aucune exception JS non rattrapÃ©e').toHaveLength(0);
  });

  test('guide: table of contents links land on their real sections', async ({ page }) => {
    // 8 entrÃ©es, des ancres rÃ©elles : link-check.test.mjs refuse une ancre
    // absente, et ici on vÃ©rifie en plus l'atterrissage visible (cycle 2).
    await page.goto(GUIDE, { waitUntil: 'domcontentloaded' });

    const toc = page.locator('nav.toc');
    await expect(toc).toBeVisible();
    const entrees = await toc.locator('a[href^="#"]').evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    expect(entrees.length).toBe(8);

    for (const cible of entrees) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      // Clic rÃ©el : pas de preventDefault ici, contrairement aux CTA
      // sortants (qui quitteraient la page).
      await toc.locator(`a[href="${cible}"]`).click();
      await expect.poll(() => page.evaluate(() => window.location.hash), { timeout: 5000 }).toBe(cible);
      // La page utilise scroll-behavior:smooth : le hash change avant la fin
      // du dÃ©filement. On attend la position STABLE de la section visÃ©e.
      await expect.poll(() => page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return b.top >= 0 && b.top < window.innerHeight;
      }, cible), { timeout: 8000, message: cible + ' : la section visÃ©e doit atterir dans le viewport' }).toBe(true);
      const existe = await page.evaluate((sel) => !!document.querySelector(sel), cible);
      expect(existe, cible + ' : la section ancrÃ©e doit exister').toBe(true);
    }
  });

  test('guide: the five CTAs are marked cta_click with distinct ids', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto(GUIDE, { waitUntil: 'domcontentloaded' });
    const ctas = page.locator('[data-track="cta_click"]');
    await expect(ctas).toHaveCount(5);
    const ids = await ctas.evaluateAll((els) => els.map((el) => el.getAttribute('data-cta-id')));
    // Ordre du document : le bloc intermÃ©diaire (cycle 3, aprÃ¨s les quatre
    // moves) prÃ©cÃ¨de le bloc du bas. Ids distincts : analytics.js dÃ©duplique
    // par event|page|cta, deux moments d'entonnoir ne peuvent pas partager
    // un id sans Ãªtre comptÃ©s comme un seul.
    expect(ids).toEqual(['nobot-demo-steps', 'nobot-companion-steps', 'nobot-demo', 'nobot-companion', 'nobot-product']);

    // Chaque CTA reste dans une cible tactile de 44px minimum (lecon du
    // correctif du pied de page 2026-12-02) : tap-targets.spec.mjs balaie
    // dÃ©jÃ  toutes les pages du build, ce test verrouille en plus la page
    // qui vient d'Ãªtre crÃ©Ã©.
    for (const id of ids) {
      const box = await page.locator(`[data-cta-id="${id}"]`).boundingBox();
      expect(box, id + ' : CTA visible').not.toBeNull();
      expect(box.height, id + ' : CTA >= 44px de haut').toBeGreaterThanOrEqual(44);
    }

    expect(pageErrors, 'aucune exception JS non rattrapÃ©e').toHaveLength(0);
  });

  test('guide: emits a real page_view then one cta_click per button', async ({ page }) => {
    const events = [];
    // Endpoint de mesure : sur le serveur statique de test, /api/track rǸpond
    // 404. On le stub en 202 pour capturer la charge rǸelle envoyǸe (mǦme
    // mǸthode que guide-instrumentation.spec.mjs).
    await page.route('**/api/track', async (route) => {
      events.push(route.request().postDataJSON());
      await route.fulfill({
        status: 202,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, stored: true })
      });
    });

    await page.goto(GUIDE, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => events.some((item) => item.event === 'page_view')).toBeTruthy();

    // Les cinq CTA pointent hors du guide : on neutralise la navigation
    // SANS toucher a la mesure (mǦme mǸthode que commercial-reset.spec.mjs).
    for (const id of ['nobot-demo-steps', 'nobot-companion-steps', 'nobot-demo', 'nobot-companion', 'nobot-product']) {
      const cta = page.locator(`[data-cta-id="${id}"]`);
      await cta.evaluate((el) => el.addEventListener('click', (ev) => ev.preventDefault(), { once: true }));
      await cta.click();
      await expect.poll(() => events.some((item) => item.event === 'cta_click' && item.props && item.props.cta === id)).toBeTruthy();
    }

    const pageView = events.find((item) => item.event === 'page_view');
    expect(pageView).toMatchObject({ v: 1, lang: 'en' });
    expect(pageView.page.replace(/\/$/, '')).toBe(GUIDE.replace(/\/$/, ''));

    for (const item of events) {
      expect(item.props || {}).not.toHaveProperty('email');
      expect(item.props || {}).not.toHaveProperty('message');
      expect(item.props || {}).not.toHaveProperty('name');
    }
  });
});
