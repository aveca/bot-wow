#!/usr/bin/env node
/**
 * hero-challenge-cta.test.mjs — hero douleur→résultat, CTA primaire
 * gratuit companion, secondaire prix buy (micro-cycle 2026-12-28).
 * Remplace l'ancien contrat « défi de route » : le challenge est retiré
 * du hero EN/FR. Vérifie l'ordre des CTA (gratuit d'abord, prix ensuite),
 * les deux prix 9/29, information seulement / jamais un bot, skip-link
 * vers #main et lazy sur les images après la première.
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

console.log('=== HERO : DOULEUR→RÉSULTAT, GRATUIT D\'ABORD ===');

for (const c of [
  { page: 'index.html', companionHref: './companion', freeText: 'Try the free companion — 4 spots',
    priceLabel: 'Studio 29,00 € once', mbarText: 'Planner 9 € once',
    pain: 'Spots scattered?', result: 'Margin known.', notBot: 'not a bot' },
  { page: 'fr/index.html', companionHref: './companion', freeText: 'Essayer le compagnon gratuit — 4 spots',
    priceLabel: 'Studio 29,00 € une fois', mbarText: 'Planner 9 € une fois',
    pain: 'Spots éparpillés ?', result: 'Marge connue.', notBot: 'pas un bot' },
]) {
  const html = read(c.page);
  const hero = html.slice(html.indexOf('id="hero"'), html.indexOf('</section>', html.indexOf('id="hero"')));
  check(`${c.page} : douleur→résultat au H1`, hero.includes(c.pain) && hero.includes(c.result)
    && hero.indexOf(c.pain) < hero.indexOf(c.result));
  check(`${c.page} : CTA primaire gratuit companion`,
    hero.includes(`href="${c.companionHref}" data-track="cta_click" data-cta-id="hero-companion-free">${c.freeText}</a>`));
  check(`${c.page} : CTA secondaire prix buy après le gratuit`,
    hero.includes('data-cta-id="hero-status"')
    && hero.indexOf('hero-companion-free') < hero.indexOf('hero-status'));
  check(`${c.page} : challenge retiré du hero`,
    !/challenge|défi de route|hero-demo/.test(hero));
  check(`${c.page} : information seulement, jamais un bot`, hero.includes(c.notBot));
  check(`${c.page} : prix Planner présent, bloc prix hero non répété`,
    html.includes('Planner 9') && !html.includes('hero__price-value">9,00 €'));
  check(`${c.page} : H1 lisible dès le 1er rendu, image éclaircie`,
    html.includes('.pixel-hero .hero__title{color:#ffffff;opacity:1}')
    && html.includes('filter:brightness(1.28)'));
  check(`${c.page} : prix hero Studio affiché`, html.includes(c.priceLabel));
  check(`${c.page} : sticky mobile signature prix+once`,
    html.includes('data-cta-id="mbar-status"') && html.includes(`>${c.mbarText}</a>`));
  check(`${c.page} : aucun prix fantôme 20 €`, !/20\s?€/.test(html));
  check(`${c.page} : skip-link vers #main`,
    html.includes('<a class="skip-link" href="#main">') && html.includes('<main id="main">'));
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  check(`${c.page} : 2e image et suivantes en lazy, 1re eager`,
    imgs.length >= 2 && !imgs[0].includes('loading=')
    && imgs.slice(1).every((i) => i.includes('loading="lazy"')),
    imgs.join(' | '));
}

// ES home (2026-12-29) : seule locale sans aucun lien companion — le funnel
// gratuit -> buy y était coupé. Même contrat que EN/FR : CTA gratuit primaire
// vers le companion (../companion, pas de companion ES), prix buy ensuite.
{
  const html = read('es/index.html');
  const hero = html.slice(html.indexOf('id="hero"'), html.indexOf('</section>', html.indexOf('id="hero"')));
  check('es/index.html : CTA primaire gratuit companion',
    hero.includes('href="../companion" data-track="cta_click" data-cta-id="hero-companion-free">Probar el compañero gratuito — 4 spots</a>'));
  check('es/index.html : CTA secondaire prix buy après le gratuit',
    hero.includes('data-cta-id="hero-status"')
    && hero.indexOf('hero-companion-free') < hero.indexOf('hero-status'));
  check('es/index.html : prix 9/29 une fois inchangés dans le hero',
    hero.includes('Planner 9 € una vez · Studio 29 € una vez'));
}

console.log(failures === 0 ? '\nHERO GRATUIT D\'ABORD : OK' : `\nHERO GRATUIT D'ABORD : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
