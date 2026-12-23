#!/usr/bin/env node
// Non-regression sitemap : aucune page publique indexable laissee hors sitemap,
// aucun <loc> sans fichier reel, lastmod present et formate, pas de doublon.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/* 2026-12-07 (cycle guides 2) : un 4e sitemap, un par guide.
   tests/site-artifact.test.mjs impose que sitemap-guides.xml ne contienne
   QUE le canonical du premier guide (« contient uniquement le canonical du
   guide », verrou par les PR #65 et #53) : un 2e guide ne peut donc pas y
   entrer. Chaque guide a desormais son sitemap dedie, reference dans
   robots.txt et copie par scripts/build-site.mjs (FILES).
   2026-12-07 (mission WOW-EXPERIENCE, cycle hub guides) : 5e sitemap,
   sitemap-guides-index.xml, pour le hub guides/ cree apres le defaut mesure
   au navigateur reel (GET /guides/ = 404 + page 404 non stylee). Meme
   contrainte : la page va dans son propre fichier, reference dans robots.txt
   et copie par scripts/build-site.mjs. */
const SITEMAPS = ['sitemap.xml', 'sitemap-commercial.xml', 'sitemap-guides.xml', 'sitemap-guides-fish-without-a-bot.xml', 'sitemap-guides-index.xml'];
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
  /* 2026-12-23 (fusion main) : le site sert des URL SANS extension
     (Cloudflare Pages : /features -> features.html, commit 9e9afb29
     "extensionless-urls"). Un loc doit donc etre resolu vers le fichier
     reel, comme le fait deja tests/link-check.test.mjs. */
  if (!fs.existsSync(path.join(ROOT, p))) {
    if (fs.existsSync(path.join(ROOT, p + '.html'))) return p + '.html';
    if (fs.existsSync(path.join(ROOT, p, 'index.html'))) return p + '/index.html';
  }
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

// 5bis) JUSTESSE des lastmod : la date doit etre celle du dernier commit git du
// fichier source (aucune date inventee, aucune date perimee).
// Defaut mesure le 2026-12-06 : sitemap-guides.xml portait 2026-12-02 pour un
// guide modifie le 2026-12-06 (commit 70654ae6). Le garde-fou de PRESENTE
// (section 5) passait : la derive etait donc silencieuse. Cause racine : le
// script de synchronisation n'avait pas ete relance apres les cycles 3 et 5,
// et son controle --check n'etait cable nulle part.
// PIEGE MESURE EN CI, LE MEME JOUR, SUR CE MEME GARDE-FOU : la premiere version
// de cette section annoncait "clone peu profond => git log renvoie une chaine
// vide". C'EST FAUX. actions/checkout@v4 SANS fetch-depth clone a profondeur 1 ;
// avec un seul commit, le filtre de chemin est inoperant et `git log -1 --
// <fichier>` renvoie la date du commit HEAD pour N'IMPORTE quel fichier suivi.
// Le controle a donc compare 92 lastmods JUSTES contre une date artificielle et
// a echoue a tort (job validate, run 47737503994, 92 faux positifs). Un controle
// qui echoue a droit est aussi nocif qu'un controle muet : il apprend a ignorer
// le rouge, et le vrai defaut passe alors inapercu.
// Donc : on detecte le clone peu profond AVANT de comparer, et on neutralise
// explicitement le controle. Un controle saute ne doit JAMAIS ressembler a un
// controle reussi. Cote CI, le workflow porte desormais fetch-depth: 0 pour que
// ce controle morde reellement (validate.yml, checkout du job qui execute npm test).
const gitDate = (file) => {
  try {
    const d = execSync('git log -1 --format=%cs -- "' + file + '"', {
      cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
  } catch { return null; }
};
const isTracked = (file) => {
  try {
    return execSync('git ls-files -- "' + file + '"', {
      cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim().length > 0;
  } catch { return false; }
};
// Clone peu profond = dates git non discriminantes. On refuse de juger plutot
// que de juger sur une fausse evidence. Absence de git : meme traitement.
const isShallow = () => {
  try {
    return execSync('git rev-parse --is-shallow-repository', {
      cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim() === 'true';
  } catch { return true; }
};
const shallow = isShallow();
let verifies = 0, nonVerifiables = 0;
const stale = [], nonVersiones = [];
let sansHistorique = 0;
for (const u of locs) {
  const file = urlToFile(u);
  if (!fs.existsSync(path.join(ROOT, file))) continue;
  if (shallow) { sansHistorique += 1; continue; }
  const d = gitDate(file);
  if (!d) { if (isTracked(file)) nonVerifiables += 1; else nonVersiones.push(u); continue; }
  verifies += 1;
  if (lastmods[u] !== d) stale.push(u + ' (lastmod=' + (lastmods[u] || 'absent') + ', git=' + d + ')');
}
if (shallow) {
  console.log('  ..   CLONE PEU PROFOND : controle de justesse NEUTRALISE pour les ' + sansHistorique + ' URL. Ce controle est SAUTE, il n est PAS PASSE.');
  console.log('  ..   git log -1 -- <fichier> y renvoie la date du commit HEAD pour tout fichier : comparer produirait des faux positifs.');
  console.log('  ..   Correctif : actions/checkout avec fetch-depth: 0 (historique complet).');
} else {
  check('chaque lastmod verifiable egale la date git du fichier source', stale.length === 0, stale.join(', '));
  check('aucun loc sans fichier suivi par git', nonVersiones.length === 0, nonVersiones.join(', '));
  console.log('  ..   lastmod verifies=' + verifies + ' | non verifiables=' + nonVerifiables);
  if (verifies === 0) console.log('  ..   ATTENTION : aucune date git disponible : le controle de justesse est NEUTRALISE sur ce poste.');
}

// 6) regressions specifiques (orphelines mesurees en prod avant correctif)
// 2026-12-23 (fusion main) : le depot est passe aux URL sans extension
// (9e9afb29), fr/buy.html n'apparait donc plus sous cette forme exacte.
// L'invariant verrouille reste le meme : la page fr/buy.html est couverte.
check('fr/buy.html est couvert par un sitemap', coveredBy.has('fr/buy.html'));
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