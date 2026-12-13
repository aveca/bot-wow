#!/usr/bin/env node
/**
 * tests/es-homepage-jsonld.test.mjs
 *
 * Garde-fou de la tache 44 (suite de l'audit de la tache 43) : l'accueil
 * espagnol (es/index.html) portait encore un ancien JSON-LD
 * Product/Offer/PreOrder avec un prix isole, incoherent avec le modele
 * commercial actuel (Planner 9,00 € / Studio 29,00 € en vente par Payment
 * Links, pas de precommande) et avec les autres accueils localises qui
 * servent uniquement WebPage + FAQPage.
 *
 * Verifie que es/index.html :
 *   1. garde un JSON-LD valide, uniquement WebPage + FAQPage ;
 *   2. n'expose aucun Product/Offer/PreOrder, aucun prix ni disponibilite ;
 *   3. a une URL WebPage egale au canonical ;
 *   4. conserve le contenu visible (les deux prix reels restent affiches).
 *
 * Aucun prix, Payment Link, checkout, paiement ou secret modifie.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let failures = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name}${detail ? ' - ' + detail : ''}`); }
};

const html = read('es/index.html');
const head = html.slice(0, html.indexOf('</head>'));
const body = html.slice(html.indexOf('</head>'));
const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];

check('es/index.html : canonical', canonical === 'https://bot-wow.com/es/', canonical || '(absent)');

/* 1. JSON-LD du <head> : deux blocs, valides, WebPage + FAQPage. */
const blocks = [...head.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  .map((m) => m[1].trim());
check('es/index.html : deux blocs JSON-LD', blocks.length === 2, `(${blocks.length})`);

const parsed = [];
blocks.forEach((raw, i) => {
  let data = null;
  try { data = JSON.parse(raw); } catch { /* JSON invalide : data reste null */ }
  check(`JSON-LD [${i}] valide`, Boolean(data));
  if (data) parsed.push(data);
});

const types = parsed.map((d) => d['@type']);
check('JSON-LD : contexte schema.org', parsed.length === 2 && parsed.every((d) => d['@context'] === 'https://schema.org'));
check('JSON-LD : types WebPage + FAQPage uniquement',
  types.length === 2 && types.includes('WebPage') && types.includes('FAQPage'), types.join(', '));

/* 2. Aucun reste du modele Product/PreOrder, aucun prix. */
const ldText = blocks.join('\n');
check('JSON-LD : aucun Product/Offer',
  !/"@type"\s*:\s*"(?:Product|Offer|AggregateOffer)"/.test(ldText) && !/"offers"\s*:/.test(ldText));
check('JSON-LD : aucun PreOrder ni disponibilite',
  !/PreOrder/.test(ldText) && !/"availability"\s*:/.test(ldText));
check('JSON-LD : aucun prix, note ou avis',
  !/"(?:price|priceCurrency|aggregateRating|review)"\s*:/.test(ldText));
check('JSON-LD : aucun montant monetaire',
  !/\d+[.,]\d{2}\s*(?:€|EUR)|\bEUR\b\s*\d|\d\s*€/.test(ldText));
check('page : aucune microdata Product/Offer',
  !/itemtype="https?:\/\/schema\.org\/(?:Product|Offer)"/.test(html) && !/itemprop="(?:price|availability)"/.test(html));

/* 3. L'URL du WebPage est le canonical de la page. */
const webPage = parsed.find((d) => d['@type'] === 'WebPage');
check('WebPage : url = canonical', Boolean(webPage) && webPage.url === canonical, `${webPage && webPage.url} / ${canonical}`);

const faq = parsed.find((d) => d['@type'] === 'FAQPage');
check('FAQPage : questions et reponses completes',
  Boolean(faq) && Array.isArray(faq.mainEntity) && faq.mainEntity.length >= 2 &&
  faq.mainEntity.every((q) => q['@type'] === 'Question' && q.name &&
    q.acceptedAnswer && q.acceptedAnswer['@type'] === 'Answer' && q.acceptedAnswer.text));

/* 4. Le contenu visible n'a pas bouge : les deux prix reels restent affiches. */
check('page : prix visibles Planner et Studio conserves',
  body.includes('9,00 €') && body.includes('29,00 €'));

console.log(failures ? `\nES HOMEPAGE JSON-LD : ${failures} ECHEC(S)` : '\nES HOMEPAGE JSON-LD : OK');
process.exit(failures ? 1 : 0);
