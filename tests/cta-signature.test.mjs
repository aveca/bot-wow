#!/usr/bin/env node
/**
 * cta-signature.test.mjs — signature CTA achat unique (2026-12-21).
 * Baseline main 64bb4338 : au moins 5 recettes de bouton primaire
 * (btn-gold, btn-gold+btn-lg, btn-ghost, .cta guides, .button guides,
 * lien nu Studio démo) et points de décision sans prix : hero/final/
 * sticky mobile « See the offers » 8 locales, product « Choose Planner »
 * sans prix, FAQ/compare réserve sans prix.
 * Signature : marqueur btn-buy (btn-buy--studio en secondaire), visuel
 * or/ghost existant, libellé prix + once/une fois (mot de la locale),
 * data-track=cta_click et data-cta-id inchangés (continuité KPI J+7 :
 * clics par surface/locale, part Studio via les ids *-studio).
 * Prix inchangés : Planner 9 € / Studio 29 € une fois, information
 * seulement, clé automatique par e-mail, aucune promesse 24 h.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');
let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}
console.log('=== CTA : SIGNATURE ACHAT UNIQUE ===');
const ONCE = { en:'once', fr:'une fois', de:'einmal', es:'una vez', it:'una volta',
               pl:'raz', 'pt-br':'uma vez', ru:'один раз' };
function anchor(html, id) {
  const m = html.match(new RegExp(`<a\\b([^>]*data-cta-id="${id}"[^>]*)>([\\s\\S]*?)</a>`));
  return m ? { attrs: m[1], label: m[2].replace(/<[^>]+>/g, '').trim() } : null;
}
function expect(page, id, priceRe, onceWord) {
  const a = anchor(read(page), id);
  check(`${page} ${id} : signature btn-buy trackée prix+once`,
    !!a && /class="[^"]*\bbtn-buy\b/.test(a.attrs)
      && a.attrs.includes('data-track="cta_click"')
      && priceRe.test(a.label) && a.label.includes(onceWord),
    a ? `label="${a.label}" attrs=${a.attrs.slice(0, 120)}` : 'ancre absente');
}
for (const [loc, page] of Object.entries({ en:'index.html', fr:'fr/index.html',
    de:'de/index.html', es:'es/index.html', it:'it/index.html', pl:'pl/index.html',
    'pt-br':'pt-br/index.html', ru:'ru/index.html' })) {
  expect(page, 'hero-status', /9 €/, ONCE[loc]);
  expect(page, 'final-status', /29 €/, ONCE[loc]);
  expect(page, 'mbar-status', /9 €/, ONCE[loc]);
  expect(page, 'planner-buy', /9,00 €/, ONCE[loc]);
  expect(page, 'studio-buy', /29,00 €/, ONCE[loc]);
}
for (const [loc, pre] of [['en',''],['fr','fr/']]) {
  const o = ONCE[loc];
  expect(pre+'demo.html', 'demo-after-round-planner', /9 €/, o);
  expect(pre+'demo.html', 'demo-after-round-studio', /29 €/, o);
  expect(pre+'demo.html', 'quests-offer', /9,00 €/, o);
  expect(pre+'demo.html', 'demo-mid-offers', /9,00 €/, o);
  expect(pre+'demo.html', 'demo-offers', /29 €/, o);
  expect(pre+'faq.html', 'faq-reserve', /9 €/, o);
  expect(pre+'faq.html', 'faq-close-planner', /9 €/, o);
  expect(pre+'faq.html', 'faq-close-studio', /29 €/, o);
  expect(pre+'compare.html', 'compare-hero-offers', /29 €/, o);
  expect(pre+'compare.html', 'compare-close-planner', /9 €/, o);
  expect(pre+'compare.html', 'compare-close-studio', /29 €/, o);
  expect(pre+'compare.html', 'compare-reserve', /9 €/, o);
  expect(pre+'compare.html', 'mbar-reserve', /9 €/, o);
  expect(pre+'product.html', 'product-planner-buy', /9 €/, o);
  expect(pre+'product.html', 'product-studio-buy', /29 €/, o);
  expect(pre+'product.html', 'product-why-buy', /29 €/, o);
  expect(pre+'product.html', 'product-offers', /9 €/, o);
  expect(pre+'product.html', 'product-nav-offers', /9 €/, o);
  // Recovery/closing restants EN/FR (2026-12-21 soir) : abandon Stripe,
  // registre modules et 404 portaient un CTA sans prix (« Back to the
  // offers », « Check purchase status », accueil/démo seuls).
  expect(pre+'cancel.html', 'cancel-close-planner', /9 €/, o);
  expect(pre+'cancel.html', 'cancel-close-studio', /29 €/, o);
  expect(pre+'modules.html', 'modules-close-planner', /9 €/, o);
  expect(pre+'modules.html', 'modules-close-studio', /29 €/, o);
  expect(pre+'404.html', 'notfound-offers', /29 €/, o);
}
for (const id of ['guides-offers-planner','guides-close-planner','guides-gbar-buy'])
  expect('guides/index.html', id, /9 €/, 'once');
expect('guides/index.html', 'guides-close-studio', /29 €/, 'once');
for (const [page, p] of [['guides/wow-fishing-route-planner/index.html','guide-route'],
                         ['guides/fish-without-a-bot/index.html','guide-manual']]) {
  expect(page, `${p}-close-planner`, /9 €/, 'once');
  expect(page, `${p}-close-studio`, /29 €/, 'once');
  expect(page, `${p}-gbar-buy`, /9 €/, 'once');
  check(`${page} : CSS signature inline présente`, read(page).includes('.btn-buy {'));
}
// Maillage décision guides<->compare (2026-12-21 soir) : le hub et le
// guide route ne liaient pas /compare, compare ne liait ni le guide
// route/marge ni le hub, et le CTA offres du guide route était sans prix.
expect('guides/index.html', 'hub-compare', /9 €/, 'once');
expectHref('guides/index.html', 'hub-compare', '../compare');
expect('guides/wow-fishing-route-planner/index.html', 'guide-route-offers-planner', /9 €/, 'once');
expect('guides/wow-fishing-route-planner/index.html', 'guide-route-close-compare', /9 €/, 'once');
expectHref('guides/wow-fishing-route-planner/index.html', 'guide-route-close-compare', '../../compare');
for (const [id, href] of [['compare-guide-route','./guides/wow-fishing-route-planner/'],
                          ['compare-guide-manual','./guides/fish-without-a-bot/'],
                          ['compare-guides-hub','./guides/']]) {
  const a = anchor(read('compare.html'), id);
  check(`compare.html ${id} : lien guide tracké ${href}`,
    !!a && a.attrs.includes(`href="${href}"`) && a.attrs.includes('data-track="cta_click"'),
    a ? `attrs=${a.attrs.slice(0, 140)}` : 'ancre absente');
}
check('guides/index.html : CSS signature inline présente',
  read('guides/index.html').includes('.btn-buy {'));

// Locales QA5 (2026-12-21 soir) : les CTA product de/es/it/pl/pt-br/ru
// pointaient vers la page EN ou sans prix, le hero des 7 index non-EN et
// fr/demo quests-offer vers le buy EN, es/faq sans bloc de clôture prix,
// fr/product vers la démo EN. Garde : signature + href local partout.
function expectHref(page, id, href) {
  const a = anchor(read(page), id);
  check(`${page} ${id} : href local ${href}`,
    !!a && a.attrs.includes(`href="${href}"`),
    a ? `attrs=${a.attrs.slice(0, 140)}` : 'ancre absente');
}
for (const loc of ['de','es','it','pl','pt-br','ru']) {
  const page = `${loc}/product.html`, o = ONCE[loc];
  expect(page, 'product-nav-offers', /9 €/, o);
  expect(page, 'product-planner-buy', /9 €/, o);
  expect(page, 'product-studio-buy', /29 €/, o);
  expect(page, 'product-why-buy', /29 €/, o);
  expect(page, 'product-offers', /9 €/, o);
  expectHref(page, 'product-nav-offers', `https://bot-wow.com/${loc}/buy`);
  expectHref(page, 'product-planner-buy', `https://bot-wow.com/${loc}/buy`);
  expectHref(page, 'product-studio-buy', `https://bot-wow.com/${loc}/buy`);
  expectHref(page, 'product-why-buy', './buy#buy');
  expectHref(page, 'product-offers', `https://bot-wow.com/${loc}/buy`);
  check(`${page} : plus de CTA « voir en anglais » vers /product EN`,
    !/data-cta-id="product-[^"]*"[^>]*>(Auf Englisch|Vedi in inglese|Zobacz po angielsku|Ver em inglês|Посмотреть на английском)/.test(read(page)));
}
for (const loc of ['fr','de','es','it','pl','pt-br','ru'])
  expectHref(`${loc}/index.html`, 'hero-status', './buy#buy');
expectHref('fr/demo.html', 'quests-offer', './buy#buy');
expect('es/faq.html', 'faq-close-planner', /9 €/, ONCE.es);
expect('es/faq.html', 'faq-close-studio', /29 €/, ONCE.es);
expectHref('es/faq.html', 'faq-close-planner', './buy#buy');
expectHref('es/faq.html', 'faq-close-studio', './buy#buy');
check('fr/product.html : démo FR (plus de lien démo EN)',
  !read('fr/product.html').includes('href="https://bot-wow.com/demo"')
  && read('fr/product.html').includes('href="https://bot-wow.com/fr/demo"'));
check('pt-br/buy.html : lang="pt-BR" comme les autres pages pt-br',
  read('pt-br/buy.html').includes('<html lang="pt-BR">'));
for (const page of ['guides/index.html','guides/fish-without-a-bot/index.html',
                    'guides/wow-fishing-route-planner/index.html']) {
  const html = read(page);
  check(`${page} : hreflang en + x-default présents`,
    html.includes('hreflang="en"') && html.includes('hreflang="x-default"'));
}

// Aucun libellé décision sans prix restant sur les surfaces traitées.
for (const page of ['index.html','fr/index.html','compare.html','fr/compare.html',
                    'faq.html','fr/faq.html','product.html','fr/product.html']) {
  const html = read(page);
  check(`${page} : plus de CTA or « See/Voir les offres » sans prix`,
    !/btn-gold[^>]*>(See the offers|Voir les offres)</.test(html));
}
console.log(failures === 0 ? '\nCTA SIGNATURE : OK' : `\nCTA SIGNATURE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
