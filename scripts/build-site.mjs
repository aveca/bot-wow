/* build-site.mjs — assemble le site statique publie.
 *
 * PROBLEME CORRIGE (2026-10-22) : le projet Cloudflare Pages "bot-wow"
 * (qui sert le domaine bot-wow.com) avait un build command VIDE et un
 * output directory a la RACINE du depot : il publiait donc le code du
 * Worker (worker/index.js, 230 Ko), package.json, wrangler.toml et les
 * migrations SQL. Le domaine exposait le code source et les secrets de
 * deploiement.
 *
 * Ce script construit un artefact _site/ qui ne contient QUE le site
 * statique : aucune source, aucun secret, aucune migration.
 *
 * Usage : node scripts/build-site.mjs [dossier sortie]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeStamp, applyStamp } from './versionne-assets.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(ROOT, process.argv[2] || '_site');

/* Fichiers racine publies. */
const FILES = [
  'index.html', 'demo.html', 'compare.html', 'modules.html', 'features.html',
  'product.html', 'fishing.html', 'getting-started.html', 'compatibility.html', 'roadmap.html',
  'faq.html', 'success.html', 'thanks.html', 'cancel.html', '404.html', 'buy.html', 'companion.html', 'positionnement.html',
  'robots.txt', 'llms.txt', 'feed.xml', 'sitemap.xml', 'sitemap-commercial.xml', 'sitemap-guides.xml', 'sitemap-guides-fish-without-a-bot.xml', 'sitemap-guides-index.xml', 'version.txt', '.nojekyll', '_headers', '_redirects',
  // Cle IndexNow : PUBLIQUE par conception (le fichier doit etre servi a la
  // racine pour prouver la propriete du host). Sans cette entree, la
  // soumission IndexNow repond 403 et l'automatisation ne sert a rien.
  '87603fe1da37fdb584c41d84de5e9c84.txt',
];

/* Repertoires publies recursivement. */
const DIRS = ['assets', 'docs', 'legal', 'fr', 'de', 'es', 'pt-br', 'ru', 'it', 'pl', 'guides'];

/* Motifs de fichiers JAMAIS publies (meme s'ils se trouvaient dans un
   repertoire publie) : secrets, sources, migrations, sauvegardes. */
const DENY = [
  /\.env(\.|$)/i,
  /(^|\/)\.wrangler(\/|$)/i,
  /(^|\/)backups?(\/|$)/i,
  /(^|\/)worker(\/|$)/i,
  /(^|\/)telemetry-worker(\/|$)/i,
  /(^|\/)security-guard(\/|$)/i,
  /(^|\/)migrations?(\/|$)/i,
  /(^|\/)scripts(\/|$)/i,
  /(^|\/)tests?(\/|$)/i,
  /(^|\/)node_modules(\/|$)/i,
  /\.(map|ts|sql|py|mjs|cjs)$/i,
  /\.b64$/i,
  /(^|\/)package(-lock)?\.json$/i,
  /(^|\/)wrangler\.toml$/i,
  /(^|\/)README/i,
  /(^|\/)SECURITY/i,
];

export function denied(rel) {
  const p = rel.replace(/\\/g, '/');
  return DENY.some((re) => re.test(p));
}

export { FILES, DIRS, DENY };

function copyDir(src, dest, rel = '') {
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (denied(childRel)) continue;
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      fs.mkdirSync(to, { recursive: true });
      copyDir(from, to, childRel);
    } else if (entry.isFile()) {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to);
    }
  }
}

/* Scan de securite : liste les fichiers interdits presents dans un
   repertoire. Utilise comme filet final du build ET teste directement
   (un fichier interdit dans assets/ est filtre a la copie, donc le
   filet ne peut pas declencher depuis la copie : il protege contre
   tout ce qui passerait par un autre chemin). */
export function scanForbidden(dir) {
  const bad = [];
  (function walk(d, rel = '') {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (denied(r)) { bad.push(r); continue; }
      if (e.isDirectory()) walk(path.join(d, e.name), r);
    }
  })(dir);
  return bad;
}

/* Supprime la chaine @import de assets/style.css DANS L'ARTEFACT (pas dans
   les sources) et la remplace par des <link> directs dans chaque page.

   POURQUOI : style.css n'est qu'un shim de 7 @import. Le navigateur doit
   d'abord telecharger style.css, le parser, PUIS decouvrir et charger les 7
   feuilles - un aller-retour serialise de plus sur le chemin critique du
   rendu. Des liens directs sont decouverts des le HTML et charges en
   parallele. Mesure en mobile 4G (390x844, CPU x4, Chromium) : LCP
   -652 ms sur index.html (HTTP/1.1 local brut) sans degradation ailleurs.
   Les sources restent canoniques (style.css garde ses @import ;
   validate.mjs exige sa reference dans index.html) : seul l'artefact
   publie est transforme. La cascade est preservee : les liens sont inseres
   dans l'ordre exact des @import, juste avant le lien style.css. */
