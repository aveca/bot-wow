#!/usr/bin/env node
/**
 * nav-status-single-link.test.mjs — un seul lien de statut d'achat par page.
 *
 * Contexte : la conversion de l'ancienne navigation « Pricing / Buy » (PR #100)
 * a remplace DEUX liens differents par le meme lien « Purchase status » dans
 * la meme <nav> ; les pages ont donc porte deux liens identiques, et certaines
 * pages repetaient encore le meme lien dans le pied de page.
 *
 * Invariant verrouille ici, sur toutes les pages HTML servies :
 *   1. la navigation (<nav>...</nav>) contient AU PLUS un lien de statut
 *      d'achat (data-cta-id="purchase-status" ou "nav-status", ou lien nu vers
 *      buy.html libelle « Purchase status » / « Statut d'achat ») ;
 *   2. quand la navigation en porte un, le pied de page n'en repete aucun.
 *
 * Aucun prix, aucun checkout, aucun paiement n'est touche par ce test.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const SKIP = new Set(['node_modules', '.git', '_site', 'artifacts', 'test-results', 'playwright-report', 'reports']);

const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
};

const HTML = walk(REPO);
const rel = (f) => path.relative(REPO, f).replace(/\\/g, '/');

const LABELS = 'Purchase status|Statut d.achat';
const STATUS_LINK = new RegExp(
  String.raw`<a\b[^>]*data-cta-id="(?:purchase-status|nav-status)"[^>]*>[^<]*<\/a>` +
  String.raw`|<a\b(?![^>]*data-cta-id)[^>]*href="[^"]*buy\.html"[^>]*>\s*(?:${LABELS})\s*<\/a>`,
  'g'
);

let failures = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

console.log('=== STATUT D ACHAT : UN SEUL LIEN DE NAVIGATION PAR PAGE ===');

check('inventaire des pages HTML non vide', HTML.length > 90, `(${HTML.length} fichiers)`);

const navOffenders = [];
const footerOffenders = [];
for (const f of HTML) {
  const html = fs.readFileSync(f, 'utf8');
  const navEnd = html.search(/<\/nav>/);
  const footerStart = html.search(/<footer\b/);
  const navPart = navEnd === -1 ? '' : html.slice(0, navEnd);
  const footerPart = footerStart === -1 ? '' : html.slice(footerStart);
  const navLinks = navPart.match(STATUS_LINK) || [];
  const footerLinks = footerPart.match(STATUS_LINK) || [];
  if (navLinks.length > 1) navOffenders.push(`${rel(f)} (${navLinks.length})`);
  if (navLinks.length > 0 && footerLinks.length > 0) footerOffenders.push(`${rel(f)} (${footerLinks.length})`);
}

check('au plus un lien de statut d achat dans la navigation', navOffenders.length === 0, navOffenders.join(' '));
check('aucun doublon du lien de statut d achat en pied de page', footerOffenders.length === 0, footerOffenders.join(' '));

if (failures) {
  console.log(`\nECHEC : ${failures} controle(s).`);
  process.exit(1);
}
console.log('\nSTATUT D ACHAT : OK (un seul lien de navigation par page).');
