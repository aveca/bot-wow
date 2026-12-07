/**
 * ru-buy-offer-layout.spec.mjs — mise en page des offres et ordre des
 * sections de la page d'achat RU.
 *
 * POURQUOI CE TEST
 * L'audit CRO du 2026-12-07 au navigateur reel (320x720, 375x812, 390x844,
 * 1440x900) sur https://bot-wow.com/ru/buy.html a MESURE, sur la page telle
 * qu'elle est en production :
 *   - les deux cartes d'offre restaient COTE A COTE en mobile : 127 px de
 *     large a 320 px, listes d'inclusion a 43 px, boutons de 76x56 px ;
 *   - le bouton Studio depassait celui de Planner de 297 px en mobile
 *     (la carte Studio, plus courte, finissait plus haut) ;
 *   - en desktop les deux boutons de paiement n'etaient pas alignes
 *     (89 px d'ecart, Studio au-dessus de Planner) ;
 *   - le titre vise par le CTA du hero (#planner) arrivait 17 px SOUS la nav
 *     sticky : la regle globale [id]{scroll-margin-top:112px}
 *     (assets/premium.css) date d'une nav de 91 px, elle en mesure 129 ;
 *   - le hero etait rogne de 14 px a droite a 320 px, silencieusement
 *     (body a overflow-x:hidden, donc aucun ascenseur) ;
 *   - les deux sections qui repondent aux objections (la demo, dont le titre
 *     dit « regardez d'abord le planificateur », et « ce que vous achetez »)
 *     arrivaient APRES les boutons de paiement (y=2747 et y=3621 pour des
 *     boutons a y=2472).
 *
 * Ce test verrouille le resultat CORRIGE dans un vrai navigateur, afin que
 * la correction ne soit pas perdue par une fusion ulterieure ou par une
 * feuille de style globale modifiee. Il mesure la page telle qu'elle est
 * CONSTRUITE (`_site`), pas le fichier source.
 *
 * PERIMETRE
 * `ru/buy.html` est la SEULE page de vente dont les fichiers sont libres :
 * `buy.html` et `assets/style.css` sont revendiques respectivement par les
 * PR #299, #295, #292, #243, #67, #65, #53 et #30, et `assets/analytics.js`
 * par #67. La correction equivalente pour `buy.html` (empilement a 760 px)
 * est en attente de fusion dans la PR #292 : les valeurs reprises ici sont
 * les memes, afin que la page RU soit identique avant et apres cette fusion.
 *
 * AUCUN paiement n'est effectue : les liens Stripe sont lus, jamais ouverts.
 */
import { test, expect } from '@playwright/test';

const PAGE = '/ru/buy.html';

/* Liens Stripe reellement presents dans la page (lecture seule, jamais ouverts). */
const STRIPE_PLANNER = 'https://buy.stripe.com/4gM4gB62W4749MO78C63K01';
const STRIPE_STUDIO = 'https://buy.stripe.com/eVqdRb8b4dHE6AC50u63K02';

/* Les deux projets Playwright (desktop 1440x900, mobile 390x844) executent
   CHAQUE test. Chaque describe fixe donc lui-meme son viewport, plutot que de
   faire echouer un test sur le viewport qu'il ne decrit pas. */
const MOBILE_VIEWPORT = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const DESKTOP_VIEWPORT = { viewport: { width: 1440, height: 900 } };

/* La page charge des polices (Sora) : pendant le premier demi-selconde, la
   mise en page bouge encore. MESURE au navigateur (1440x900), sans attente :
   delta entre les deux cartes de 0 px a domcontentloaded, PUIS 6 px a +250 ms,
   1,54 px a +400 ms, 0,18 px a +550 ms, 0 px a partir de +700 ms. Mesurer trop
   tot donne un faux positif de 1 a 2 px. On attend donc la stabilisation
   REELLE (polices pretes + trois mesures identiques) plutot que de desserrer
   l'assertion. */
