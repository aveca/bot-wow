#!/usr/bin/env node
/**
 * audit-fixes.test.mjs - garde-fou des correctifs de l'audit QA (tache 70).
 *
 * Trois invariants prouves par l'audit, verrouilles ici :
 *   1. thanks.html charge analytics.js avec le stamp courant : la page de
 *      retour mesure le parcours (page_view, payment_return) sans jamais
 *      confirmer un paiement (seul le webhook signe confirme) ;
 *   2. toute page publiee qui declare des hreflang declare aussi un
 *      x-default, et ce x-default pointe sur la version anglaise (canonical
 *      de la page quand elle est elle-meme anglaise) ;
 *   3. tout sitemap ne contient que des URL de pages publiees, et toute page
 *      publiee indexable figure dans au moins un sitemap.
 *
 * Les variantes A/B (`ab/`) ne sont pas publiees par scripts/build-site.mjs :
 * elles ne sont donc pas scannees.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeStamp } from '../scripts/versionne-assets.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log('  ok   ' + name);
  else { failures += 1; console.log('  FAIL ' + name + ' ' + detail); }
}

console.log('=== CORRECTIFS DE L\'AUDIT QA ===');

/* Pages reellement publiees par scripts/build-site.mjs : HTML a la racine
   (FILES) + repertoires DIRS. `ab/` n'en fait pas partie. */
const PUBLISHED_DIRS = ['docs', 'legal', 'fr', 'de', 'es', 'pt-br', 'ru', 'it', 'pl', 'guides'];
function walkHtml(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkHtml(p, out);
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}
const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')).map((f) => f)
  .concat(...PUBLISHED_DIRS.filter((d) => fs.existsSync(path.join(ROOT, d)))
    .map((d) => walkHtml(path.join(ROOT, d)).map((p) => path.relative(ROOT, p).replace(/\\/g, '/'))));

/* 1. thanks.html mesure, sans promettre un paiement. */
{
  const html = read('thanks.html');
  const stamp = computeStamp(ROOT);
  check('thanks.html charge analytics.js avec le stamp courant',
    html.includes(`<script src="./assets/analytics.js?v=${stamp}"></script>`), `(stamp ${stamp})`);
  check('thanks.html reste honnete (EN) : ne confirme pas le paiement',
    html.includes('This page does not confirm the payment by itself.'));
  check('thanks.html reste honnete (FR) : ne confirme pas le paiement',
    html.includes('Cette page ne confirme pas le paiement') && html.includes('elle seule'));
  const analytics = read('assets/analytics.js');
  check('analytics.js traite thanks comme retour de paiement (mesure, pas confirmation)',
    analytics.includes('(success|thanks)') && analytics.includes("track('payment_return'"));
}

/* 2. x-default present et coherent avec la version anglaise. */
{
  let withHreflang = 0;
  const bad = [];
  for (const rel of pages) {
    const html = read(rel);
    const links = [...html.matchAll(/<link\b[^>]*\brel="alternate"[^>]*>/gi)]
      .map((m) => m[0])
      .map((tag) => {
        const lang = /hreflang="([^"]+)"/i.exec(tag);
        const href = /href="([^"]+)"/i.exec(tag);
        return lang ? { lang: lang[1].toLowerCase(), href: href ? href[1] : null } : null;
      })
      .filter(Boolean);
    if (!links.length) continue;
    withHreflang += 1;
    const xDefault = links.find((l) => l.lang === 'x-default');
    const en = links.find((l) => l.lang === 'en');
    const expected = en ? en.href : (/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/i.exec(html) || [])[1];
    if (!xDefault) bad.push(`${rel}: x-default absent`);
    else if (!expected || xDefault.href !== expected) bad.push(`${rel}: x-default ${xDefault.href} != ${expected}`);
    else if (!/^https:\/\/bot-wow\.com\//.test(xDefault.href)) bad.push(`${rel}: x-default non absolu`);
  }
  check('chaque page publiee avec hreflang a un x-default (28 pages corrigees)', bad.length === 0 && withHreflang >= 92, bad.join(' ; '));
  check('x-default pointe sur la version EN (canonical pour une page EN)', bad.length === 0, bad[0] || '');
}

/* 3. Couverture sitemap : aucune URL morte, aucune page indexable oubliee. */
{
  const sitemapFiles = fs.readdirSync(ROOT).filter((f) => /^sitemap.*\.xml$/.test(f));
  const locs = new Set();
  for (const f of sitemapFiles) {
    for (const m of read(f).matchAll(/<loc>([^<]+)<\/loc>/g)) locs.add(m[1]);
  }
  const canonicals = new Map();
  const indexable = [];
  for (const rel of pages) {
    const html = read(rel);
    const canonical = (/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/i.exec(html) || [])[1] || null;
    const robots = (/<meta\b[^>]*name="robots"[^>]*content="([^"]+)"/i.exec(html) || [])[1] || '';
    if (canonical) canonicals.set(canonical, rel);
    if (!/noindex/i.test(robots)) indexable.push({ rel, canonical });
  }
  const missing = indexable.filter((p) => !p.canonical || !locs.has(p.canonical));
  check('toute page publiee indexable figure dans un sitemap', missing.length === 0,
    missing.map((p) => `${p.rel} (${p.canonical})`).join(' ; '));
  const dead = [...locs].filter((l) => !canonicals.has(l));
  check('aucun sitemap ne declare une URL qui ne correspond a aucune page publiee', dead.length === 0, dead.join(' ; '));
  check('les deux pages docs indexables oubliees sont couvertes',
    locs.has('https://bot-wow.com/docs/mobile/') && locs.has('https://bot-wow.com/docs/commercial-reset-launcher/'));
}

console.log(failures ? `\nAUDIT FIXES : ${failures} ECHEC(S)` : '\nAUDIT FIXES : OK');
process.exit(failures ? 1 : 0);
