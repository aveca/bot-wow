/* extensionless-urls.mjs — aligner les URLs sur celles RÉELLEMENT servies.
 *
 * PROBLÈME MESURÉ EN PRODUCTION (2026-12-17) :
 *   https://bot-wow.com/features.html     → 308 vers /features
 *   https://bot-wow.com/features          → 200 (forme réellement servie)
 *   https://bot-wow.com/fr/features.html  → 308 vers /fr/features
 *   https://bot-wow.com/docs/index.html   → 308 vers /docs/
 *   Le site sert des URLs sans extension, mais 81 des 91 URL du sitemap.xml
 *   sont encore en `.html` : chacune coûte une redirection et n'apporte
 *   aucun signal de consolidation.
 *
 *   Pire : chaque page DÉCLARE un canonical vers sa propre forme `.html`
 *   (`<link rel="canonical" href="https://bot-wow.com/features.html">`) alors
 *   que cette URL redirige. Google lit « canonical → URL qui redirige » :
 *   consolidation affaiblie, « Page with redirect » dans la Search Console.
 *   Le maillage interne est dans le même état : 26 des 31 liens de
 *   features.html sont en `.html`, donc un saut 308 à chaque clic.
 *
 * CORRECTION (idempotente) :
 *   1. `rel="canonical"`                     → URL sans extension
 *   2. `rel="alternate" hreflang`            → URL sans extension
 *   3. `<meta property="og:url">`            → URL sans extension
 *   4. liens internes `<a href>`             → sans extension
 *   5. `sitemap*.xml` : `<loc>`              → sans extension
 *   5b. `sitemap*.xml` : `<xhtml:link rel="alternate">` → sans extension
 *       (les annotations hreflang du sitemap ; même oubli que `<loc>` au
 *       premier passage — 552 URL restées en `.html` dans sitemap.xml)
 *   6. littéraux d'URL internes dans les `<script>` (hors JSON-LD) :
 *      `const SHARE_BASE = "https://bot-wow.com/companion.html#r="`,
 *      `meterLink.href = "./buy.html"` — ce sont des liens internes servis
 *      à l'utilisateur, ils subissent le même 308 au clic.
 *   7. JSON-LD : la clé `"url"` seulement (l'identité de la page). Les 8
 *      pages d'achat la portaient encore en `.html` alors que leur canonical
 *      est sans extension : Google lit deux URL différentes pour une même
 *      page (buy-page-clarity.test.mjs verrouille `ld.url === canonical`).
 *
 * JAMAIS TOUCHÉ :
 *   - le JSON-LD, SAUF sa clé `"url"` : un prix, une offre ou une
 *     disponibilité n'emprunte jamais ce chemin ;
 *   - les attributs `src=`, `srcset=`, et les `<link>` non canonique/hreflang ;
 *   - `404.html` (liens vers la page d'erreur : forme inchangée) ;
 *   - `assets/*.js` : les quelques `.html` qui y restent sont des regex
 *     tolérantes (`/(^|\/)cancel(\.html)?$/`, `/demo.html` accepté comme
 *     alias) — les changement casserait la détection des deux formes ;
 *   - le TEXTE VISIBLE qui nomme un fichier (`<a href="./fr/terms">legal/fr/terms.html</a>`
 *     dans les pages docs/legal) : ce n'est pas une URL, c'est de la prose ;
 *   - tout fichier hors du périmètre publié par scripts/build-site.mjs.
 *
 * Usage : node scripts/extensionless-urls.mjs          (rapport, rien n'est écrit)
 *         node scripts/extensionless-urls.mjs --write   (applique)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://bot-wow.com';
const WRITE = process.argv.includes('--write');

/* Même périmètre publié que scripts/build-site.mjs. */
const FILES = [
  'index.html', 'demo.html', 'compare.html', 'modules.html', 'features.html',
  'product.html', 'fishing.html', 'getting-started.html', 'compatibility.html', 'roadmap.html',
  'faq.html', 'success.html', 'thanks.html', 'cancel.html', '404.html', 'buy.html', 'companion.html', 'positionnement.html',
  'sitemap.xml', 'sitemap-commercial.xml', 'sitemap-guides.xml',
  'sitemap-guides-index.xml', 'sitemap-guides-fish-without-a-bot.xml',
];
const DIRS = ['docs', 'legal', 'fr', 'de', 'es', 'pt-br', 'ru', 'it', 'pl', 'guides'];

