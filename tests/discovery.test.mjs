#!/usr/bin/env node
/**
 * discovery.test.mjs — garde-fou de decouverte du site.
 *
 * Verrouille trois fichiers publiables, sans dependance externe :
 *  - llms.txt : resume lisible par un agent, tous les liens internes resolus
 *    dans l'artefact construit ;
 *  - feed.xml : RSS 2.0 bien forme, 3 items, dates fixes et honnetes ;
 *  - robots.txt : sitemaps conserves, aucune interdiction globale.
 *
 * L'artefact est construit ici dans un _site temporaire (comme
 * site-artifact.test.mjs) : le test ne depend d'aucun build prealable.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../scripts/build-site.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let failures = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log('  ok   ' + name);
  else { failures += 1; console.log('  FAIL ' + name + ' ' + detail); }
};

console.log('=== DECOUVERTE (llms.txt, feed.xml, robots.txt) ===');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'botwow-discovery-'));
const site = path.join(tmp, '_site');
build(site);

/* ---------- 1. llms.txt ---------- */
const llms = read('llms.txt');
const llmsLines = llms.split(/\r?\n/);
check('llms.txt : present a la racine', llms.length > 0);
check('llms.txt : titre H1 unique "# BOT-WOW"',
  /^# BOT-WOW$/m.test(llms) && llmsLines.filter((l) => /^# /.test(l)).length === 1);
check('llms.txt : phrase de description en citation Markdown',
  llmsLines.some((l) => /^> \S/.test(l)));
for (const section of ['## Docs', '## Guides', '## Pages']) {
  check(`llms.txt : section "${section}"`, llms.includes(section));
}
check('llms.txt : sections dans l’ordre Docs, Guides, Pages',
  llms.indexOf('## Docs') < llms.indexOf('## Guides') && llms.indexOf('## Guides') < llms.indexOf('## Pages'));

const llmsLinks = [...llms.matchAll(/\]\((https:[^)\s]+)\)/g)].map((m) => m[1]);
check('llms.txt : aucun lien http:// ou mailto', !/\]\((?:http:|mailto:)/.test(llms), '');
check('llms.txt : aucun e-mail ni secret evident',
  !/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(llms) &&
  !/\b(?:sk_(?:live|test)_|ghp_|xox[bap]-)\w+/.test(llms) &&
  !/\b(?:password|passwd|api[_-]?key|secret)\b/i.test(llms));

