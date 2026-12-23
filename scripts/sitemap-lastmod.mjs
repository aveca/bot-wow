// Synchronisation idempotente des <lastmod> des sitemaps avec la date reelle
// du dernier commit git de chaque fichier source (aucune date inventee).
// Usage : node scripts/sitemap-lastmod.mjs            (applique)
//         node scripts/sitemap-lastmod.mjs --check    (verifie sans ecrire, exit 1 si desynchronise)
// Aucun deploiement, aucun effet de bord hors fichiers sitemap.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

const SITEMAPS = ['sitemap.xml', 'sitemap-commercial.xml', 'sitemap-guides.xml',
  'sitemap-guides-fish-without-a-bot.xml', 'sitemap-guides-index.xml'];
const checkOnly = process.argv.includes('--check');
// Style de fin de ligne du fichier (les sitemaps du depot sont en CRLF) :
// l'insurrection doit respecter le style existant pour rester idempotente
// et ne pas melanger CRLF et LF dans un meme fichier.
const eolOf = (file) => (/\r\n/.test(readFileSync(file, 'utf8')) ? '\r\n' : '\n');

// URL publiee -> chemin fichier local (ex: https://bot-wow.com/fr/ -> fr/index.html)
function urlToFile(u) {
  let p = u.replace('https://bot-wow.com/', '');
  if (p === '' || p === u) return 'index.html';
  if (p.endsWith('/')) return p + 'index.html';
  // URL sans extension (Cloudflare Pages) : /features -> features.html
  if (!existsSync(p)) {
    if (existsSync(p + '.html')) return p + '.html';
    if (existsSync(p + '/index.html')) return p + '/index.html';
  }
  return p;
}

function gitDate(file) {
  try {
    const d = execSync(`git log -1 --format=%cs -- "${file}"`, { encoding: 'utf8' }).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
  } catch { return null; }
}

let changed = 0, checked = 0, unknown = 0;
for (const name of SITEMAPS) {
  if (!existsSync(name)) { console.log('ABSENT ' + name); continue; }
  const xml = readFileSync(name, 'utf8');
  const eol = eolOf(name);
  const out = xml.replace(/(<url>)([\s\S]*?)(<\/url>)/g, (block, open, inner, close) => {
    const loc = (inner.match(/<loc>\s*([^<]+?)\s*<\/loc>/) || [])[1];
    if (!loc) return block;
    checked++;
    const file = urlToFile(loc);
    if (!existsSync(file)) { unknown++; return block; }
    const date = gitDate(file);
    if (!date) { unknown++; return block; }
    let next = inner.replace(/[ \t]*<lastmod>[^<]*<\/lastmod>(\r?\n)?/g, '');
    // Format canonique sitemap : <loc> puis <lastmod>
    next = next.replace(/(<loc>\s*[^<]+?\s*<\/loc>)(\r?\n)/, `$1$2    <lastmod>${date}</lastmod>$2`);
    // Entree compacte sur une seule ligne (<url><loc>..</loc></url>) : pas de
    // fin de ligne apres <loc>, on insere avant </url> en respectant l'EOL.
    if (!/<\/lastmod>/.test(next)) {
      next = next.replace(/(<loc>\s*[^<]+?\s*<\/loc>)/, `$1${eol}    <lastmod>${date}</lastmod>${eol}  `);
    }
    if (next !== inner) changed++;
    return open + next + close;
  });
  if (!checkOnly && out !== xml) writeFileSync(name, out);
  else if (checkOnly && out !== xml) console.log('DESYNC ' + name);
}
console.log((checkOnly ? 'CHECK ' : 'APPLY ') + `urls=${checked} lastmodEcrits=${changed} fichiersSansDate=${unknown}`);
if (checkOnly && changed > 0) process.exit(1);
process.exit(0);