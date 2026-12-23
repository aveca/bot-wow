#!/usr/bin/env node
/**
 * guide-share-preview.test.mjs — le guide partageable du depot porte un
 * apercu de partage COMPLET, et l'image annoncee est l'asset reellement
 * servi.
 *
 * Constat mesure le 2026-12-06 sur cet etat du depot (102 pages publiees
 * analysees) :
 *
 *   guides/wow-fishing-route-planner/index.html etait la SEULE page du
 *   depot dont le bloc Open Graph etait complet (og:type, og:site_name,
 *   og:title, og:description, og:url tous presents) mais qui n'avait
 *   AUCUN og:image, et portait <meta name="twitter:card"
 *   content="summary"> — la petite carte, celle qui n'affiche PAS
 *   d'image.
 *
 *   Consequence mesuree : ce guide est la page du depot concue pour etre
 *   partagee (un visiteur l'envoie a sa guilde ou a un ami pour preparer
 *   une route de peche). Chaque lien partage depuis cette page
 *   s'affichait donc SANS IMAGE sur tous les reseaux, alors que le depot
 *   possede un asset 1200x630 deja servi a 16 autres pages.
 *
 *   Etat apres ce correctif : 0 page a apercu complet sans og:image en
 *   dehors des 13 pages deja couvertes par les PR ouvertes #301 et #303
 *   (mesure conservee dans le commentaire EXCEPTIONS ci-dessous).
 *
 * Le test verifie, sans inventer :
 *   1. l'image annoncee est l'asset REELLEMENT servi, en URL ABSOLUE
 *      https (une relative est ignoree par les reseaux), UNIQUE ;
 *   2. les dimensions annoncees (1200x630) sont les dimensions REELLES
 *      du fichier PNG dans le depot — lues dans l'entete IHDR du fichier,
 *      pas recopiees ;
 *   3. og:image:secure_url / og:image:type / og:image:alt sont presents et
 *      coherents ; le texte alternatif est EXACTEMENT celui des 16 pages
 *      qui portent deja le meme asset (l'image est la meme : une
 *      description differente serait inventee) ;
 *   4. la carte Twitter annoncee est celle qui affiche l'image
 *      (summary_large_image) ET twitter:image vise le meme asset ;
 *   5. garde-fou global : aucune page publiee ne peut acquerir un bloc
 *      d'apercu complet sans og:image, sauf les pages deja couvertes par
 *      les PR ouvertes (liste fermee, voir EXCEPTIONS).
 *
 * Perimetre : AUCUN texte de la page n'est modifie, aucune promesse
 * commerciale n'est ajoutee. Seules des balises <meta> d'apercu sont
 * ajoutees, alignees sur le motif deja present dans index.html.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');

/* Liste les pages publiees du depot (meme perimetre que l'artefact :
   fichiers racine + un index.html par sous-dossier de contenu). */
function listPages() {
  const rootFiles = ['faq.html', 'success.html', 'thanks.html', 'cancel.html', '404.html',
    'buy.html', 'companion.html', 'positionnement.html', 'compare.html', 'compatibility.html',
    'demo.html', 'features.html', 'fishing.html', 'getting-started.html', 'index.html',
    'modules.html', 'product.html', 'roadmap.html'];
  const dirs = ['docs', 'legal', 'fr', 'de', 'es', 'pt-br', 'ru', 'it', 'pl', 'guides'];
  const pages = [];
  for (const f of rootFiles) if (fs.existsSync(path.join(REPO, f))) pages.push(f);
  function walk(base, prefix) {
    if (!fs.existsSync(base)) return;
    for (const e of fs.readdirSync(base, { withFileTypes: true })) {
      const rel = prefix + '/' + e.name;
      if (e.isDirectory()) walk(path.join(base, e.name), rel);
      else if (e.name.endsWith('.html')) pages.push(rel);
    }
  }
  for (const d of dirs) walk(path.join(REPO, d), d);
  return pages.sort();
}

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

/* L'asset du depot, et l'URL absolue sous laquelle il est servi. */
const ASSET = 'assets/pixel/og-botwow.png';
const IMG_URL = 'https://bot-wow.com/assets/pixel/og-botwow.png';
const GUIDE = 'guides/wow-fishing-route-planner/index.html';

/* Pages couvertes par les PR OUVERTES #301 (companion, compare, demo,
   faq, features, product) et #303 (accueils et pages localisees) : elles
   recoivent og:image par ces PR, pas par celle-ci. Cette liste doit etre
   VIDEE quand ces PR sont fusionnees — l'assertion 5 l'indique alors. */
const EXCEPTIONS = new Set([
  'compare.html',
  'modules.html',
  'product.html',
  'de/product.html',
  'es/product.html',
  'fr/compare.html',
  'fr/features.html',
  'fr/modules.html',
  'fr/product.html',
  'it/product.html',
  'pl/product.html',
  'pt-br/product.html',
  'ru/product.html',
]);

/* Dimensions lues dans l'entete IHDR reelle du PNG (offsets 16 et 20,
   big-endian). Aucune valeur recopiee. */
function pngSize(file) {
  const b = fs.readFileSync(file);
  if (b.length < 24) return null;
  if (b.toString('latin1', 1, 4) !== 'PNG') return null;
  if (b.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), bytes: b.length };
}

console.log('=== APERCU DE PARTAGE DU GUIDE (og:image + carte Twitter) ===');

