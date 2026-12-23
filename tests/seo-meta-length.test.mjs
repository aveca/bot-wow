#!/usr/bin/env node
/**
 * tests/seo-meta-length.test.mjs - longueur des balises SEO des pages
 * commerciales prioritaires (celles qui vendent).
 *
 * RAISON : un title de 84 caracteres et des descriptions de 195-311
 * caracteres sont tronques dans les resultats de recherche. Mesure du
 * 2026-12-10 : accueil EN 84, produit EN/FR 195/212, pages buy localisees
 * jusqu'a 311.
 *
 * SEUILS : title <= 65 caracteres ; description entre 70 et 160.
 * PERIMETRE : les 8 pages d'achat (toutes langues) + les 8 accueils et
 * les 8 pages produit (en, fr, de, es, it, pl, pt-br, ru) + les pages EN/FR
 * comparaison, demo et guides + le backlog SEO 2026-12-13 (modules EN/FR,
 * features EN, positionnement, 404 EN/FR, docs commercial-reset et mobile,
 * docs license EN/FR).
 * Restent hors perimetre : les variantes ab et les autres pages legal.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BUY = ['buy.html', 'fr/buy.html', 'de/buy.html', 'es/buy.html', 'it/buy.html', 'pl/buy.html', 'pt-br/buy.html', 'ru/buy.html'];
const LANGS = ['', 'fr/', 'de/', 'es/', 'it/', 'pl/', 'pt-br/', 'ru/'];
/* Accueil + page produit dans chacune des 8 langues publiees. */
const LOCALES = LANGS.flatMap((lang) => [`${lang}index.html`, `${lang}product.html`]);
const KEY = ['compare.html', 'fr/compare.html', 'demo.html', 'fr/demo.html',
  'guides/wow-fishing-route-planner/index.html', 'guides/fish-without-a-bot/index.html',
  'guides/wow-fishing-profit-calculator/index.html', 'fr/guides/wow-fishing-profit-calculator/index.html',
  'guides/choose-wow-fishing-spots/index.html', 'fr/guides/choose-wow-fishing-spots/index.html', 'guides/index.html'];
/* Backlog SEO 2026-12-13 : pages hors seuil du scan 2026-12-10, corrigees
 * par troncature a une frontiere de phrase. */
const BACKLOG = ['modules.html', 'fr/modules.html', 'features.html', 'positionnement.html',
  '404.html', 'fr/404.html', 'docs/commercial-reset/index.html', 'docs/mobile/index.html',
  'docs/license.html', 'docs/fr/license.html'];
const MAX_TITLE = 65;
const MAX_DESC = 160;
const MIN_DESC = 70;

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log('  ok   ' + name);
  else { failures += 1; console.log('  FAIL ' + name + (detail ? ' ' + detail : '')); }
}

console.log('=== SEO : longueur des balises des pages commerciales ===');
for (const file of [...BUY, ...LOCALES, ...KEY, ...BACKLOG]) {
  const html = readFileSync(join(ROOT, file), 'utf8');
  const title = (html.match(/<title>(.*?)<\/title>/s) || [])[1] || '';
  const desc = (html.match(/<meta name="description" content="(.*?)">/s) || [])[1] || '';
  const ogTitle = (html.match(/<meta property="og:title" content="(.*?)">/s) || [])[1] || '';
  check(`${file} : title present et <= ${MAX_TITLE}`, title.length > 0 && title.length <= MAX_TITLE, `(${title.length})`);
  check(`${file} : description ${MIN_DESC}-${MAX_DESC}`, desc.length >= MIN_DESC && desc.length <= MAX_DESC, `(${desc.length})`);
  check(`${file} : og:title present`, ogTitle.length > 0);
}

console.log('');
console.log(failures === 0 ? 'SEO BALISES : OK' : 'SEO BALISES : ' + failures + ' ECHEC(S)');
process.exit(failures === 0 ? 0 : 1);
