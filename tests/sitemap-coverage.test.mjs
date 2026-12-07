#!/usr/bin/env node
// Non-regression sitemap : aucune page publique indexable laissee hors sitemap,
// aucun <loc> sans fichier reel, lastmod present et formate, pas de doublon.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITEMAPS = ['sitemap.xml', 'sitemap-commercial.xml', 'sitemap-guides.xml'];
const EXCLUDED_DIRS = new Set(['_site', 'node_modules', '.git', 'artifacts', 'api', 'worker', 'tests', 'scripts', 'migrations', 'backups', 'ab']);

let failures = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log('  ok   ' + name);
  else { failures += 1; console.log('  FAIL ' + name + ' ' + detail); }
};

function walkHtml(rel) {
  const abs = path.join(ROOT, rel);
  const out = [];
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) { if (!EXCLUDED_DIRS.has(e.name)) out.push(...walkHtml(r)); }
    else if (e.name.endsWith('.html')) out.push(r);
  }
  return out;
}

const pages = walkHtml('');
const robotsOf = (file) => {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const m = html.match(/<meta[^>]+name="robots"[^>]+content="([^"]*)"/i);
  return m ? m[1].toLowerCase() : '';
};
const isNoindex = (file) => robotsOf(file).includes('noindex');

const locs = [];
const lastmods = {};
for (const sm of SITEMAPS) {
  const xml = fs.readFileSync(path.join(ROOT, sm), 'utf8');
  for (const block of xml.match(/<url>[\s\S]*?<\/url>/g) || []) {
    const loc = (block.match(/<loc>\s*([^<]+?)\s*<\/loc>/) || [])[1];
    if (!loc) continue;
    locs.push(loc);
    const lm = (block.match(/<lastmod>\s*([^<]+?)\s*<\/lastmod>/) || [])[1] || null;
    if (lm) lastmods[loc] = lm;
  }
}
const locSet = new Set(locs);

function urlToFile(u) {
  let p = u.replace('https://bot-wow.com/', '');
  if (p === '' || p === u) return 'index.html';
  if (p.endsWith('/')) return p + 'index.html';
  return p;
}

// Un loc couvre une page s'il resout vers le meme fichier local (forme d'URL libre : .html ou /)
const coveredBy = new Set(locs.map(urlToFile));
const forgotten = pages.filter(p => !isNoindex(p) && !coveredBy.has(p));
check('aucune page indexable hors sitemap', forgotten.length === 0, forgotten.join(', '));

// 2) aucune page noindex n'est listee (proprete d'indexation)
const wronglyListed = pages.filter(p => isNoindex(p) && coveredBy.has(p));
check('aucune page noindex listee', wronglyListed.length === 0, wronglyListed.join(', '));

// 3) chaque loc pointe vers un fichier reel
const ghosts = locs.filter(u => !fs.existsSync(path.join(ROOT, urlToFile(u))));
check('aucun loc sans fichier reel', ghosts.length === 0, ghosts.join(', '));

// 4) pas de doublon de loc
check('aucun loc duplique', new Set(locs).size === locs.length, locs.filter((u, i) => locs.indexOf(u) !== i).join(', '));

// 5) chaque loc porte un lastmod formate AAAA-MM-JJ
check('tous les locs ont un lastmod', Object.keys(lastmods).length === locs.length,
  locs.filter(u => !lastmods[u]).join(', '));
check('lastmod formates AAAA-MM-JJ', Object.values(lastmods).every(d => /^\d{4}-\d{2}-\d{2}$/.test(d)),
  Object.entries(lastmods).filter(([, d]) => !/^\d{4}-\d{2}-\d{2}$/.test(d)).map(([u, d]) => u + '=' + d).join(', '));

// 6) regressions specifiques (orphelines mesurees en prod avant correctif)
check('fr/buy.html est un loc du sitemap', locSet.has('https://bot-wow.com/fr/buy.html'));
check('docs/commercial-reset-launcher/ est un loc', locSet.has('https://bot-wow.com/docs/commercial-reset-launcher/'));
check('sitemap.xml porte des lastmod', /<lastmod>/.test(fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8')));

// 7) annotations hreflang : le sitemap recopie exactement celles des pages.
// Defaut mesure sur la base : 10 entrees ne portaient que 2 des 9 annotations
// (70 annotations manquantes) ; des annotations contradictoires sont ignorees.
const pageAlternates = (file) => {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  return [...html.matchAll(/<link[^>]+rel="alternate"[^>]+hreflang="([^"]+)"[^>]*href="([^"]+)"/g)].map(m => m[1] + '=' + m[2]);
};
for (const sm of SITEMAPS) {
  const xml = fs.readFileSync(path.join(ROOT, sm), 'utf8');
  for (const block of xml.match(/<url>[\s\S]*?<\/url>/g) || []) {
    const loc = (block.match(/<loc>\s*([^<]+?)\s*<\/loc>/) || [])[1];
    if (!loc) continue;
    const file = urlToFile(loc);
    if (!fs.existsSync(path.join(ROOT, file))) continue;
    const smAlts = [...block.matchAll(/<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map(m => m[1] + '=' + m[2]);
    const pgAlts = pageAlternates(file);
    check('hreflang identiques page/sitemap : ' + loc,
      smAlts.length === pgAlts.length && pgAlts.every(a => smAlts.includes(a)),
      '(sitemap ' + smAlts.length + ' / page ' + pgAlts.length + ')');
  }
}

// 8) un seul style de fin de ligne par sitemap (evite les fichiers melanges).
// Le depot stocke les sitemaps en LF et certains clients de checkout les
// materialisent en CRLF : un style homogene est acceptable, le MELANGE ne
// l'est pas (il traversait ce garde-fou en n'acceptant que le CRLF pur).
for (const sm of SITEMAPS) {
  const raw = fs.readFileSync(path.join(ROOT, sm), 'utf8');
  const lf = (raw.match(/\n/g) || []).length;
  const crlf = (raw.match(/\r\n/g) || []).length;
  const style = crlf === 0 ? 'LF' : (lf === crlf ? 'CRLF' : 'MELANGE');
  check('fins de ligne homogenes : ' + sm, style !== 'MELANGE', '(LF=' + lf + ' CRLF=' + crlf + ' style=' + style + ')');
}

if (failures > 0) {
  console.log('COUVERTURE SITEMAP : ' + failures + ' ECHEC(S)');
  process.exit(1);
}
console.log('COUVERTURE SITEMAP : OK (' + locs.length + ' URLs, ' + pages.length + ' pages publiees)');
process.exit(0);