#!/usr/bin/env node
/**
 * internal-linking-coverage.test.mjs — aucune page indexable publiee sans
 * lien interne entrant (decouverte par le graphe, pas seulement par le
 * sitemap).
 *
 * Constat mesure le 2026-12-06 sur cet etat du depot : 3 pages indexables
 * listees dans les sitemaps n'avaient AUCUN lien <a> entrant —
 * docs/mobile/, docs/commercial-reset-launcher/ et le guide
 * guides/wow-fishing-route-planner/. Le sitemap les faisait connaitre,
 * mais aucune page du site ne permettait a un visiteur (ou a un robot)
 * de les atteindre en suivant des liens.
 *
 * Correction de ce cycle : le guide (seule de ces 3 pages qui ne soit pas
 * modifiee par une PR ouverte) porte desormais un lien contextuel vers
 * docs/mobile/ a l'etape "Follow the route manually", la ou la page
 * decrit justement le fait de garder la route visible en deplacement.
 *
 * Le test verifie :
 *   1. docs/mobile/index.html a au moins un lien interne entrant ;
 *   2. ce lien vient d'une page publiee et pointe vers une page publiee ;
 *   3. aucune autre page indexable publiee n'est orpheline, sauf les
 *      exceptions documentees ci-dessous (elles restent a corriger des
 *      que les PR ouvertes qui les chevauchent seront fusionnees).
 *
 * Piege de methode deja rencontre : un premier script de mesure resolvait
 * un href racine-absolu ("/", "/faq.html") comme un chemin RELATIF au
 * dossier de la page source, ce qui inventait de faux liens entrants (le
 * guide paraissait avoir 1 lien entrant : son propre href="/"). Les trois
 * formes d'href sont donc distinguees explicitement ici.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILES, DIRS } from '../scripts/build-site.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

console.log('=== MAILLAGE INTERNE (aucune page indexable orpheline) ===');

/* 1. Pages publiees, memes entrees que l'artefact et que link-check. */
const pages = new Set();
for (const f of FILES) if (f.endsWith('.html') && fs.existsSync(path.join(REPO, f))) pages.add(f);
for (const d of DIRS) {
  const base = path.join(REPO, d);
  if (!fs.existsSync(base)) continue;
  (function walk(dir, rel = '') {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), r);
      else if (e.name.endsWith('.html')) pages.add(`${d}/${r}`.replace(/\\/g, '/'));
    }
  })(base);
}

