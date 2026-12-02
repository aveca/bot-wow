/**
 * tap-targets.spec.mjs — cibles tactiles et lisibilite minimale, mobile ET desktop.
 *
 * POURQUOI CE TEST
 * L'audit du 2026-12-01/02 sur les 101 pages construites a montre que seules
 * les 8 pages d'accueil avaient ete mesurees avant la correction de l'agent :
 * 24 pages editoriales avaient de vraies cibles de moins de 44px et trois
 * textes de 9 a 11px. Ce test verrouille le resultat MESURE dans un vrai
 * navigateur sur TOUTES les pages du build, aux deux viewports demandes
 * (mobile 390x844 et desktop 1440x900), au lieu de supposer que les regles
 * CSS sont correctes.
 *
 * REGLE VERIFIEE
 *   mobile  : cible interactive visible >= 44px de haut, >= 24px de large,
 *             aucun texte visible < 12px, aucun debordement horizontal ;
 *   desktop : cible interactive visible >= 24px de haut et de large (minimum
 *             absolu WCAG 2.2 SC 2.5.8), aucun texte visible < 12px, aucun
 *             debordement horizontal.
 *
 * EXCEPTIONS DATEES ET DOCUMENTEES
 *   1. liens inline dans une phrase (FAQ `.qa .ans a`) : exception SC 2.5.8,
 *      nombre plafonne par page ;
 *   2. simulateur (`demo.html`, `companion.html`, `modules.html`) : scope
 *      separe decide par le proprietaire le 2026-12-02, non corrige ici ;
 *   3. `docs/` et `legal/` : dossiers verrouilles par la mission. La hauteur
 *      des cibles y est pre-existante et non modifiee ; largeur, texte,
 *      debordement et erreurs de page restent verifies ;
 *   4. prix affiche `.demo-mobile-offer__price .in` : verrou prix, non corrige ;
 *   5. lien d'evitement visuellement cache (`.skip-link`).
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const MIN_HEIGHT_MOBILE = 44;
/* Minimum absolu WCAG 2.2 SC 2.5.8 (24x24), verifie aussi en desktop. */
const MIN_TARGET_SIZE = 24;
const MIN_WIDTH = MIN_TARGET_SIZE;
const MIN_FONT_SIZE = 12;

/* Viewports reellement demandes pour la verification. */
const MOBILE = { width: 390, height: 844, isMobile: true, hasTouch: true };
const DESKTOP = { width: 1440, height: 900, isMobile: false, hasTouch: false };

/* Exception inline SC 2.5.8 : les reponses de FAQ. Un lien qui tient sur UNE
   ligne est contraint par la hauteur de ligne de la phrase ; un lien qui se
   replie sur DEUX lignes ne l'est plus et doit atteindre 44px. */
const INLINE_SCOPE = '.qa .ans a';
const MAX_INLINE_EXEMPT = 4;

/* Simulateur separe (proprietaire, 2026-12-02) : textes 10-11px et controles
   13-31px accepts dans ce perimetre, pas sur la vitrine editoriale. */
const SIMULATOR_PAGE = /(^|\/)(demo|companion|modules)\.html$/;
/* Dossiers verrouilles par la consigne de mission : jamais modifies ici. */
const LOCKED_DIR = /^(docs|legal)\//;
/* Prix affiche : verrou prix, aucune correction de taille de police. */
const PRICE_LOCK_SELECTOR = '.demo-mobile-offer__price';

/** Toutes les pages HTML reellement construites, triees, en chemin d'URL. */
function listBuiltPages() {
  const siteDir = path.join(process.cwd(), '_site');
  if (!fs.existsSync(siteDir)) {
    throw new Error(`build absent : ${siteDir} (lancer \`npm run build:site\` ou \`node scripts/build-site.mjs\`)`);
  }
  const pages = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith('.html')) {
        pages.push(path.relative(siteDir, full).split(path.sep).join('/'));
      }
    }
  };
  walk(siteDir);
  return pages.sort();
}

const PAGES = listBuiltPages();

/** Selecteur lisible d'un element (pour les messages d'echec). */
const SELECTOR_FN = `(el) => {
  const parts = [];
  let node = el;
  while (node && node.nodeType === 1 && parts.length < 5) {
    let part = node.tagName.toLowerCase();
    if (node.id) part += '#' + node.id;
    const cls = node.getAttribute ? node.getAttribute('class') : '';
    if (cls) part += '.' + cls.trim().split(/\\s+/).join('.');
    parts.unshift(part);
    node = node.parentElement;
  }
  return parts.join(' > ');
}`;

/** Cibles interactives visibles, mesurees dans la page. */
async function measureTargets(page) {
  return page.evaluate(({ exemptSelector, selectorFnSource }) => {
    const selectorOf = eval(selectorFnSource);
    const out = [];
    const nodes = document.querySelectorAll(
      'a,button,[role=button],input,select,textarea,summary'
    );
    nodes.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none') return;
      if (Number(style.opacity) === 0) return;
      /* Hors ecran a gauche : lien d'evitement ou cible non posee. */
      if (rect.right <= 0 || rect.bottom <= 0) return;
      /* Lien d'evitement visuellement cache : pas une cible tactile reelle. */
      if (el.closest('.skip-link')) return;
      out.push({
        selector: selectorOf(el),
        text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        inline: el.matches(exemptSelector) && el.getClientRects().length === 1
      });
    });
    return out;
  }, {
    exemptSelector: INLINE_SCOPE,
    selectorFnSource: SELECTOR_FN
  });
}

