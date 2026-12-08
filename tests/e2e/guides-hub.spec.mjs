/**
 * guides-hub.spec.mjs — non-régression du hub guides/ (créé le 2026-12-07,
 * mission OPENCODE-BOTWOW-WOW-EXPERIENCE-20261207, cycle 1).
 *
 * POURQUOI CE TEST
 *   DÉFAUT MESURÉ AU NAVIGATEUR RÉEL, EN LECTURE SEULE, SUR
 *   https://bot-wow.com/ le 2026-12-07 : GET /guides/ renvoyait 404 aux
 *   quatre viewports (360x780, 390x844, 430x932, 1440x900) — la section
 *   « guides » n'avait aucune page d'index, et la page 404 servie sur ce
 *   chemin était non stylée (fond transparent : 404.html référence ses
 *   feuilles par chemin relatif, donc /guides/assets/site.css renvoie 404).
 *   Les deux guides publiés n'avaient aucun hub et n'étaient liés par aucune
 *   page du site hors le guide lui-même.
 *   Les acquis verrouillés ici, un par un :
 *     1. hub instrumenté dès la naissance (analytics.js + favicon + CTA
 *        trackés) — leçon du cycle 1 de la mission précédente : une page
 *        sans mesure naît aveugle ;
 *     2. aperçu de partage complet (og:image sur le même asset que les
 *        pages qui le portent déjà) — tests/guide-share-preview.test.mjs ;
 *     3. liens entrants RéELS depuis les deux guides (exigence de
 *        tests/internal-linking-coverage.test.mjs) : un CTA par guide, par
 *        vrai clic, avec la page cible en 200 ;
 *     4. entrée sitemap dédiée — contrôlée par les tests statiques
 *        (tests/sitemap-coverage.test.mjs, tests/site-artifact.test.mjs).
 *
 * MÉTHODE (identité avec fish-without-a-bot.spec.mjs) : vrais clics, jamais
 * d'interception du mécanisme vérifié ; endpoint /api/track stubé en 202 pour
 * capturer la charge réelle ; pageerror (et non console) pour les exceptions JS.
 */
import { test, expect } from '@playwright/test';

const HUB = '/guides/';

test.describe('guides/ — hub de section (404 mesuré avant création)', () => {
  test('hub: loads 200, carries favicon, analytics.js and og:image', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    const response = await page.goto(HUB, { waitUntil: 'domcontentloaded' });
    expect(response && response.status(), 'le hub doit répondre 200 (404 avant création)').toBe(200);

    await expect(page.locator('link[rel="icon"]')).toHaveCount(1);
    await expect(page.locator('script[src*="analytics.js"]')).toHaveCount(1);

    // Aperçu de partage : même asset 1200x630 que les pages qui le portent déjà.
    await expect(page.locator('meta[property="og:image"][content="https://bot-wow.com/assets/pixel/og-botwow.png"]')).toHaveCount(1);
    await expect(page.locator('meta[property="og:image:width"][content="1200"]')).toHaveCount(1);
    await expect(page.locator('meta[property="og:image:height"][content="630"]')).toHaveCount(1);
    await expect(page.locator('meta[name="twitter:card"][content="summary_large_image"]')).toHaveCount(1);

    // Les deux guides annoncés existent réellement : pas de carte fictive.
    await expect(page.locator('a[data-cta-id="hub-guide-planner"]')).toHaveAttribute('href', './wow-fishing-route-planner/');
    await expect(page.locator('a[data-cta-id="hub-guide-nobot"]')).toHaveAttribute('href', './fish-without-a-bot/');

    expect(pageErrors, 'aucune exception JS non rattrapée').toHaveLength(0);
  });

  test('hub: both guides carry a real incoming link that lands on 200', async ({ page }) => {
    // Lien entrant depuis chaque guide (exigence internal-linking-coverage) :
    // on clique pour de vrai, puis on vérifie que la cible répond 200 — un
    // href seul ne prouve pas que la cible existe.
    for (const guide of ['/guides/wow-fishing-route-planner/', '/guides/fish-without-a-bot/']) {
      await page.goto(guide, { waitUntil: 'domcontentloaded' });
      const lien = page.locator('footer a[href="../"]').first();
      await expect(lien, guide + ' : lien entrant vers le hub dans le pied de page').toHaveCount(1);
      await Promise.all([
        page.waitForURL('**/guides/', { timeout: 10000 }),
        lien.click()
      ]);
      expect(page.url(), guide + ' : le clic mène au hub').toMatch(/\/guides\/$/);
    }
    const response = await page.goto(HUB, { waitUntil: 'domcontentloaded' });
    expect(response && response.status()).toBe(200);
  });

  test('hub: the five CTAs are marked cta_click with distinct ids', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto(HUB, { waitUntil: 'domcontentloaded' });
    const ctas = page.locator('[data-track="cta_click"]');
    await expect(ctas).toHaveCount(5);
    const ids = await ctas.evaluateAll((els) => els.map((el) => el.getAttribute('data-cta-id')));
    expect(ids).toEqual(['hub-guide-planner', 'hub-guide-nobot', 'hub-demo', 'hub-product', 'hub-faq']);

    for (const id of ids) {
      const box = await page.locator(`[data-cta-id="${id}"]`).boundingBox();
      expect(box, id + ' : CTA visible').not.toBeNull();
      expect(box.height, id + ' : CTA >= 44px de haut').toBeGreaterThanOrEqual(44);
    }

    expect(pageErrors, 'aucune exception JS non rattrapée').toHaveLength(0);
  });

  test('hub: emits a real page_view then one cta_click per button', async ({ page }) => {
    const events = [];
    await page.route('**/api/track', async (route) => {
      events.push(route.request().postDataJSON());
      await route.fulfill({
        status: 202,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, stored: true })
      });
    });

    await page.goto(HUB, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => events.some((item) => item.event === 'page_view')).toBeTruthy();

    // Trois CTA sortent du hub (démo, produit, FAQ) : on neutralise la
    // navigation SANS toucher à la mesure. Les deux CTA de guide restent
    // cliquables tels quels (navigation interne au hub de tests).
    for (const id of ['hub-demo', 'hub-product', 'hub-faq']) {
      const cta = page.locator(`[data-cta-id="${id}"]`);
      await cta.evaluate((el) => el.addEventListener('click', (ev) => ev.preventDefault(), { once: true }));
      await cta.click();
      await expect.poll(() => events.some((item) => item.event === 'cta_click' && item.props && item.props.cta === id)).toBeTruthy();
    }

    const pageView = events.find((item) => item.event === 'page_view');
    expect(pageView).toMatchObject({ v: 1, lang: 'en' });
    expect(pageView.page.replace(/\/$/, '')).toBe(HUB.replace(/\/$/, ''));

    for (const item of events) {
      expect(item.props || {}).not.toHaveProperty('email');
      expect(item.props || {}).not.toHaveProperty('message');
      expect(item.props || {}).not.toHaveProperty('name');
    }
  });
});