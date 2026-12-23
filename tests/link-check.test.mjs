#!/usr/bin/env node
/**
 * link-check.test.mjs — aucun lien interne mort.
 *
 * Constat V11 : 74 liens du site pointaient vers l'ancre "#offre" sur
 * l'accueil, ancre qui n'existait pas. Tous ces CTA ("Buy — 20 EUR",
 * "Pricing") ouvraient l'accueil SANS jamais amener a l'offre : le
 * parcours de conversion etait donc coupe au bon endroit.
 *
 * Ce test verifie, sur le code source :
 *   1. chaque lien vers un fichier existe ;
 *   2. chaque ancre "#id" existe dans la page cible ;
 *   3. les liens internes ne pointent pas vers un fichier absent de
 *      l'artefact publie.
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

console.log('=== LIENS INTERNES (aucun lien mort) ===');

/* Toutes les pages HTML publiees (memes entrees que l'artefact). */
const pages = [];
for (const f of FILES) {
  if (f.endsWith('.html') && fs.existsSync(path.join(REPO, f))) pages.push(f);
}
for (const d of DIRS) {
  const base = path.join(REPO, d);
  if (!fs.existsSync(base)) continue;
  (function walk(dir, rel = '') {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), r);
      else if (e.name.endsWith('.html')) pages.push(`${d}/${r}`.replace(/\\/g, '/'));
    }
  })(base);
}

/* Ancres declarees par page. */
const anchors = new Map();
for (const p of pages) {
  const html = fs.readFileSync(path.join(REPO, p), 'utf8');
  const ids = new Set();
  for (const m of html.matchAll(/\sid="([^"]+)"/g)) ids.add(m[1]);
  for (const m of html.matchAll(/\sname="([^"]+)"/g)) ids.add(m[1]);
  anchors.set(p, ids);
}

/* Résout les URL de pages, y compris les répertoires servis par index.html.
   ./#ancre et ../#ancre doivent être contrôlés contre l'ancre de la page cible,
   pas seulement contre l'existence du répertoire. */
function resolvePageTarget(fromPage, rawTarget) {
  const dir = path.posix.dirname(fromPage);
  const target = rawTarget.split('?')[0];
  /* Chemin absolu (/buy, /assets/...) : resolu depuis la racine du site,
     pas depuis le dossier de la page. Indispensable pour la 404, servie
     a toute profondeur (QA 2026-12-21 : ses liens sont absolus). */
  let key = target.startsWith('/')
    ? path.posix.normalize(target.slice(1))
    : path.posix.normalize(path.posix.join(dir, target));
  if (!key || key === '.') key = 'index.html';
  else {
    const absolute = path.join(REPO, key);
    if (fs.existsSync(absolute) && fs.statSync(absolute).isDirectory()) {
      key = path.posix.join(key, 'index.html');
    } else if (!fs.existsSync(absolute) && fs.existsSync(path.join(REPO, key + '.html'))) {
      key += '.html';
    } else if (!fs.existsSync(absolute) && fs.existsSync(path.join(REPO, key, 'index.html'))) {
      key = path.posix.join(key, 'index.html');
    }
  }
  return key;
}

const brokenFiles = [];
const brokenAnchors = [];

for (const p of pages) {
  const html = fs.readFileSync(path.join(REPO, p), 'utf8');
  const dir = path.posix.dirname(p);

  for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    const raw = m[1].trim();
    if (!raw) continue;
    if (/^(https?:|mailto:|tel:|data:|javascript:)/i.test(raw)) continue; // externes

    const [rawTarget, anchor] = raw.split('#');
    // on ignore la query string (?v=stamp) pour la resolution du fichier
    const target = rawTarget.split('?')[0];

    if (target === '') {
      // ancre dans la meme page
      if (anchor && !anchors.get(p).has(anchor)) {
        brokenAnchors.push(`${p} -> #${anchor}`);
      }
      continue;
    }

    // Résout le chemin vers un fichier réel ; ./ et ../ représentent index.html.
    const withIndex = resolvePageTarget(p, target);
    // Polices auto-hebergees : le .woff2 preload n'existe dans le depot
    // qu'en .woff2.b64, materialise par build-site.mjs dans l'artefact.
    const exists = fs.existsSync(path.join(REPO, withIndex))
      || (withIndex.endsWith('.woff2') && fs.existsSync(path.join(REPO, withIndex + '.b64')));

    if (!exists) {
      brokenFiles.push(`${p} -> ${raw}`);
      continue;
    }

    // ancre dans la page cible
    if (anchor) {
      const targetKey = withIndex;
      const ids = anchors.get(targetKey);
      if (ids && !ids.has(anchor)) {
        brokenAnchors.push(`${p} -> ${raw} (ancre #${anchor} absente de ${targetKey})`);
      }
    }
  }
}