/** Textes visibles dont la police calculee est sous le plancher. */
async function measureTinyText(page) {
  return page.evaluate(({ priceLockSelector, selectorFnSource }) => {
    const selectorOf = eval(selectorFnSource);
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
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none') return;
      if (Number(style.opacity) === 0) return;
      const fontSize = parseFloat(style.fontSize);
      if (fontSize < 12) {
        out.push({
          selector: selectorOf(el),
          fontSize,
          text: own.slice(0, 40),
          priceLock: el.closest(priceLockSelector) !== null
        });
      }
    });
    return out;
  }, {
    priceLockSelector: PRICE_LOCK_SELECTOR,
    selectorFnSource: SELECTOR_FN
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

/** Verifications communes aux deux viewports. */
async function checkPage(page, pagePath, { enforceHeight }) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  const response = await page.goto('/' + pagePath, { waitUntil: 'load' });
  expect(response && response.ok(), `chargement de /${pagePath}`).toBeTruthy();

  /* Les polices Google sont chargees de facon asynchrone : sans attendre
     `document.fonts.ready`, une mesure peut etre faite avant la bascule vers
     Sora/JetBrains Mono, ce qui rend le test instable. */
  await page.evaluate(() => document.fonts.ready);

  const targets = await measureTargets(page);
  const simulator = SIMULATOR_PAGE.test(pagePath);
  const locked = LOCKED_DIR.test(pagePath);

  /* 1. Hauteur. Mobile : 44px. Desktop : le minimum absolu WCAG 2.2 SC 2.5.8
     (24px). Memes exemptions datees aux deux viewports. */
  const minHeight = enforceHeight ? MIN_HEIGHT_MOBILE : MIN_TARGET_SIZE;
  const tooShort = targets.filter(
    (t) => !t.inline && !simulator && !locked && t.height < minHeight
  );
  expect(
    tooShort.map((t) => `${t.selector} (${t.height}px) "${t.text}"`),
    `cibles de moins de ${minHeight}px de haut sur /${pagePath}`
  ).toEqual([]);

  /* 2. Largeur minimale WCAG 2.5.8, y compris sur `docs/` et `legal/`. */
  const tooNarrow = targets.filter((t) => !simulator && t.width < MIN_WIDTH);
  expect(
    tooNarrow.map((t) => `${t.selector} (${t.width}px) "${t.text}"`),
    `cibles de moins de ${MIN_WIDTH}px de large sur /${pagePath}`
  ).toEqual([]);

  /* 3. L'exception inline reste une exception. */
  const inline = targets.filter((t) => t.inline);
  expect(
    inline.length,
    `liens inline (exception SC 2.5.8) sur /${pagePath}`
  ).toBeLessThanOrEqual(MAX_INLINE_EXEMPT);

  /* 4. Texte < 12px, sauf simulateur separe et prix verrou. */
  const tiny = await measureTinyText(page);
  const tinyReal = tiny.filter((t) => !simulator && !t.priceLock);
  expect(
    tinyReal.map((t) => `${t.selector} (${t.fontSize}px) "${t.text}"`),
    `textes de moins de ${MIN_FONT_SIZE}px sur /${pagePath}`
  ).toEqual([]);

  await expectNoHorizontalOverflow(page);
  expect(errors, `erreurs de page sur /${pagePath}`).toEqual([]);
}

for (const viewport of [
  { name: 'mobile', size: MOBILE, enforceHeight: true },
  { name: 'desktop', size: DESKTOP, enforceHeight: false }
]) {
  test.describe(`tap-targets: ${viewport.name} (${viewport.size.width}x${viewport.size.height})`, () => {
    test.use({
      viewport: { width: viewport.size.width, height: viewport.size.height },
      isMobile: viewport.size.isMobile,
      hasTouch: viewport.size.hasTouch
    });

    for (const pagePath of PAGES) {
      test(`tap-targets: /${pagePath} respecte les minimums en ${viewport.name}`, async ({ page }, testInfo) => {
        test.skip(
          testInfo.project.name !== viewport.name,
          `ce viewport ne tourne que sur le projet ${viewport.name}`
        );
        await checkPage(page, pagePath, { enforceHeight: viewport.enforceHeight });
      });
    }

    /* La suggestion de langue est injectee par assets/lang-suggest.js quand la
       langue du navigateur differe de celle de la page. Ses deux cibles ont
       ete mesurees a 20px et 23px de haut le 2026-12-01 ; elles doivent
       atteindre 44px. */
    if (viewport.name === 'mobile') {
      test('tap-targets: suggestion de langue, 44px sur le lien et sur la croix', async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'mobile', 'barre injectee verifiee en mobile uniquement');

        await page.goto('/fr/', { waitUntil: 'load' });

        const bar = page.locator('body > div[role="status"]').first();
        await expect(bar, 'barre de suggestion de langue affichee sur /fr/').toBeVisible();

        const go = bar.locator('a');
        const close = bar.locator('button');
        await expect(go).toHaveCount(1);
        await expect(close).toHaveCount(1);

        for (const [name, locator] of [['lien langue', go], ['croix', close]]) {
          const box = await locator.boundingBox();
          expect(box, `boite englobante ${name}`).not.toBeNull();
          expect(box.height, `hauteur ${name}`).toBeGreaterThanOrEqual(MIN_HEIGHT_MOBILE);
          expect(box.width, `largeur ${name}`).toBeGreaterThanOrEqual(MIN_WIDTH);
        }

        /* Le lien doit rester fonctionnel : il pointe bien vers la page dans
           la langue suggeree (chemin relatif resolu, independamment du prefixe). */
        const href = await go.getAttribute('href');
        expect(new URL(href, 'http://127.0.0.1:8099/fr/').pathname, `href du lien langue (${href})`)
          .toBe('/');
      });
    }
  });
}