async function attendreMiseEnPage(page) {
  await page.evaluate(() => document.fonts && document.fonts.ready);
  let identiques = 0;
  let precedent = null;
  for (let i = 0; i < 40; i += 1) {
    const y = await page.evaluate(() => Math.round(
      document.querySelector('#offer-planner').getBoundingClientRect().top * 100,
    ));
    if (precedent !== null && Math.abs(y - precedent) < 1) identiques += 1;
    else identiques = 0;
    precedent = y;
    if (identiques >= 3) return;
    await page.waitForTimeout(100);
  }
}

test.describe('ru/buy — offres lisibles sur mobile', () => {
  test.use(MOBILE_VIEWPORT);
  test('les deux offres sont empilees, Planner au-dessus de Studio', async ({ page }) => {
    await page.goto(PAGE);
    await attendreMiseEnPage(page);
    const m = await page.evaluate(() => {
      const px = v => Math.round(v);
      const boite = el => { const r = el.getBoundingClientRect(); return { x: px(r.left), y: px(r.top + window.scrollY), w: px(r.width), h: px(r.height) }; };
      const P = document.querySelector('#offer-planner');
      const S = document.querySelector('#studio');
      return {
        cardP: boite(P), cardS: boite(S),
        payP: boite(P.querySelector('a.pay-link')), payS: boite(S.querySelector('a.pay-link')),
        listeP: px(P.querySelector('.price-includes').getBoundingClientRect().width),
      };
    });
    /* Empilement : meme gauche, des hauts differents. Avant correction :
       cote a cote, 159 px de large chacune a 390 px. */
    expect(m.cardP.x).toBe(m.cardS.x);
    expect(m.cardP.y).not.toBe(m.cardS.y);
    expect(Math.abs(m.cardP.w - m.cardS.w)).toBeLessThanOrEqual(2);
    /* La carte et sa liste doivent etre lisibles : 127 px et 43 px avant. */
    expect(m.cardP.w).toBeGreaterThan(240);
    expect(m.listeP).toBeGreaterThan(180);
    /* Boutons pleine largeur de carte (padding 32px 20px apres correction). */
    expect(m.payP.w).toBeGreaterThan(m.cardP.w - 48);
    /* Ordre : Planner AVANT Studio. Avant correction : Studio au-dessus,
       de 297 px. */
    expect(m.payP.y).toBeLessThan(m.payS.y);
  });

  test('les liens de paiement et les prix affiches sont intacts', async ({ page }) => {
    await page.goto(PAGE);
    const m = await page.evaluate(() => {
      const liens = Array.from(document.querySelectorAll('a.pay-link')).map(a => a.getAttribute('href'));
      const prix = Array.from(document.querySelectorAll('#offer-planner .amt b, #studio .amt b')).map(b => b.textContent.trim());
      return { liens, prix };
    });
    expect(m.liens).toEqual([STRIPE_PLANNER, STRIPE_STUDIO]);
    expect(m.prix).toEqual(['9,00 €', '29,00 €']);
  });
});

test.describe('ru/buy — offres sur desktop', () => {
  test.use(DESKTOP_VIEWPORT);
  test('les deux boutons de paiement sont alignes', async ({ page }) => {
    await page.goto(PAGE);
    await attendreMiseEnPage(page);
    const m = await page.evaluate(() => {
      const px = v => Math.round(v);
      const boite = el => { const r = el.getBoundingClientRect(); return { x: px(r.left), y: px(r.top), w: px(r.width), h: px(r.height) }; };
      const P = document.querySelector('#offer-planner');
      const S = document.querySelector('#studio');
      return {
        cardP: boite(P), cardS: boite(S),
        payP: boite(P.querySelector('a.pay-link')), payS: boite(S.querySelector('a.pay-link')),
      };
    });
    /* Cote a cote, comme avant. */
    expect(m.cardP.x).not.toBe(m.cardS.x);
    /* Memes hauteurs et boutons sur la meme ligne : 89 px d'ecart avant.
       TOLERANCE D'1 PX, et pas 0, par mesure : une fois la mise en page
       stabilisee, les deux cartes ont exactement le meme haut, la meme hauteur
       et le meme bas (1440 : y=1666.69, h=556.72, boutons y=2125.41 ; idem a
       1200, 1024 et 761). La tolérance couvre le seul arrondi d'une position
       sous-pixel. Le defaut corrigé valait 89 px, pas 1. */
    expect(Math.abs(m.cardP.y - m.cardS.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.cardP.h - m.cardS.h)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.payP.y - m.payS.y)).toBeLessThanOrEqual(1);
    expect(m.payP.w).toBeGreaterThan(200);
  });
});

