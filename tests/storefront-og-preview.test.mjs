#!/usr/bin/env node
/**
 * storefront-og-preview.test.mjs — l'aperçu de partage (Open Graph +
 * carte Twitter) des pages vitrines publiques doit être complet.
 *
 * POURQUOI CE TEST
 * Mesure réelle du 2026-12-06 sur `origin/main` (`c8aaa6d`) :
 * `og:image` n'existait que sur 16 pages (les accueils et les pages
 * d'achat des 8 locales). Quatre pages vitrines publiques n'avaient
 * AUCUN bloc Open Graph (`features.html`, `faq.html`, `demo.html`,
 * `companion.html`) et deux n'avaient ni image ni carte Twitter
 * (`product.html`, `compare.html`) : un lien partagé s'affichait sans
 * visuel, donc moins cliqué, donc moins de trafic qualifié.
 *
 * RÈGLE VÉRIFIÉES (pages ciblées)
 *   - og:title / og:description / og:url présents et non vides ;
 *   - og:url identique au `<link rel="canonical">` : un décalage
 *     donnerait un aperçu pointant vers une autre URL ;
 *   - og:image en URL ABSOLUE https (une URL relative est ignorée par
 *     les plates-formes : défaut classique) ;
 *   - og:image UNIQUE (un doublon laisse la plate-forme choisir) ;
 *   - og:image:secure_url / :type / :width / :height cohérents ;
 *   - twitter:card = summary_large_image et twitter:image sur le même
 *     asset que og:image ;
 *   - l'asset référencé EXISTE et mesure réellement 1200x630 : les
 *     octets IHDR sont lus dans le fichier, ce n'est pas une supposition.
 *
 * NON-RÉGRESSION
 * Les 16 pages déjà conformes (8 accueils + 8 pages d'achat) sont
 * revérifiées : la correction ne doit pas les dégrader.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/^\uFEFF/, '');

let failures = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log('  ok   ' + name);
  else { failures += 1; console.log('  FAIL ' + name + ' ' + detail); }
};

console.log('=== APERCU DE PARTAGE DES PAGES VITRINES (Open Graph / Twitter) ===');

/* 1. L'asset partagé est réel : octets IHDR lus dans le fichier. */
const IMG_URL = 'https://bot-wow.com/assets/pixel/og-botwow.png';
const IMG_REL = 'assets/pixel/og-botwow.png';
const png = fs.readFileSync(path.join(ROOT, IMG_REL));
check('asset og present et signature PNG', png.subarray(0, 8).toString('hex') === '89504e470d0a1a0a');
check('asset og mesure 1200x630', png.readUInt32BE(16) === 1200 && png.readUInt32BE(20) === 630,
  `mesure ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);

/* 2. Les pages vitrines qui préparent l'achat. */
const TARGETS = [
  'features.html', 'faq.html', 'demo.html', 'companion.html',
  'product.html', 'compare.html',
];
for (const p of TARGETS) {
  const html = read(p);
  const canon = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1] || '';
  const ogUrl = (html.match(/<meta property="og:url" content="([^"]+)"/) || [])[1] || '';
  check(`${p} canonical present`, canon.length > 0);
  check(`${p} og:url identique au canonical`, ogUrl === canon, `${ogUrl} != ${canon}`);
  for (const [tag, label] of [['og:title', 'titre'], ['og:description', 'description']]) {
    const value = (html.match(new RegExp(`<meta property="${tag}" content="([^"]*)"`)) || [])[1];
    check(`${p} og:${label} non vide`, typeof value === 'string' && value.trim().length > 0);
  }
  const images = html.match(/<meta property="og:image" content="[^"]*"/g) || [];
  check(`${p} og:image unique`, images.length === 1, `${images.length} balise(s)`);
  const image = (images[0] || '').replace('<meta property="og:image" content="', '').replace(/"$/, '');
  check(`${p} og:image en URL absolue https`, image.startsWith('https://'), image);
  check(`${p} og:image = asset reellement servi`, image === IMG_URL, image);
  check(`${p} og:image:secure_url coherent`, html.includes(`<meta property="og:image:secure_url" content="${IMG_URL}">`));
  check(`${p} og:image:type = image/png`, html.includes('<meta property="og:image:type" content="image/png">'));
  check(`${p} og:image:width = 1200`, html.includes('<meta property="og:image:width" content="1200">'));
  check(`${p} og:image:height = 630`, html.includes('<meta property="og:image:height" content="630">'));
  check(`${p} og:image:alt present`, /<meta property="og:image:alt" content="[^"]+"/.test(html));
  check(`${p} twitter:card = summary_large_image`, html.includes('<meta name="twitter:card" content="summary_large_image">'));
  const twitterImages = html.match(/<meta name="twitter:image" content="[^"]*"/g) || [];
  check(`${p} twitter:image unique`, twitterImages.length === 1, `${twitterImages.length} balise(s)`);
  check(`${p} twitter:image = meme asset que og:image`, (twitterImages[0] || '').includes(IMG_URL));
}

/* 3. Non-régression : les 16 pages déjà conformes le restent. */
const HOMES = ['', 'fr/', 'de/', 'es/', 'it/', 'pl/', 'pt-br/', 'ru/'].map((d) => `${d}index.html`);
const BUYS = ['', 'fr/', 'de/', 'es/', 'it/', 'pl/', 'pt-br/', 'ru/'].map((d) => `${d}buy.html`);
for (const p of HOMES) {
  const html = read(p);
  check(`${p} og:image conserve`, html.includes(`<meta property="og:image" content="${IMG_URL}">`));
  check(`${p} twitter:card conserve`, html.includes('<meta name="twitter:card" content="summary_large_image">'));
}
for (const p of BUYS) {
  const html = read(p);
  check(`${p} og:image conserve`, html.includes(`<meta property="og:image" content="${IMG_URL}">`));
  // WOW-DA 2026-12-20 : les /buy n'avaient AUCUNE carte Twitter (audit live).
  check(`${p} twitter:card = summary_large_image`, html.includes('<meta name="twitter:card" content="summary_large_image">'));
  check(`${p} twitter:image = meme asset que og:image`, html.includes(`<meta name="twitter:image" content="${IMG_URL}">`));
}

console.log(failures ? `\nAPERCU DE PARTAGE : ${failures} ECHEC(S)` : '\nAPERCU DE PARTAGE : OK');
process.exit(failures ? 1 : 0);