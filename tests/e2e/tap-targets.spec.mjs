/**
 * tap-targets.spec.mjs — cibles tactiles et lisibilite minimale sur mobile.
 *
 * POURQUOI CE TEST
 * L'audit mobile (iPhone 12, 390x844) du 2026-12-01 a releve 25 cibles
 * interactives de moins de 44px de haut sur bot-wow.com : selecteurs de
 * langue du bandeau (29px), lien radar "Open the simulated planner" (16px),
 * liens nus des lignes centrees (21px), liens de pied de page (40px),
 * lien et croix de la suggestion de langue (20px / 23px), plus deux textes
 * illisibles (9px et 11px). La correction est dans le CSS ; ce test verrouille
 * le resultat MESURE dans un vrai navigateur, au lieu de supposer que les
 * regles CSS sont correctes.
 *
 * REGLE VERIFIEE (viewport 390x844, equivalent iPhone 12)
 *   1. toute cible interactive visible fait au moins 44px de HAUT ;
 *   2. toute cible interactive visible fait au moins 24px de large
 *      (minimum absolu WCAG 2.2 SC 2.5.8) ;
 *   3. aucun texte visible n'a une taille de police inferieure a 12px ;
 *   4. aucun debordement horizontal ;
 *   5. la suggestion de langue (barre injectee par lang-suggest.js) expose
 *      elle aussi des cibles de 44px.
 *
 * EXCEPTION ASSUMEE ET DOCUMENTEE (WCAG 2.2 SC 2.5.8, exception "inline")
 * Un lien place DANS une phrase (FAQ : « contact support@bot-wow.com »,
 * « politique de remboursement ») partage sa ligne avec le texte de la
 * phrase : sa hauteur est contrainte par la hauteur de ligne du texte, et
 * l'agrandir decouperait la phrase en fausses cibles (taps sur le mauvais
 * lien). Seuls ces liens-la sont exclus de la regle des 44px, et leur
 * nombre reste plafonne par page.
 * UN LIEN QUI PASSE A LA LIGNE n'est plus dans ce cas : il mesure 41px
 * (deux fragments de ligne) et dispose de toute la largeur. Il doit
 * atteindre 44px — la marge interieure verticale du CSS l'atteint sans
 * changer la mise en page.
 */
import { test, expect } from '@playwright/test';

/* Memes chemins que les hreflang publies (tests/i18n-hreflang.test.mjs). */
const LOCALES = ['', 'fr/', 'de/', 'es/', 'pt-br/', 'ru/', 'it/', 'pl/'];

const MOBILE = { width: 390, height: 844 };

/* Zone ou l'exception inline SC 2.5.8 s'applique : les reponses de FAQ.
   Un lien qui tient sur UNE ligne est contraint par la hauteur de ligne du
   texte de la phrase ; un lien qui se replie sur DEUX lignes ne l'est plus
   (41px, seul sur ses lignes) : il doit atteindre 44px. */
const INLINE_SCOPE = '.qa .ans a';
/* Nombre maximum de liens inline acceptes par page (garde-fou). */
const MAX_INLINE_EXEMPT = 4;

test.use({ viewport: MOBILE, isMobile: true, hasTouch: true });

/** Toutes les cibles interactives visibles, mesurees dans la page. */
async function measureTargets(page) {
  return page.evaluate((exemptSelector) => {
    const selectorOf = (el) => {
      const parts = [];
      let node = el;
      while (node && node.nodeType === 1 && parts.length < 5) {
        let part = node.tagName.toLowerCase();
        if (node.id) part += '#' + node.id;
        const cls = String(node.className || '').trim();
        if (cls) part += '.' + cls.split(/\s+/).join('.');
        parts.unshift(part);
        node = node.parentElement;
      }
      return parts.join(' > ');
    };
    const out = [];
    const nodes = document.querySelectorAll(
      'a,button,[role=button],input,select,summary'
    );
    nodes.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none') return;
      out.push({
        selector: selectorOf(el),
        text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        /* Exception inline : UN fragment de ligne = le lien est dans la
           phrase. Deux fragments = il occupe ses lignes seul, 44px exigees. */
        inline: el.matches(exemptSelector) && el.getClientRects().length === 1,
      });
    });
    return out;
  }, INLINE_SCOPE);
}