test.describe('ru/buy — parcours : les objections avant la demande de paiement', () => {
  test('demo et « ce que vous achetez » precedent le premier bouton de paiement', async ({ page }) => {
    await page.goto(PAGE);
    const ordre = await page.evaluate(() => {
      const tous = Array.from(document.querySelectorAll('body *'));
      const iBouton = tous.indexOf(document.querySelector('a.pay-link'));
      return {
        demoAvant: tous.indexOf(document.querySelector('#demo')) < iBouton,
        avantAvant: tous.indexOf(document.querySelector('#before-buying')) < iBouton,
        /* Le texte lui-meme est inchange : seules les sections ont bouge. */
        texteAvant: (document.querySelector('#before-buying').textContent || '').includes('Что вы покупаете'),
      };
    });
    expect(ordre.demoAvant).toBe(true);
    expect(ordre.avantAvant).toBe(true);
    expect(ordre.texteAvant).toBe(true);
  });

  test('le CTA du hero amene le titre des offres visible, pas sous la nav', async ({ page }) => {
    await page.goto(PAGE);
    /* CTA reel du hero (« Смотреть предложения »), ancre #planner. */
    await page.click('a[data-cta-id="buy-status-primary"]');
    /* Attente de la fin du défilement, quel que soit son type. Attention :
       l'animation fluide a une queue lente, un simple `waitForTimeout` ou un
       arrondi du scrollY peut arreter la mesure trop tot. */
    let precedent = -1;
    for (let i = 0; i < 24; i += 1) {
      const y = await page.evaluate(() => Math.round(window.scrollY));
      if (y === precedent) break;
      precedent = y;
      await page.waitForTimeout(120);
    }
    const m = await page.evaluate(() => {
      const nav = document.querySelector('nav').getBoundingClientRect();
      const titre = document.querySelector('#planner').getBoundingClientRect();
      return { navBas: Math.round(nav.bottom), titreHaut: Math.round(titre.top) };
    });
    /* Le titre doit etre EN DESSOUS du bas de la nav, donc visible.
       Avant correction : titreHaut = 112 pour navBas = 129, soit 17 px caches.
       La marge locale vaut 152 px, et non 129 px : le defilement fluide du
       site (html{scroll-behavior:smooth}) atterrit 16 px AU-DESSUS de la marge
       demandee (mesure : 119,81 px pour une marge de 136 px, stable dans le
       temps). 152 - 16 = 136 >= 129, le titre reste visible. */
    expect(m.titreHaut).toBeGreaterThanOrEqual(m.navBas);
  });
});

test.describe('ru/buy — 320 px : plus de rognage silencieux', () => {
  test.use({ viewport: { width: 320, height: 720 } });

  test('aucun element visible ne depasse la largeur du viewport', async ({ page }) => {
    await page.goto(PAGE);
    await attendreMiseEnPage(page);
    const m = await page.evaluate(() => {
      const over = [];
      document.querySelectorAll('body *').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width <= 0) return;
        if (getComputedStyle(el).position === 'fixed') return;
        if (r.right > window.innerWidth + 1 || r.left < -1) {
          over.push(el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className ? '.' + String(el.className).split(' ')[0] : ''));
        }
      });
      return { over, scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth };
    });
    /* Avant correction : 9 elements du hero coupes de 14 px a droite, sans
       aucun ascenseur (body a overflow-x:hidden). */
    expect(m.over).toEqual([]);
    expect(m.scrollW).toBeLessThanOrEqual(m.innerW);
  });
});