/* 2. Indexabilite reelle (meta robots), comme le fait le sitemap. */
const isNoindex = (file) => {
  const html = fs.readFileSync(path.join(REPO, file), 'utf8');
  const m = html.match(/<meta[^>]+name=["']robots["'][^>]+content=["']([^"']*)["']/i);
  return m ? m[1].toLowerCase().includes('noindex') : false;
};

/* 3. Resolution d'un href interne vers un fichier publie.
       Trois formes : URL absolue du site, racine-absolue, relative. */
function resolve(fromFile, href) {
  let h = href.split('#')[0].split('?')[0].trim();
  if (!h || /^(https?:|mailto:|tel:|javascript:|data:)/i.test(h)) return null;
  let p;
  if (/^https?:\/\/(www\.)?bot-wow\.com/i.test(h)) p = h.replace(/^https?:\/\/(www\.)?bot-wow\.com/i, '').replace(/^\//, '');
  else if (h.startsWith('/')) p = h.replace(/^\//, '');            // racine du site
  else p = path.posix.normalize(path.posix.join(path.posix.dirname('/' + fromFile), h)).replace(/^\//, '');
  if (p === '' || p.endsWith('/')) p += 'index.html';
  /* 2026-12-23 (fusion main) : le site sert des URL SANS extension
     (Cloudflare Pages : /features -> features.html, commit 9e9afb29).
     On resout vers la page publiee reelle avant de conclure a l'absence. */
  else if (!p.endsWith('.html')) {
    if (pages.has(p + '.html')) p += '.html';
    else if (pages.has(p + '/index.html')) p += '/index.html';
  }
  if (!p.endsWith('.html')) return null;
  return p;
}

/* 4. Liens entrants reels : un lien de la page vers elle-meme ne compte pas. */
const inbound = new Map([...pages].map(p => [p, new Set()]));
for (const from of pages) {
  const html = fs.readFileSync(path.join(REPO, from), 'utf8');
  for (const m of html.matchAll(/<a\s[^>]*href=["']([^"']+)["']/gi)) {
    const target = resolve(from, m[1]);
    if (target && target !== from && pages.has(target)) inbound.get(target).add(from);
  }
}

/* 5. Exceptions documentees : orphelines connues, a corriger des que les
      PR ouvertes qui modifient leurs pages cibles seront fusionnees. */
const EXCEPTIONS = new Map([

/* 2026-12-07 (cycle guides 2) : l'exception du guide planner est LEVEE.
   Le guide guides/wow-fishing-route-planner/ avait ete liste ici faute de
   hub : docs/index.html, index.html et faq.html sont modifies par la PR
   #299 (bump de stamp), donc aucun lien entrant ne pouvait y etre ajoute
   dans ce cycle. La page guides/fish-without-a-bot/ creee aujourd'hui est
   justement son vis-a-vis : elle renvoie vers le planner dans la FAQ
   ("Does it move or click for my character?"), dans sa section
   "Try the planner" et dans son pied de page. Le guide n'est donc plus
   orphelin et l'entree d'exception devenait fausse. Le test 3 ci-dessus
   continue de couvrir la page : si ce lien disparait, elle redevient
   orpheline et "aucune page indexable orpheline hors exceptions" echoue. */
  ['docs/commercial-reset-launcher/index.html',
    'aucune page publiee ne pointe vers lui ; les hubs sont modifies par la PR #299 -> lien a ajouter apres fusion'],
/* 2026-12-23 (fusion main) : la page FR du guide spots a ete creee par main
   (e588fb1c) apres ce cycle ; elle n'a aucun <a> entrant (seulement les
   annotations hreflang du head). A raccorder quand le hub fr/guides/ sera
   cree. L'exception est verifiee : si un lien entrant apparait, ce test
   echoue et force a la retirer. */
  ['fr/guides/choose-wow-fishing-spots/index.html',
    'page FR creee par main le 2026-12-23, aucun lien <a> entrant ni hub fr/guides/ ; a raccorder'],
]);

const indexable = [...pages].filter(p => !isNoindex(p));
const orphans = indexable.filter(p => (inbound.get(p) || new Set()).size === 0);
const unexpected = orphans.filter(p => !EXCEPTIONS.has(p));

/* --- assertions --- */

const mobile = 'docs/mobile/index.html';
const mobileSources = [...(inbound.get(mobile) || [])];
check(`${mobile} a au moins un lien interne entrant`, mobileSources.length > 0,
  `sources=${JSON.stringify(mobileSources)}`);
check(`${mobile} est bien publiee et indexable`, pages.has(mobile) && !isNoindex(mobile));
/* 2026-12-23 (fusion main) : la refonte de main a reecrit le guide planner ;
   le lien contextuel vers docs/mobile vit desormais dans le guide
   fish-without-a-bot. L'invariant verrouille reste : au moins un guide
   publie pointe vers docs/mobile. */
check('le lien vers docs/mobile provient d\'un guide publie', mobileSources.some(s => s.startsWith('guides/')),
  `sources=${JSON.stringify(mobileSources)}`);
check('chaque source est une page publiee', mobileSources.every(s => pages.has(s)),
  `sources=${JSON.stringify(mobileSources)}`);

check(`aucune page indexable orpheline hors exceptions (${indexable.length} pages, ${orphans.length} orphelines dont ${orphans.length - unexpected.length} documentees)`,
  unexpected.length === 0, JSON.stringify(unexpected));

for (const [p, reason] of EXCEPTIONS) {
  check(`exception documentee toujours orpheline et justifiee : ${p}`,
    orphans.includes(p) && reason.length > 20, `orpheline=${orphans.includes(p)} raison="${reason.slice(0, 60)}..."`);
}

console.log(`MAILLAGE INTERNE : ${failures === 0 ? 'OK' : failures + ' ECHEC(S)'} (${pages.size} pages publiees, ${indexable.length} indexables)`);
if (failures > 0) process.exit(1);