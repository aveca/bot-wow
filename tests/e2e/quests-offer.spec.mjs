import { test, expect } from '@playwright/test';

/**
 * Preuve dediee du CTA contextuel du panneau de quetes de /demo.
 *
 * Le CTA `quests-offer` ne doit apparaitre qu'apres une vraie progression
 * (3 quetes debloquees par de vraies interactions), jamais avant, et son
 * clic doit emettre l'evenement `cta_click` existant avec `cta=quests-offer`.
 * Ce test pilote un vrai Chromium et n'ouvre aucun checkout : /api/track est
 * intercepte, la navigation vers la page d'achat est arretee par waitForURL seule.
 */
test('demo quests: quests-offer CTA appears only after 3 quests and its click emits cta_click', async ({ page }) => {
  const tracked = [];
  await page.route('**/api/track', async (route) => {
    try {
      tracked.push(JSON.parse(route.request().postData() || '{}'));
    } catch {
      /* corps non JSON : ignore */
    }
    await route.fulfill({ status: 204, body: '' });
  });

  const response = await page.goto('/demo.html', { waitUntil: 'domcontentloaded' });
  expect(response && response.ok()).toBeTruthy();

  const count = page.locator('#questsCount');
  const meter = page.locator('#questMeter');
  const cta = page.locator('#questCta');
  const offer = page.locator('#questCta a[data-cta-id="quests-offer"]');

  // Etat initial : aucune quete, CTA cache, contrat de mesure present.
  await expect(count).toHaveText('0');
  await expect(meter).toHaveAttribute('aria-valuenow', '0');
  await expect(cta).toBeHidden();
  await expect(offer).toHaveAttribute('data-track', 'cta_click');
  await expect(offer).toHaveAttribute('href', './buy#buy');

  // 2 quetes (cast + explorer) : toujours cache.
  await page.locator('#mode').selectOption('exploration');
  await expect(count).toHaveText('2');
  await expect(meter).toHaveAttribute('aria-valuenow', '2');
  await expect(cta).toBeHidden();

  // 3e quete (spotter) : le CTA se montre, jamais avant.
  await expect(page.locator('#oasis .node')).not.toHaveCount(0, { timeout: 10000 });
  await page.locator('#oasis circle[style*="cursor:pointer"]').first().click();
  await expect(count).toHaveText('3');
  await expect(meter).toHaveAttribute('aria-valuenow', '3');
  await offer.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(cta).toBeVisible();
  await expect(offer).toBeVisible();

  // Clic reel : cta_click { cta: quests-offer } emis une fois, puis navigation
  // vers l'offre (aucun paiement declenche).
  // L'URL de départ peut garder .html (fichier direct) ou être réécrite en
  // /demo par le 308 : les deux formes designent la même page servie.
  await Promise.all([page.waitForURL(/\/buy(\.html)?($|#)/), offer.click()]);
  const offerEvents = () => tracked.filter((e) =>
    e.event === 'cta_click' && (e.page === '/demo.html' || e.page === '/demo') && e.props && e.props.cta === 'quests-offer');
  await expect.poll(() => offerEvents().length, { timeout: 5000 }).toBe(1);
  expect(offerEvents()[0].props.step).toBe('questCta');

  // Les 3 quetes viennent de vraies interactions (aucune quete en trop).
  const questSteps = tracked.filter((e) => e.event === 'demo_quest').map((e) => e.props.step);
  expect(questSteps.sort()).toEqual(['cast', 'explorer', 'spotter']);
});
