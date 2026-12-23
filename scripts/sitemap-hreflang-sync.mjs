// Synchronisation idempotente des annotations hreflang des sitemaps avec
// celles reellement portees par les pages HTML (<link rel="alternate"
// hreflang="...">). La page est la source de verite : le sitemap doit la
// recopier a l'identique, sans en inventer ni en perdre.
//
// Contexte : 10 entrees du sitemap ne portaient que 2 des 9 annotations
// (fr/, fr/features, fr/product, fr/faq, legal/terms|privacy|refund EN+FR),
// soit 70 annotations manquantes. Des annotations contradictoires entre la
// page et le sitemap sont ignorees par les moteurs : le signal multilingue
// est perdu. Mesure : 10 entrees en ecart, 81 coherentes (etat de base).
//
// 2026-12-23 (fusion main) : etendu a TOUS les sitemaps du depot (le site
// est passe aux URL sans extension le 9e9afb29, et chaque sitemap doit etre
// recopie de sa page, pas seulement sitemap.xml).
//
// Usage : node scripts/sitemap-hreflang-sync.mjs           (applique)
//         node scripts/sitemap-hreflang-sync.mjs --check   (verifie, exit 1 si ecart)
// Aucun effet de bord hors fichiers sitemap. Aucun deploiement.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const SITEMAPS = ['sitemap.xml', 'sitemap-commercial.xml', 'sitemap-guides.xml',
  'sitemap-guides-fish-without-a-bot.xml', 'sitemap-guides-index.xml'];
const checkOnly = process.argv.includes('--check');

// URL publiee -> chemin fichier local
function urlToFile(u) {
  if (u === 'https://bot-wow.com/' || u === 'https://bot-wow.com') return 'index.html';
  const p = u.replace('https://bot-wow.com/', '');
  if (p.endsWith('/')) return p + 'index.html';
  // URL sans extension (Cloudflare Pages) : /features -> features.html
  if (!existsSync(p)) {
    if (existsSync(p + '.html')) return p + '.html';
    if (existsSync(p + '/index.html')) return p + '/index.html';
  }
  return p;
}

// Annotations hreflang declarees par la page, dans l'ordre du document
function pageAlternates(file) {
  const html = readFileSync(file, 'utf8');
  const out = [];
  const re = /<link[^>]+rel="alternate"[^>]+hreflang="([^"]+)"[^>]*href="([^"]+)"|<link[^>]+href="([^"]+)"[^>]*hreflang="([^"]+)"|<link[^>]+hreflang="([^"]+)"[^>]*href="([^"]+)"/g;
  for (const m of html.matchAll(re)) {
    const lang = m[1] || m[4] || m[5];
    const href = m[2] || m[3] || m[6];
    if (lang && href) out.push({ lang, href });
  }
  return out;
}

let totalChanged = 0, totalChecked = 0, totalSkipped = 0, desync = 0;
for (const SITEMAP of SITEMAPS) {
  let xml;
  try { xml = readFileSync(SITEMAP, 'utf8'); } catch { console.log('ABSENT ' + SITEMAP); continue; }
  const EOL = /\r\n/.test(xml) ? '\r\n' : '\n';
  let changed = 0, checked = 0, skipped = 0;

  const out = xml.replace(/(<url>)([\s\S]*?)(<\/url>)/g, (block, open, inner, close) => {
    const loc = (inner.match(/<loc>\s*([^<]+?)\s*<\/loc>/) || [])[1];
    if (!loc) return block;
    const file = urlToFile(loc);
    if (!existsSync(file)) { skipped++; return block; }
    checked++;
    const alts = pageAlternates(file);
    // Retire toutes les annotations existantes (ligne complete, newline inclus).
    let next = inner.replace(/[ \t]*<xhtml:link rel="alternate"[^>]*\/>(\r?\n)?/g, '');
    if (alts.length) {
      // Reinsere juste apres <lastmod> (ou <loc> a defaut), en conservant le
      // style de fin de ligne du fichier.
      const lines = alts.map(a => `    <xhtml:link rel="alternate" hreflang="${a.lang}" href="${a.href}"/>`).join(EOL);
      next = next.replace(/(<\/lastmod>)(\r?\n)/, `$1$2${lines}${EOL}`);
      if (!/<\/lastmod>/.test(next)) next = next.replace(/(<loc>\s*[^<]+?\s*<\/loc>)(\r?\n)/, `$1$2${lines}${EOL}`);
    }
    if (next !== inner) changed++;
    return open + next + close;
  });

  if (!checkOnly && out !== xml) writeFileSync(SITEMAP, out);
  else if (checkOnly && changed > 0) { console.log('DESYNC ' + SITEMAP); desync++; }
  console.log((checkOnly ? 'CHECK ' : 'APPLY ') + `${SITEMAP} entrees=${checked} ressourcesEcrites=${changed} locsSansFichier=${skipped}`);
  totalChanged += changed; totalChecked += checked; totalSkipped += skipped;
}
console.log((checkOnly ? 'CHECK ' : 'APPLY ') + `TOTAL entrees=${totalChecked} ressourcesEcrites=${totalChanged} locsSansFichier=${totalSkipped}`);
if (checkOnly && desync > 0) process.exit(1);
process.exit(0);