/** Textes visibles dont la police calculee est inferieure au plancher. */
async function measureTinyText(page) {
  return page.evaluate(() => {
    const selectorOf = (el) => {
      const parts = [];
      let node = el;
      while (node && node.nodeType === 1 && parts.length < 5) {
        let part = node.tagName.toLowerCase();
        if (node.id) part += '#' + node.id;
        const cls = String(node.className || '').trim();
        if (cls) part += '.' + cls.split(/\s+/).join('.');
        parts.unshift(part);
        node = node.parentElement;
      }
      return parts.join(' > ');
    };
    const out = [];
    const nodes = document.querySelectorAll(
      'p,li,a,button,span,div,small,h1,h2,h3,h4,h5,h6,label,td,th'
    );
    nodes.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      /* Seul le texte porte par l'element lui-meme compte : un <div> qui
         contient un titre de 40px n'est pas un texte de 12px. */
      const own = Array.from(el.childNodes)
        .filter((n) => n.nodeType === 3 && n.textContent.trim())
        .map((n) => n.textContent.trim())
        .join(' ');
      if (!own) return;
      const fontSize = parseFloat(getComputedStyle(el).fontSize);
      if (fontSize < 12) {
        out.push({
          selector: selectorOf(el),
          fontSize,
          text: own.slice(0, 40),
        });
      }
    });
    return out;
  });
}

async function expectNoHorizontalOverflow(page) {
  const dims = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth
  }));
  expect(dims.documentWidth, `debordement horizontal ${dims.documentWidth} > ${dims.viewportWidth}`)
    .toBeLessThanOrEqual(dims.viewportWidth + 1);
}

for (const locale of LOCALES) {
  const label = locale === '' ? '/' : '/' + locale;

  test(`tap-targets: ${label} respecte 44px de haut et 12px de police en 390x844`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize(MOBILE);

    const response = await page.goto('/' + locale, { waitUntil: 'load' });
    expect(response && response.ok(), `chargement de ${label}`).toBeTruthy();

    const targets = await measureTargets(page);

    /* 1. Hauteur 44px, sauf liens inline dans une phrase. */
    const tooShort = targets.filter((t) => !t.inline && t.height < 44);
    expect(
      tooShort.map((t) => `${t.selector} (${t.height}px) "${t.text}"`),
      `cibles de moins de 44px de haut sur ${label}`
    ).toEqual([]);

    /* 2. Largeur minimale WCAG 2.5.8 (24px), partout. */
    const tooNarrow = targets.filter((t) => t.width < 24);
    expect(
      tooNarrow.map((t) => `${t.selector} (${t.width}px) "${t.text}"`),
      `cibles de moins de 24px de large sur ${label}`
    ).toEqual([]);

    /* 3. Nombre de liens inline plafonne : l'exception reste une exception. */
    const inline = targets.filter((t) => t.inline);
    expect(
      inline.length,
      `liens inline (exception SC 2.5.8) sur ${label}`
    ).toBeLessThanOrEqual(MAX_INLINE_EXEMPT);

    /* 4. Aucun texte sous 12px. */
    const tiny = await measureTinyText(page);
    expect(
      tiny.map((t) => `${t.selector} (${t.fontSize}px) "${t.text}"`),
      `textes de moins de 12px sur ${label}`
    ).toEqual([]);

    await expectNoHorizontalOverflow(page);

    /* 5. Aucune erreur de page : la correction ne casse rien au passage. */
    expect(errors, `erreurs de page sur ${label}`).toEqual([]);
  });
}

/* La suggestion de langue est injectee par assets/lang-suggest.js quand la
   langue du navigateur differe de celle de la page. Les deux cibles qu'elle
   ajoute (le lien vers la langue et la croix de fermeture) etaient a 20px et
   23px de haut : elles doivent maintenant atteindre 44px. */
test('tap-targets: suggestion de langue, 44px sur le lien et sur la croix', async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.goto('/fr/', { waitUntil: 'load' });

  const bar = page.locator('body > div[role="status"]').first();
  await expect(bar, 'barre de suggestion de langue affichée sur /fr/').toBeVisible();

  const go = bar.locator('a');
  const close = bar.locator('button');
  await expect(go).toHaveCount(1);
  await expect(close).toHaveCount(1);

  for (const [name, locator] of [['lien langue', go], ['croix', close]]) {
    const box = await locator.boundingBox();
    expect(box, `boite englobante ${name}`).not.toBeNull();
    expect(box.height, `hauteur ${name}`).toBeGreaterThanOrEqual(44);
    expect(box.width, `largeur ${name}`).toBeGreaterThanOrEqual(24);
  }

  /* Le lien doit rester fonctionnel : il pointe bien vers la page dans la
     langue suggeree (chemin relatif resolu, independamment du prefixe). */
  const href = await go.getAttribute('href');
  expect(new URL(href, 'http://127.0.0.1:8099/fr/').pathname, `href du lien langue (${href})`)
    .toBe('/');
});