check(`aucun lien vers un fichier inexistant (${pages.length} pages verifiees)`,
  brokenFiles.length === 0, `(${brokenFiles.length} : ${brokenFiles.slice(0, 6).join(' | ')})`);
check('aucune ancre interne morte', brokenAnchors.length === 0,
  `(${brokenAnchors.length} : ${brokenAnchors.slice(0, 6).join(' | ')})`);

/* 4. Les attributs data-* qui portent une URL locale deviennent de vraies
      references au runtime : assets/film.js:22-25 remplace le src de
      img.pixel-sprite par la valeur de data-gif. Un data-gif faux produit
      donc un 404 sur la page, invisible aux controles href/src ci-dessus.
      Constat 2026-12-01 : 6 pages localisees (de, es, it, pl, pt-br, ru)
      avaient data-gif="./assets/pixel/buddy.gif" alors que le gif vit a la
      racine -> 404 sur /de/, /es/, ... en production, seul "/" etait bon. */
const brokenDataUrls = [];
for (const p of pages) {
  const html = fs.readFileSync(path.join(REPO, p), 'utf8');
  for (const m of html.matchAll(/\sdata-[a-z-]+="([^"]+)"/g)) {
    const raw = m[1].trim();
    if (!raw) continue;
    if (/^(https?:|mailto:|tel:|data:|javascript:|#)/i.test(raw)) continue;
    const clean = raw.split('?')[0].split('#')[0];
    // seules les valeurs qui ressemblent a un chemin de fichier sont des URL
    if (!/\.(png|gif|jpe?g|webp|avif|svg|mp4|webm|webmanifest|css|js|mjs|json|woff2?|html?|ico|txt)$/i.test(clean)) continue;
    let key;
    if (clean.startsWith('/')) key = path.posix.normalize(clean.slice(1));
    else key = resolvePageTarget(p, clean);
    if (!fs.existsSync(path.join(REPO, key))) brokenDataUrls.push(`${p} -> ${raw}`);
  }
}

check('aucune URL locale morte dans un attribut data-*', brokenDataUrls.length === 0,
  `(${brokenDataUrls.length} : ${brokenDataUrls.slice(0, 6).join(' | ')})`);

/* L'ancre historique "#offre" doit exister sur les deux accueils : 74
   liens du site en dependent. */
for (const home of ['index.html', 'fr/index.html']) {
  const ids = anchors.get(home);
  check(`${home} : l'ancre #offre existe`, ids.has('offre'));
  check(`${home} : l'ancre #buy existe`, ids.has('buy'));
}

/* Les liens vers l'accueil depuis les autres pages doivent viser une
   ancre reellement presente. */
{
  const links = [];
  for (const p of pages) {
    const html = fs.readFileSync(path.join(REPO, p), 'utf8');
    for (const m of html.matchAll(/href="([^"]*#offre)"/g)) links.push(`${p} -> ${m[1]}`);
  }
  check('la vente ne dépend plus de liens #offre', links.length === 0, `(${links.length} liens)`);
}

/* 5. Livraison du hub guides/ (2026-12-09). Contexte mesure au navigateur
      reel : GET /guides/ renvoyait la 404 non styleee et
      /guides/fish-without-a-bot/ aussi. Le hub et le 2e guide vivent dans
      leur propre sitemap (le sitemap-guides.xml historique est verrouille
      sur le seul canonical du guide planificateur par les tests existants),
      et chaque page porte des cibles tactiles de 44x44 minimum. */
{
  const guides = ['guides/index.html', 'guides/fish-without-a-bot/index.html'];
  const canonicals = {
    'guides/index.html': 'https://bot-wow.com/guides/',
    'guides/fish-without-a-bot/index.html': 'https://bot-wow.com/guides/fish-without-a-bot/',
  };
  const sitemaps = {
    'sitemap-guides-index.xml': canonicals['guides/index.html'],
    'sitemap-guides-fish-without-a-bot.xml': canonicals['guides/fish-without-a-bot/index.html'],
  };
  const robots = fs.readFileSync(path.join(REPO, 'robots.txt'), 'utf8');
  for (const [sm, canonical] of Object.entries(sitemaps)) {
    check(`${sm} publie dans l'artefact`, FILES.includes(sm));
    const xml = fs.readFileSync(path.join(REPO, sm), 'utf8');
    const locs = xml.split('<loc>').slice(1).map((p) => p.split('</loc>')[0]);
    check(`${sm} contient uniquement ${canonical}`,
      locs.length === 1 && locs[0] === canonical, `(${locs.join(', ')})`);
    check(`robots.txt reference ${sm}`, robots.includes('Sitemap: https://bot-wow.com/' + sm));
  }
  for (const page of guides) {
    const html = fs.readFileSync(path.join(REPO, page), 'utf8');
    check(`${page} indexable et canonical`,
      html.includes('<meta name="robots" content="index,follow">') &&
      html.includes('<link rel="canonical" href="' + canonicals[page] + '">'));
    const nav = (html.match(/\.navlinks\s+a\s*\{[^}]*\}/) || [''])[0];
    const footer = (html.match(/footer\s+p\s+a\s*\{[^}]*\}/) || [''])[0];
    for (const [name, block] of [['navigation', nav], ['pied de page', footer]]) {
      check(`${page} : liens de ${name} a 44px minimum en largeur ET hauteur`,
        /min-width:\s*44px/.test(block) && /min-height:\s*44px/.test(block));
    }
  }
  const hub = fs.readFileSync(path.join(REPO, 'guides/index.html'), 'utf8');
  check('le hub relie les deux guides', hub.includes('href="./wow-fishing-route-planner/"') &&
    hub.includes('href="./fish-without-a-bot/"'));
}