/* Retourne des chemins RELATIFS à ROOT (comme FILES), pas absolus. */
function walk(dirRel, out = []) {
  const dir = path.join(ROOT, dirRel);
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = dirRel + '/' + e.name;
    const p = path.join(ROOT, rel);
    if (e.isDirectory()) walk(rel, out);
    else if (/\.(html|xml)$/.test(e.name)) out.push(rel);
  }
  return out;
}

const FILES_IN_SCOPE = [
  ...FILES.filter(f => /\.(html|xml)$/.test(f)),
  ...DIRS.flatMap(d => walk(d)),
];

/* /x/index.html → /x/ ; /x.html → /x ; `index.html` nu → `./` (sinon on
   produirait `index`, qui ne pointe sur rien). */
function stripExt(urlPath) {
  if (urlPath === 'index.html') return './';
  if (/\/index\.html$/.test(urlPath)) return urlPath.replace(/index\.html$/, '');
  return urlPath.replace(/\.html$/, '');
}

/* true si l'offset tombe dans un bloc <script type="application/ld+json">. */
function inJsonLd(src, offset) {
  const before = src.slice(0, offset);
  return before.lastIndexOf('<script type="application/ld+json"') > before.lastIndexOf('</script>');
}

/* Normalise une URL complète (absolue SITE ou relative) en conservant
   query ET fragment. Retourne { value, changed } — `changed` false signifie
   « rien à faire », y compris pour une URL qui n'est pas un lien interne. */
function stripExtUrl(value) {
  if (value.startsWith(SITE)) {
    let u;
    try { u = new URL(value); } catch { return { value, changed: false }; }
    const norm = stripExt(u.pathname);
    if (norm === u.pathname) return { value, changed: false };
    return { value: SITE + norm + u.search + u.hash, changed: true };
  }
  // Relatif : ./x.html#a?b  ../x.html  x.html  /x.html  docs/index.html
  const [pathAndQuery, ...frag] = value.split('#');
  const hash = frag.length ? '#' + frag.join('#') : '';
  const [p, q] = pathAndQuery.split('?');
  if (!/\.html$/.test(p)) return { value, changed: false };
  return { value: stripExt(p) + (q ? '?' + q : '') + hash, changed: true };
}

/* true pour une valeur qui ressemble à UNE URL interne (et pas à une phrase
   qui en contiendrait une) : le littéral commence par la forme d'URL. */
function isInternalUrlLiteral(value) {
  return /^(?:\.{0,2}\/|https:\/\/bot-wow\.com\/)/.test(value);
}

/* Réécrit UNE balise. Retourne { tag, changed }. */
function rewriteTag(tag, rel) {
  let changed = 0;

  if (rel === 'canonical' || rel === 'alternate') {
    tag = tag.replace(/href="([^"]+)"/, (m, href) => {
      if (!href.startsWith(SITE)) return m;
      const r = stripExtUrl(href);
      if (!r.changed) return m;
      changed++;
      return 'href="' + r.value + '"';
    });
  }

  if (rel === 'a') {
    tag = tag.replace(/href="([^"]+)"/, (m, href) => {
      if (/^(https?:|mailto:|tel:|#|javascript:)/.test(href)) {
        if (!href.startsWith(SITE)) return m;
        const r = stripExtUrl(href);
        if (!r.changed) return m;
        changed++;
        return 'href="' + r.value + '"';
      }
      const r = stripExtUrl(href);
      if (!r.changed) return m;
      changed++;
      return 'href="' + r.value + '"';
    });
  }

  return { tag, changed };
}

const TAG_RE = /<link\b([^>]*)>|<meta\b([^>]*)>|<a\b([^>]*)>/g;

/* JSON-LD : réécrit UNIQUEMENT la clé "url", et seulement quand sa valeur est
   une URL interne en `.html` (l'identité déclarée doit égaler le canonical).
   Toute autre clé est laissée intacte : aucun prix, aucune offre, aucune
   disponibilité ne passe par ce chemin. */
function rewriteJsonLdUrls(src) {
  let changed = 0;
  const out = src.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (whole, body) => {
    if (!/"url"\s*:\s*"[^"]*\.html[^"]*"/.test(body)) return whole;
    const rewritten = body.replace(/("url"\s*:\s*")([^"]*)(")/g, (m, a, url, c) => {
      if (!url.startsWith(SITE)) return m;
      const r = stripExtUrl(url);
      if (!r.changed) return m;
      changed++;
      return a + r.value + c;
    });
    return rewritten === body ? whole : whole.replace(body, () => rewritten);
  });
  return { out, changed };
}

