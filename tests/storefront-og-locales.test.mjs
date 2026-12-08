#!/usr/bin/env node
/**
 * storefront-og-locales.test.mjs — les pages vitrines localisées doivent
 * préparer un aperçu de partage COMPLET (Open Graph + carte Twitter).
 *
 * POURQUOI CE TEST
 * Mesure réelle du 2026-12-06 sur le LIVE (prod `625a9dcd`, base `c8aaa6d`) :
 * sur 90 pages HTML du sitemap, 75 n'avaient AUCUN `og:image` et 81 aucune
 * carte Twitter ; les 7 accueils localisés annonçaient
 * `twitter:card = summary_large_image` SANS `twitter:image` — une carte
 * dégradée garantie à chaque partage. Un lien partagé sans visuel est moins
 * cliqué : c'est du trafic qualifié perdu avant même d'arriver sur le site.
 *
 * RÈGLES VÉRIFIÉES (40 pages du périmètre)
 *   - og:title / og:description / og:url présents et non vides ;
 *   - og:url identique au `<link rel="canonical">` ;
 *   - og:image en URL ABSOLUE https (une relative est ignorée) et UNIQUE ;
 *   - og:image = l'asset RÉELLEMENT servi (assets/pixel/og-botwow.png) ;
 *   - twitter:card = summary_large_image ET twitter:image sur le même asset ;
 *   - sur les 33 pages vitrines : og:type / og:site_name / og:image:secure_url /
 *     :type / :width / :height cohérents ;
 *   - sur les 7 accueils : twitter:image = l'asset déjà utilisé par la page.
 *
 * NON-RÉGRESSION
 * Les pages déjà conformes hors périmètre (8 pages d'achat + l'accueil EN)
 * sont revérifiées : la correction ne doit pas les dégrader.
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

console.log('=== APERCU DE PARTAGE LOCALISE (Open Graph / Twitter) ===');

/* 1. L'asset partagé est réel : octets IHDR lus dans le fichier. */
const IMG_URL = 'https://bot-wow.com/assets/pixel/og-botwow.png';
const IMG_REL = 'assets/pixel/og-botwow.png';
const png = fs.readFileSync(path.join(ROOT, IMG_REL));
check('asset og present et signature PNG', png.subarray(0, 8).toString('hex') === '89504e470d0a1a0a');
check('asset og mesure 1200x630', png.readUInt32BE(16) === 1200 && png.readUInt32BE(20) === 630,
  `mesure ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);

/* 2. Les 33 pages vitrines corrigées (périmètre figé, hors achat/legal/docs/guides). */
const VITRINES = [
  'compatibility.html', 'fishing.html', 'getting-started.html', 'modules.html', 'roadmap.html',
  'fr/compare.html', 'fr/compatibility.html', 'fr/demo.html', 'fr/faq.html', 'fr/features.html',
  'fr/fishing.html', 'fr/getting-started.html', 'fr/modules.html', 'fr/product.html', 'fr/roadmap.html',
  'de/features.html', 'de/product.html', 'de/faq.html',
  'es/features.html', 'es/product.html', 'es/faq.html',
  'it/features.html', 'it/product.html', 'it/faq.html',
  'pl/features.html', 'pl/product.html', 'pl/faq.html',
  'pt-br/features.html', 'pt-br/product.html', 'pt-br/faq.html',
  'ru/features.html', 'ru/product.html', 'ru/faq.html',
];
/* 3. Les 7 accueils localisés : carte annoncée sans image au départ. */
const HOMES = ['fr/', 'de/', 'es/', 'it/', 'pl/', 'pt-br/', 'ru/'].map((d) => `${d}index.html`);

for (const p of VITRINES) {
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
  check(`${p} og:type = website`, html.includes('<meta property="og:type" content="website">'));
  check(`${p} og:site_name = BOT-WOW`, html.includes('<meta property="og:site_name" content="BOT-WOW">'));
  check(`${p} og:image:secure_url coherent`, html.includes(`<meta property="og:image:secure_url" content="${IMG_URL}">`));
  check(`${p} og:image:type = image/png`, html.includes('<meta property="og:image:type" content="image/png">'));
  check(`${p} og:image:width = 1200`, html.includes('<meta property="og:image:width" content="1200">'));
  check(`${p} og:image:height = 630`, html.includes('<meta property="og:image:height" content="630">'));
  check(`${p} twitter:card = summary_large_image`, html.includes('<meta name="twitter:card" content="summary_large_image">'));
  const twitterImages = html.match(/<meta name="twitter:image" content="[^"]*"/g) || [];
  check(`${p} twitter:image unique`, twitterImages.length === 1, `${twitterImages.length} balise(s)`);
  check(`${p} twitter:image = meme asset que og:image`, (twitterImages[0] || '').includes(IMG_URL));
}

for (const p of HOMES) {
  const html = read(p);
  const ownImage = (html.match(/<meta property="og:image" content="([^"]+)"/) || [])[1] || '';
  const twitterImages = html.match(/<meta name="twitter:image" content="([^"]*)"/g) || [];
  check(`${p} twitter:card = summary_large_image`, html.includes('<meta name="twitter:card" content="summary_large_image">'));
  check(`${p} twitter:image unique`, twitterImages.length === 1, `${twitterImages.length} balise(s)`);
  check(`${p} twitter:image = meme asset que og:image`, (twitterImages[0] || '').includes(ownImage) && ownImage.length > 0, ownImage);
  check(`${p} og:image conserve`, ownImage === IMG_URL, ownImage);
}

/* 4. Non-régression : les pages conformes hors périmètre restent conformes. */
const BUYS = ['', 'fr/', 'de/', 'es/', 'it/', 'pl/', 'pt-br/', 'ru/'].map((d) => `${d}buy.html`);
for (const p of BUYS) {
  check(`${p} og:image conserve`, read(p).includes(`<meta property="og:image" content="${IMG_URL}">`));
}
{
  const html = read('index.html');
  check('index.html og:image conserve', html.includes(`<meta property="og:image" content="${IMG_URL}">`));
  check('index.html twitter:image conserve', html.includes(`<meta name="twitter:image" content="${IMG_URL}">`));
}

console.log(failures ? `\nAPERCU LOCALISE : ${failures} ECHEC(S)` : '\nAPERCU LOCALISE : OK');
process.exit(failures ? 1 : 0);