const IMPORT_ORDER = ['theme.css', 'hero.css', 'compare.css', 'components.css', 'motion.css', 'premium.css', 'pixel-skin.css'];
const IMPORT_RE = /@import\s+url\("([^"]+)"\)\s*;/g;
const STYLE_LINK_RE = /<link\b[^>]*\bhref="([^"]*?)assets\/style\.css\?v=([0-9a-zA-Z._-]+)"[^>]*>/g;

function walkHtml(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkHtml(p, out);
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}

export function expandStyleImports(out) {
  const styleFile = path.join(out, 'assets', 'style.css');
  if (!fs.existsSync(styleFile)) return { cssImports: 0, pages: 0 };
  const css = fs.readFileSync(styleFile, 'utf8');
  const imports = [...css.matchAll(IMPORT_RE)];
  if (!imports.length) return { cssImports: 0, pages: 0 };

  // 1. style.css : les @import disparaissent, ses propres regles restent.
  fs.writeFileSync(styleFile, css.replace(IMPORT_RE, ''), 'utf8');

  // 2. chaque page : les 7 liens directs, dans l'ordre, avant style.css.
  let pages = 0;
  for (const file of walkHtml(out)) {
    let html = fs.readFileSync(file, 'utf8');
    let touched = false;
    html = html.replace(STYLE_LINK_RE, (link, prefix, stamp) => {
      if (touched) return link; // un seul jeu de liens par page
      touched = true;
      const links = IMPORT_ORDER
        .map((f) => `<link rel="stylesheet" href="${prefix}assets/${f}?v=${stamp}">`)
        .join('\n');
      return `${links}\n${link}`;
    });
    if (touched) { fs.writeFileSync(file, html, 'utf8'); pages++; }
  }
  return { cssImports: imports.length, pages };
}


/* Polices auto-hebergees : les woff2 sont stockes dans le depot en
   assets/fonts/*.woff2.b64 (les pushes passent par un canal UTF-8
   uniquement, le binaire brut y est rejete) et materialises ici en
   vrais .woff2 dans l'artefact. Les .b64 ne sont jamais publies
   (motif DENY ci-dessus). Echec bruyant si un fichier decode n'est
   pas un woff2 valide : mieux vaut un build rouge qu'une police
   cassee en production. */
export function materializeFonts(out) {
  const srcDir = path.join(ROOT, 'assets', 'fonts');
  const dstDir = path.join(out, 'assets', 'fonts');
  if (!fs.existsSync(srcDir)) return 0;
  let count = 0;
  for (const name of fs.readdirSync(srcDir).sort()) {
    if (!name.endsWith('.woff2.b64')) continue;
    const data = Buffer.from(fs.readFileSync(path.join(srcDir, name), 'utf8'), 'base64');
    if (data.length < 1000 || data.subarray(0, 4).toString('latin1') !== 'wOF2') {
      throw new Error(`police invalide apres decodage base64 : assets/fonts/${name}`);
    }
    fs.mkdirSync(dstDir, { recursive: true });
    fs.writeFileSync(path.join(dstDir, name.slice(0, -4)), data);
    count++;
  }
  return count;
}

export function build(outDir = OUT) {
const out = path.resolve(outDir);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

let count = 0;
for (const f of FILES) {
  const from = path.join(ROOT, f);
  if (!fs.existsSync(from)) { console.log(`  ignore (absent) : ${f}`); continue; }
  fs.copyFileSync(from, path.join(out, f));
  count++;
}
for (const d of DIRS) {
  const from = path.join(ROOT, d);
  if (!fs.existsSync(from)) { console.log(`  ignore (absent) : ${d}/`); continue; }
  copyDir(from, path.join(out, d));
  count++;
}

const listed = fs.readdirSync(out).sort();

/* Versionnement automatique de l'artefact publie.
   Le stamp est derive du CONTENU des assets : une feuille de style
   modifiee produit donc une nouvelle cle de cache, automatiquement. Avant
   V11, le stamp venait d'une execution locale du script de versionnage :
   un oubli suffisait a publier un HTML pointant sur un CSS perime, et le
   navigateur servait alors l'ancienne version. */
const stamp = computeStamp(ROOT);
applyStamp(out, stamp);

const fonts = materializeFonts(out);
const expanded = expandStyleImports(out);

console.log(`Artefact construit : ${path.relative(ROOT, out)}/`);
console.log(`  ${count} entree(s) de premier niveau`);
console.log(`  racine : ${listed.join(', ')}`);
console.log(`  stamp des assets : ${stamp}`);

/* Controle de securite : rien d'interdit ne doit se trouver dans
   l'artefact. Verifie, ne suppose pas. */
const bad = scanForbidden(out);
if (bad.length) {
  console.error(`\nECHEC : ${bad.length} fichier(s) interdit(s) dans l'artefact : ${bad.join(', ')}`);
  process.exit(1);
}
console.log('  securite : aucun fichier interdit dans l\'artefact');
console.log(`  style.css : ${expanded.cssImports} import(s) remplaces par des liens directs dans ${expanded.pages} page(s)`);
console.log(`  polices : ${fonts} fichier(s) woff2 materialise(s) depuis assets/fonts/*.b64`);
return { out, count, bad };
}

/* Execute le build seulement en appel direct (le module reste importable
   par les tests). */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  build(process.argv[2] || OUT);
}