/* Littéraux d'URL internes dans les <script> (JSON-LD exclu). */
function rewriteScriptLiterals(src) {
  let changed = 0;
  const out = src.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/g, (whole, attrs, body) => {
    if (/application\/ld\+json/i.test(attrs)) return whole;
    if (!/\.html/.test(body)) return whole;
    const rewritten = body.replace(/(["'`])((?:\.{0,2}\/|https:\/\/bot-wow\.com\/)[^"'`\s]*[^"'`\s])\1/g, (m, q, val) => {
      if (!isInternalUrlLiteral(val)) return m;
      const r = stripExtUrl(val);
      if (!r.changed) return m;
      changed++;
      return q + r.value + q;
    });
    // Remplacement par fonction : le corps peut contenir des `$` que
    // String.replace interpréterait comme des motifs.
    return rewritten === body ? whole : whole.replace(body, () => rewritten);
  });
  return { out, changed };
}

let fileCount = 0, linkCount = 0;

for (const relFile of FILES_IN_SCOPE) {
  const file = path.join(ROOT, relFile);
  const src = fs.readFileSync(file, 'utf8');
  let changedInFile = 0;

  let out;
  if (relFile.endsWith('.xml')) {
    // sitemap : <loc> et <xhtml:link rel="alternate"> (annotations hreflang).
    out = src.replace(/(<loc>\s*)([^<\s]+)(\s*<\/loc>)/g, (m, a, url, c) => {
      if (!url.startsWith(SITE)) return m;
      const r = stripExtUrl(url);
      if (!r.changed) return m;
      changedInFile++;
      return a + r.value + c;
    });
    out = out.replace(/<xhtml:link\b([^>]*)>/g, (tag, attrs) => {
      if (!/\brel="alternate"/i.test(attrs)) return tag;
      const r = rewriteTag(tag, 'alternate');
      changedInFile += r.changed;
      return r.tag;
    });
  } else {
    out = src.replace(TAG_RE, (tag, linkAttrs, metaAttrs, aAttrs, offset) => {
      if (inJsonLd(src, offset)) return tag;
      const attrs = linkAttrs ?? metaAttrs ?? aAttrs ?? '';
      const relMatch = attrs.match(/\brel="([^"]+)"/);
      const rel = linkAttrs !== undefined
        ? (relMatch ? relMatch[1].toLowerCase() : '')
        : (metaAttrs !== undefined ? 'meta' : 'a');
      if (rel !== 'canonical' && rel !== 'alternate' && rel !== 'a') return tag;

      const r = rewriteTag(tag, rel);
      changedInFile += r.changed;
      return r.tag;
    });
    // og:url : la balise meta porte l'URL canonique Open Graph.
    out = out.replace(/<meta\b[^>]*\bproperty="og:url"[^>]*>/g, (tag) => {
      const m = tag.match(/\bcontent="([^"]+)"/);
      if (!m || !m[1].startsWith(SITE)) return tag;
      const r = stripExtUrl(m[1]);
      if (!r.changed) return tag;
      changedInFile++;
      return tag.replace(/\bcontent="[^"]+"/, () => 'content="' + r.value + '"');
    });
    // Littéraux d'URL internes dans le JS de la page.
    const js = rewriteScriptLiterals(out);
    changedInFile += js.changed;
    out = js.out;
    // Identité déclarée en JSON-LD : alignée sur le canonical.
    const ld = rewriteJsonLdUrls(out);
    changedInFile += ld.changed;
    out = ld.out;
  }

  if (changedInFile > 0) {
    fileCount++;
    linkCount += changedInFile;
    if (WRITE) fs.writeFileSync(file, out, 'utf8');
    console.log('  ' + String(changedInFile).padStart(3) + '  ' + relFile.replace(/\\/g, '/'));
  }
}

console.log('\nfichiers concernés : ' + fileCount + ' / ' + FILES_IN_SCOPE.length);
console.log('URL à canoniser    : ' + linkCount);
console.log(WRITE ? '✅ corrigé' : 'ℹ️  mode rapport — relancer avec --write pour appliquer');