/* 6. Offre et CTA collant mobile sur les 3 pages guides (2026-12-09).
      Mesure au navigateur reel : aucun prix n'etait affiche sur les guides,
      et les pages longues n'avaient aucun rappel d'action en bas d'ecran.
      Les prix sont ceux du contrat produit : 9 EUR / 29 EUR, une fois. */
for (const page of ['guides/index.html', 'guides/fish-without-a-bot/index.html',
  'guides/wow-fishing-route-planner/index.html']) {
  const html = fs.readFileSync(path.join(REPO, page), 'utf8');
  check(`${page} : prix reels affiches (9,00 et 29,00 EUR, une fois)`,
    html.includes('Planner is 9,00 € once') && html.includes('Studio is 29,00 € once'));
  check(`${page} : aucun delai de livraison promis`, !/24\s*h|within\s*24|sous\s*24/i.test(html));
  const gbarCss = (html.match(/\.gbar\s*\{[^}]*\}/) || [''])[0];
  const gbarBtn = (html.match(/\.gbar\s+\.(?:button|cta)\s*\{[^}]*\}/) || [''])[0];
  check(`${page} : barre CTA collante avec safe-area`, /position:fixed/.test(gbarCss) &&
    /safe-area-inset-bottom/.test(gbarCss));
  check(`${page} : bouton de la barre a 44px minimum en largeur ET hauteur`,
    /min-height:\s*44px/.test(gbarBtn) && /min-width:\s*44px/.test(gbarBtn));
}

/* 7. Maillage entrant vers les guides (2026-12-13, re-applique 2026-12-18
      sur main 70c13a23 extensionless). Defaut re-mesure : 0 lien interne
      depuis les pages commerciales/accueil vers /guides/ ou les deux
      guides — pages SEO orphelines du maillage. Chaque page ci-dessous
      doit garder son lien contextuel descriptif. */
for (const [page, href] of [
  ['index.html', './guides/'],
  ['features.html', './guides/wow-fishing-route-planner/'],
  ['faq.html', './guides/wow-fishing-route-planner/'],
  ['faq.html', './guides/fish-without-a-bot/'],
  ['demo.html', './guides/wow-fishing-route-planner/'],
  ['compare.html', './guides/fish-without-a-bot/'],
]) {
  const html = fs.readFileSync(path.join(REPO, page), 'utf8');
  check(`${page} relie ${href} (maillage guides)`, html.includes(`href="${href}"`));
}

console.log(failures === 0 ? '\nLIENS INTERNES : OK' : `\nLIENS INTERNES : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
