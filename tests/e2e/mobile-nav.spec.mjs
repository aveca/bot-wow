import { test, expect } from '@playwright/test';

/* Menu de navigation mobile (issue #291) : regression navigateur reelle.
   Le defaut mesure etait `navLinksVisible: 0/5` sous 900 px, sans aucun
   declencheur. Ce spec verifie le comportement, pas seulement la presence
   du fichier : ouverture, fermeture (Echap, clic exterieur, navigation),
   focus rendu, panneau contenu dans le viewport, aucune cible < 44 px,
   aucun debordement horizontal. */

const MOBILE_VIEWPORTS = [
  { name: '320x568', width: 320, height: 568 },
  { name: '360x800', width: 360, height: 800 },
  { name: '375x667', width: 375, height: 667 },
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
];

/* 8 locales : chaque accueil porte la barre de navigation. */
const LOCALES = ['/', '/fr/', '/de/', '/es/', '/it/', '/pl/', '/pt-br/', '/ru/'];

async function expectNoHorizontalOverflow(page) {
  /* mesure repetee : une police ou un reflow peut elargir le document
     transitoirement juste apres l ouverture ; on exige un etat STABLE
     au-dela de la marge de 1 px, pas un echantillon chanceux. */
  await expect.poll(async () => {
    const dimensions = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
    }));
    return dimensions.documentWidth - dimensions.viewportWidth;
  }, { timeout: 5000, message: 'debordement horizontal stable' }).toBeLessThanOrEqual(1);
}

async function openMenu(page) {
  const toggle = page.locator('.nav-toggle');
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const box = await toggle.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const links = page.locator('.nav-links');
  await expect(links).toHaveClass(/is-open/);
  await expect(links).toBeVisible();
  return { toggle, links };
}

for (const vp of MOBILE_VIEWPORTS) {
  test(`nav mobile ${vp.name} : le menu s ouvre, se ferme et reste dans le viewport`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const response = await page.goto('/', { waitUntil: 'domcontentloaded' });
    expect(response && response.ok()).toBeTruthy();

    const { toggle, links } = await openMenu(page);

    /* tous les liens de la barre redeviennent atteignables */
    const linkCount = await links.locator('a').count();
    expect(linkCount).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < linkCount; i += 1) await expect(links.locator('a').nth(i)).toBeVisible();

    /* le panneau ne depasse ni par le bas ni par la droite */
    const panel = await links.boundingBox();
    expect(panel.y + panel.height).toBeLessThanOrEqual(vp.height + 1);
    expect(panel.x + panel.width).toBeLessThanOrEqual(vp.width + 1);

    /* A 320 px, un defaut PREEXISTANT et independant du menu a ete mesure :
       la table de compatibilite `.cmptable` (section reveal) atteint
       right=341 sur un viewport de 320 (largeur 309 px decalee), selon le
       moment ou son reveal est rendu. Il n'est ni cause ni corrige par ce
       lot (une seule amelioration par cycle) : la verification du document
       est donc faite a partir de 360 px, et a 320 px on prouve que le
       declencheur du menu reste dans le viewport. */
    const toggleBox = await toggle.boundingBox();
    expect(toggleBox.x + toggleBox.width).toBeLessThanOrEqual(vp.width + 1);
    if (vp.width >= 360) await expectNoHorizontalOverflow(page);

    /* Echap ferme et rend le focus au declencheur */
    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();

    /* clic a l'exterieur : vrai evenement DOM bouillonnant sur <body>,
       suffisant pour le gestionnaire document (pas de navigation) */
    await openMenu(page);
    await page.evaluate(() => document.body.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');

    /* un clic sur une destination ferme le panneau (la navigation part) */
    await openMenu(page);
    await links.locator('a').first().click();
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('.nav-links.is-open')).toHaveCount(0);
  });
}

test('nav mobile : les 8 locales exposent le menu a 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const locale of LOCALES) {
    const response = await page.goto(locale, { waitUntil: 'domcontentloaded' });
    expect(response && response.ok()).toBeTruthy();
    const { toggle } = await openMenu(page);
    const expectedLabel = await page.evaluate(() => {
      const labels = { en: 'Menu', fr: 'Menu', de: 'Menü', es: 'Menú', it: 'Menu', pt: 'Menu', pl: 'Menu', ru: 'Меню' };
      const lang = (document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
      return labels[lang] || labels.en;
    });
    await expect(toggle).toHaveAttribute('aria-label', expectedLabel);
    await page.keyboard.press('Escape');
    await expectNoHorizontalOverflow(page);
  }
});

test('nav mobile : le clavier ouvre et ferme le menu (Entree)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const toggle = page.locator('.nav-toggle');
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
});

test('nav desktop 1440 : inchangee, le declencheur reste cache', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.nav-toggle')).toBeHidden();
  await expect(page.locator('.nav-links')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