function artifactPath(urlString) {
  const u = new URL(urlString);
  if (u.protocol !== 'https:' || u.hostname !== 'bot-wow.com') return null;
  let rel = decodeURIComponent(u.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  rel = rel.replace(/^\/+/, '');
  const normalized = path.posix.normalize(rel || 'index.html');
  return normalized.startsWith('..') ? null : normalized;
}

const llmsPaths = new Set();
for (const link of llmsLinks) {
  const rel = artifactPath(link);
  check(`llms.txt : ${link} -> chemin interne valide`, rel !== null);
  if (rel === null) continue;
  llmsPaths.add(rel);
  check(`llms.txt : ${link} resolu dans _site (${rel})`, fs.existsSync(path.join(site, rel)));
}
const required = [
  'index.html',
  'product.html',
  'demo.html',
  'buy.html',
  'companion.html',
  'compare.html',
  'guides/choose-wow-fishing-spots/index.html',
  'guides/wow-fishing-route-planner/index.html',
  'guides/fish-without-a-bot/index.html',
  'guides/wow-fishing-profit-calculator/index.html',
  'faq.html',
  'legal/privacy.html',
];
for (const rel of required) {
  check(`llms.txt : couvre ${rel}`, llmsPaths.has(rel));
}
check('llms.txt : publie dans _site', fs.existsSync(path.join(site, 'llms.txt')));

/* Offres machine-readable (2026-12-23, lisibilite agents) : un agent qui ne
   lit que llms.txt doit connaitre les deux prix reels et leur nature
   (paiement unique, information seulement, cle par e-mail apres Stripe).
   Baseline live 2026-12-23 : aucun prix dans llms.txt. Montants inchanges,
   page buy = source de verite en cas d'ecart. */
check('llms.txt : Planner 9 EUR paiement unique', /Planner: 9 EUR, paid once/.test(llms));
check('llms.txt : Studio 29 EUR paiement unique', /Studio: 29 EUR, paid once/.test(llms));
check('llms.txt : aucun autre montant EUR invente',
  [...llms.matchAll(/(\d+(?:[.,]\d+)?) EUR/g)].every((m) => ['9', '29'].includes(m[1])));
check('llms.txt : information seulement, aucune automation',
  /information only/.test(llms) && /no game connection and no automation/.test(llms));
check('llms.txt : cle par e-mail apres confirmation Stripe',
  /key is emailed after Stripe confirms the payment/.test(llms));
check('llms.txt : page buy FR liee', llms.includes('(https://bot-wow.com/fr/buy.html)'));

/* ---------- 2. feed.xml ---------- */
const feed = read('feed.xml');
check('feed.xml : present a la racine', feed.length > 0);
check('feed.xml : declaration XML UTF-8', /^<\?xml version="1\.0" encoding="UTF-8"\?>/.test(feed));

/* Parseur minimal : equilibre des balises, texte non echappe rejete.
   (Node n'embarque pas de parseur XML ; ce controle suffit pour un
   document produit et stable, et il echoue sur toute balise non fermee.) */
function xmlProblem(xml) {
  const body = xml.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '');
  const stack = [];
  const re = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[^<>]*?)?)(\/?)>/g;
  let m;
  let last = 0;
  while ((m = re.exec(body))) {
    const between = body.slice(last, m.index);
    if (/[<>]/.test(between)) return `texte non echappe : ${between.trim().slice(0, 40)}`;
    last = re.lastIndex;
    if (m[1] === '/') {
      const open = stack.pop();
      if (open !== m[2]) return `fermeture </${m[2]}> inattendue (ouverture ${open || 'aucune'})`;
    } else if (!m[4]) {
      stack.push(m[2]);
    }
  }
  if (/[<>]/.test(body.slice(last))) return 'contenu final non valide';
  if (stack.length) return `balises non fermees : ${stack.join(', ')}`;
  return null;
}
const xmlErr = xmlProblem(feed);
check('feed.xml : bien forme (balises equilibrees)', xmlErr === null, `(${xmlErr})`);
check('feed.xml : racine RSS 2.0', /<rss version="2\.0">/.test(feed) && feed.trimEnd().endsWith('</rss>'));
check('feed.xml : un seul canal', (feed.match(/<channel>/g) || []).length === 1 && (feed.match(/<\/channel>/g) || []).length === 1);

