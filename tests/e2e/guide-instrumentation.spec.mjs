/**
 * guide-instrumentation.spec.mjs — mesure first-party et favicon du guide
 * guides/wow-fishing-route-planner/.
 *
 * POURQUOI CE TEST
 * Mesure faite au navigateur reel (Chromium, build local du depot) le
 * 2026-12-07, AVANT correction :
 *   - 0 <script src=".../analytics.js"> : la page ne comptait AUCUNE
 *     visite, alors que ses pages soeurs de vitrine (thanks.html,
 *     success.html, cancel.html, product.html, buy.html) chargent
 *     assets/analytics.js ;
 *   - 0 CTA porte data-track="cta_click" : ses trois boutons (demo,
 *     compagnon, fiche produit) etaient invisibles dans l'entonnoir ;
 *   - 0 <link rel="icon"> : Chrome demandait /favicon.ico, absent du
 *     site (l'icone est assets/favicon.svg), donc une erreur console
 *     et un onglet sans icone a chaque visite.
 * Aucune spec existante ne couvrait cette URL (verifie par recherche
 * sur tests/e2e/*.spec.mjs le 2026-12-07) : la regression etait donc
 * silencieuse. Ce test verrouille les trois points.
 *
 * L'endpoint /api/track est remplis en 202 par Playwright : le serveur
 * local est statique et repond 404. Ce stub d'environnement ne mesure
 * PAS la production (le Worker /api/track n'est pas execute ici) ; il
 * capture le payload reel emis par assets/analytics.js, qui est le
 * seul objet de ce test.
 */
import { test, expect } from '@playwright/test';

const GUIDE = '/guides/wow-fishing-route-planner/';

test.describe('guide fishing route planner - instrumentation', () => {
  test('guide: loads 200, carries favicon and analytics.js', async ({ page }) => {
    const res = await page.goto(GUIDE, { waitUntil: 'domcontentloaded' });
    expect(res.ok(), 'statut HTTP du guide').toBeTruthy();

    const analytics = page.locator('script[src*="assets/analytics.js"]');
    await expect(analytics).toHaveCount(1);

    const icon = page.locator('link[rel*="icon"]');
    await expect(icon).toHaveCount(1);
    const href = await icon.getAttribute('href');
    expect(href, 'l icone est celle du depot, versionnee par le stamp des assets')
      .toMatch(/^\.\.\/\.\.\/assets\/favicon\.svg\?v=[0-9a-z._-]+$/);
  });

  test('guide: table of contents links land on their real sections', async ({ page }) => {
    // Cycle 2 (2026-12-07) : defaut mesure AVANT — 0 sommaire, 0 ancre sur
    // une page de plus de 5000 px a 10 sections. Verifie ici, par de VRAIS
    // clics (aucune interception : c est la navigation par fragment du
    // navigateur qui doit fonctionner), que chaque entree du sommaire
    // atteint une section existante et visible.
    await page.goto(GUIDE, { waitUntil: 'domcontentloaded' });

    const toc = page.locator('nav.toc');
    await expect(toc).toBeVisible();
    const entrees = await toc.locator('a[href^="#"]').evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    expect(entrees.length).toBe(7);

    for (const cible of entrees) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      // Clic reel : pas de preventDefault ici, contrairement aux CTA
      // sortants (qui quitteraient la page).
      await toc.locator(`a[href="${cible}"]`).click();
      await expect.poll(() => page.evaluate(() => window.location.hash), { timeout: 5000 }).toBe(cible);
      // La page utilise scroll-behavior:smooth : le hash change avant la
      // fin du defilement. On attend donc la position STABLE de la section
      // visee (atterrissage reel), pas seulement le hash.
      await expect.poll(() => page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return b.top >= 0 && b.top < window.innerHeight;
      }, cible), { timeout: 8000, message: cible + ' : la section visee doit atterrir dans le viewport' }).toBe(true);
      // Et elle doit exister (une ancre vers une section absente ne
      // defilerait pas du tout : c est le defaut que link-check traque).
      const existe = await page.evaluate((sel) => !!document.querySelector(sel), cible);
      expect(existe, cible + ' : la section ancree doit exister').toBe(true);
    }
  });

  test('guide: the five CTAs are marked cta_click with distinct ids', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto(GUIDE, { waitUntil: 'domcontentloaded' });
    const ctas = page.locator('[data-track="cta_click"]');
    await expect(ctas).toHaveCount(5);
    const ids = await ctas.evaluateAll((els) => els.map((el) => el.getAttribute('data-cta-id')));
    // Deux blocs, dans l ordre du document : le bloc intermediaire (cycle 3,
    // apres les quatre etapes) precede le bloc du bas (cycle 1). Ids
    // distincts : analytics.js deduplique par event|page|cta, donc deux
    // moments d entonnoir ne peuvent pas partager un id sans etre
    // comptes comme un seul.
    expect(ids).toEqual(['guide-demo-steps', 'guide-companion-steps', 'guide-demo', 'guide-companion', 'guide-product']);

    expect(pageErrors, 'aucune exception JS non rattrapee').toHaveLength(0);
  });

  test('guide: emits a real page_view then one cta_click per button', async ({ page }) => {
    const events = [];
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
    // SANS toucher a la mesure (meme methode que commercial-reset.spec.mjs).
    for (const id of ['guide-demo', 'guide-companion', 'guide-product', 'guide-demo-steps', 'guide-companion-steps']) {
      const cta = page.locator(`[data-cta-id="${id}"]`);
      await cta.evaluate((element) => {
        element.addEventListener('click', (event) => event.preventDefault(), { once: true });
      });
      await cta.click();
      await expect.poll(() => events.some((item) => item.event === 'cta_click' && item.props.cta === id)).toBeTruthy();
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