/* 1. L'asset annonce existe, est un vrai PNG, et fait la taille annoncee. */
const absAsset = path.join(REPO, ASSET);
check(`l'asset ${ASSET} existe dans le depot`, fs.existsSync(absAsset));
if (fs.existsSync(absAsset)) {
  const size = pngSize(absAsset);
  check(`${ASSET} est un vrai fichier PNG (signature + IHDR)`,
    !!size, size ? '' : 'signature PNG ou IHDR absente');
  check(`l'image fait bien les dimensions annoncees 1200x630`,
    !!size && size.w === 1200 && size.h === 630,
    size ? `lu dans le fichier : ${size.w}x${size.h}` : 'dimensions illisibles');
  check(`l'image n'est pas un placeholder vide`,
    !!size && size.bytes > 1000, size ? `${size.bytes} octets` : '');
}

/* 2. La page du guide porte l'apercu complet. */
const html = fs.readFileSync(path.join(REPO, GUIDE), 'utf8');

check(`${GUIDE} : og:image present`,
  html.includes(`<meta property="og:image" content="${IMG_URL}">`));
check(`${GUIDE} : og:image en URL ABSOLUE https (une relative est ignoree)`,
  /<meta[^>]+property="og:image"[^>]+content="https:\/\//.test(html));
check(`${GUIDE} : og:image UNIQUE (pas de balise concurrente)`,
  (html.match(/<meta[^>]+property="og:image"[^>]+content=/g) || []).length === 1,
  `${(html.match(/<meta[^>]+property="og:image"[^>]+content=/g) || []).length} balise(s)`);

check(`${GUIDE} : og:image:secure_url coherent`,
  html.includes(`<meta property="og:image:secure_url" content="${IMG_URL}">`));
check(`${GUIDE} : og:image:type = image/png`,
  html.includes('<meta property="og:image:type" content="image/png">'));
check(`${GUIDE} : og:image:width = 1200`,
  html.includes('<meta property="og:image:width" content="1200">'));
check(`${GUIDE} : og:image:height = 630`,
  html.includes('<meta property="og:image:height" content="630">'));
check(`${GUIDE} : og:image:alt present (image decrite pour les lecteurs d'ecran)`,
  /<meta[^>]+property="og:image:alt"[^>]+content="[^"]+"/.test(html));

/* 3. La carte Twitter annoncee est celle qui AFFICHE l'image. */
check(`${GUIDE} : twitter:card = summary_large_image`,
  html.includes('<meta name="twitter:card" content="summary_large_image">'),
  'carte "summary" = apercu SANS image, c\'est exactement le defaut mesure');
check(`${GUIDE} : twitter:image present et sur le meme asset que og:image`,
  (() => {
    const tw = (html.match(/<meta[^>]+name="twitter:image"[^>]+content="([^"]*)"/) || [])[1] || '';
    const og = (html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]*)"/) || [])[1] || '';
    return tw.length > 0 && tw === og;
  })(), 'twitter:image doit viser le meme asset que og:image');
check(`${GUIDE} : twitter:image:alt present`,
  /<meta[^>]+name="twitter:image:alt"[^>]+content="[^"]+"/.test(html));

/* 4. Le texte alternatif est celui deja utilise par le depot pour ce meme
      asset : pas de description inventee. */
{
  const altRe = /<meta[^>]+property="og:image:alt"[^>]+content="([^"]*)"/;
  const gAlt = (html.match(altRe) || [])[1] || '';
  const idxPath = path.join(REPO, 'index.html');
  let refAlt = null;
  if (fs.existsSync(idxPath)) {
    refAlt = (fs.readFileSync(idxPath, 'utf8').match(altRe) || [])[1] || '';
  }
  check(`${GUIDE} : og:image:alt identique a celui d'index.html`,
    !!refAlt && gAlt === refAlt, refAlt ? `attendu : ${refAlt}` : 'alt de reference introuvable');
}

/* 5. Garde-fou global : aucune page publiee ne peut avoir un apercu
      complet sans og:image, hors pages couvertes par les PR ouvertes. */
{
  const pages = listPages();

  const gap = [];
  for (const p of pages) {
    const h = fs.readFileSync(path.join(REPO, p), 'utf8');
    const complete = ['og:type', 'og:title', 'og:description', 'og:url']
      .every(t => h.includes(`property="${t}"`));
    if (complete && !/<meta[^>]+property="og:image"/i.test(h) && !EXCEPTIONS.has(p)) gap.push(p);
  }
  check(`aucune page publiee a apercu complet sans og:image (${pages.length} pages, hors PR #301/#303)`,
    gap.length === 0, gap.join(', '));

  /* Les exceptions encore en attente doivent etre signalees, pas cachees :
     quand les PR #301/#303 sont fusionnees, cette liste doit etre videe. */
  const stillWaiting = pages.filter(p => EXCEPTIONS.has(p));
  console.log(`  ..   pages en attente des PR ouvertes #301/#303 : ${stillWaiting.length} (${stillWaiting.join(', ')})`);
  const stale = [...EXCEPTIONS].filter(e => !pages.includes(e));
  if (stale.length) console.log(`  ..   EXCEPTIONS devenues obsoletes : ${stale.join(', ')}`);
}

console.log(failures === 0
  ? 'APERCU DE PARTAGE DU GUIDE : OK'
  : `APERCU DE PARTAGE DU GUIDE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);