const items = [...feed.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
check('feed.xml : exactement 4 items', items.length === 4, `(${items.length})`);
const PUBDATES = {
  'https://bot-wow.com/guides/choose-wow-fishing-spots/': 'Wed, 23 Dec 2026 05:20:00 GMT', // guide spots 2026-12-23
  'https://bot-wow.com/guides/wow-fishing-route-planner/': 'Mon, 14 Dec 2026 22:37:15 GMT', // 54cad0c1
  'https://bot-wow.com/guides/fish-without-a-bot/': 'Mon, 14 Dec 2026 22:37:15 GMT', // 54cad0c1
  'https://bot-wow.com/guides/wow-fishing-profit-calculator/': 'Tue, 22 Dec 2026 04:15:21 GMT', // e588fb1c (#476)
};
const PUBDATE = 'Wed, 23 Dec 2026 05:20:00 GMT'; // plus recente modification reelle (guide spots 2026-12-23)
const RFC822 = /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} \d{2}:\d{2}:\d{2} GMT$/;
const feedLinks = [];
for (const [i, item] of items.entries()) {
  for (const field of ['title', 'link', 'guid', 'description', 'pubDate']) {
    const n = (item.match(new RegExp(`<${field}[\\s>]`, 'g')) || []).length;
    check(`feed.xml : item ${i + 1} a exactement un <${field}>`, n === 1, `(${n})`);
  }
  const link = (item.match(/<link>([^<]+)<\/link>/) || [])[1] || '';
  feedLinks.push(link);
  check(`feed.xml : item ${i + 1} lien HTTPS absolu`, /^https:\/\/bot-wow\.com\//.test(link), `(${link})`);
  const rel = artifactPath(link);
  check(`feed.xml : item ${i + 1} lien resolu dans _site`, rel !== null && fs.existsSync(path.join(site, rel)), `(${rel})`);
  const pub = (item.match(/<pubDate>([^<]+)<\/pubDate>/) || [])[1] || '';
  check(`feed.xml : item ${i + 1} pubDate RFC 822`, RFC822.test(pub), `(${pub})`);
  check(`feed.xml : item ${i + 1} pubDate stable et documentee`, pub === PUBDATES[link], `(${pub})`);
  check(`feed.xml : item ${i + 1} description non vide`,
    ((item.match(/<description>([^<]+)<\/description>/) || [])[1] || '').trim().length > 40);
}
check('feed.xml : les 4 guides couverts',
  feedLinks.length === 4 &&
  feedLinks.includes('https://bot-wow.com/guides/choose-wow-fishing-spots/') &&
  feedLinks.includes('https://bot-wow.com/guides/wow-fishing-route-planner/') &&
  feedLinks.includes('https://bot-wow.com/guides/fish-without-a-bot/') &&
  feedLinks.includes('https://bot-wow.com/guides/wow-fishing-profit-calculator/'));
const lastBuild = (feed.match(/<lastBuildDate>([^<]+)<\/lastBuildDate>/) || [])[1] || '';
check('feed.xml : lastBuildDate RFC 822 et stable', RFC822.test(lastBuild) && lastBuild === PUBDATE, `(${lastBuild})`);
check('feed.xml : publie dans _site', fs.existsSync(path.join(site, 'feed.xml')));

/* ---------- 3. robots.txt ---------- */
const robots = fs.readFileSync(path.join(site, 'robots.txt'), 'utf8');
const robotLines = robots.split(/\r?\n/).map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
check('robots.txt : aucune interdiction globale "Disallow: /"',
  !robotLines.some((l) => /^Disallow:\s*\/\s*$/i.test(l)));

const groups = [];
let group = null;
for (const line of robotLines) {
  const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
  if (!m) continue;
  const field = m[1].toLowerCase();
  const value = m[2].trim();
  if (field === 'user-agent') {
    if (!group || group.rules.length) { group = { agents: [], rules: [] }; groups.push(group); }
    group.agents.push(value.toLowerCase());
  } else if ((field === 'allow' || field === 'disallow') && group) {
    group.rules.push({ type: field, path: value });
  }
}
function blockedFor(bot) {
  const name = bot.toLowerCase();
  const own = groups.filter((g) => g.agents.includes(name));
  const applicable = own.length ? own : groups.filter((g) => g.agents.includes('*'));
  for (const g of applicable) {
    const allowsRoot = g.rules.some((r) => r.type === 'allow' && (r.path === '/' || r.path === '/*'));
    for (const r of g.rules) {
      if (r.type !== 'disallow') continue;
      if ((r.path === '/' || r.path === '/*') && !allowsRoot) return true;
    }
  }
  return false;
}
for (const bot of ['Googlebot', 'Bingbot', 'GPTBot', 'PerplexityBot', 'ClaudeBot', 'CCBot']) {
  check(`robots.txt : ${bot} non bloque`, !blockedFor(bot));
}
const sitemaps = robotLines.filter((l) => /^sitemap\s*:/i.test(l)).map((l) => l.replace(/^sitemap\s*:\s*/i, ''));
check('robots.txt : au moins un Sitemap declare', sitemaps.length > 0);
for (const sm of sitemaps) {
  const u = new URL(sm);
  check(`robots.txt : ${sm} en HTTPS sur bot-wow.com`, u.protocol === 'https:' && u.hostname === 'bot-wow.com');
  const rel = u.pathname.replace(/^\/+/, '');
  check(`robots.txt : ${sm} existe dans _site`, fs.existsSync(path.join(site, rel)));
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(failures ? `\nDECOUVERTE : ${failures} ECHEC(S)` : '\nDECOUVERTE : OK');
process.exit(failures ? 1 : 0);
