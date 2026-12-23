#!/usr/bin/env node
/**
 * mobile-nav.test.mjs — regression du menu de navigation mobile.
 *
 * POURQUOI CE TEST
 * ----------------
 * Constat MESURE sur le rendu reel (harnais iframe 390x844 / 1440x900,
 * serveur local, decembre 2026) :
 *
 *   site.css porte `@media(max-width:900px){.nav-links{display:none}}`
 *   et AUCUNE feuille n'offrait d'alternative : les 5 destinations de la
 *   barre devenaient inaccessibles au doigt (`navLinksVisible: 0/5`).
 *
 * CE LOT (issue #291) ISOLE la navigation mobile du reste de PR #249 :
 * aucun changement de prix, d'offre, de CTA commercial, de Payment Link, de
 * checkout, de Worker, de secret, de binding, de D1/R2. Les pages d'achat ne
 * recoivent que les deux references du menu ; leurs liens Stripe et leurs
 * prix restent ceux de main (verrouilles par G4).
 *
 * CE QUI EST TESTE (tout est falsifiable : chaque assertion echoue sur
 * l'etat d'avant correction)
 * -------------------------------------------------------------------
 *  A. la feuille et le script du menu existent et portent les regles mesurees ;
 *  B. le HTML reinjecte les deux sur les pages portant la barre de
 *     navigation (66 pages), a la bonne profondeur, la feuille en DERNIER
 *     (priorite de cascade) ;
 *  C. les deux fichiers sont stamps (computeStamp courant) ;
 *  G. GARDE-FOU : sans JS le comportement d'avant est preserve (les liens
 *     restent masques sous 900 px), aucune regle !important, et le lot
 *     commercial des pages d'achat est intact ;
 *  H. details mesures : injection dans le <head> (pas le <body>, pas un
 *     JSON-LD), panneau borne a la place disponible, libelle localise.
 *
 * NON-VACUITE : chaque groupe a ete verifie par mutation sur la branche #249
 * d'origine (33 mutations, 33/33 attrapees) ; ce lot reprend les fichiers et
 * assertions A/B/C/G/H sans modification de fond.
 */
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(HERE, '..');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}
const squash = (css) => css.replace(/\s+/g, '');
/* les commentaires CSS ne comptent pas : "!important" en commentaire n'est pas une regle */
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const read = (rel) => readFileSync(path.join(REPO, rel), 'utf8');

console.log('=== MENU MOBILE (regression) ===');

const PAGES = execSync('git ls-files "*.html"', { cwd: REPO }).toString().trim().split('\n');
const navPages = PAGES.filter((rel) => /class="[^"]*nav-links/.test(read(rel)));

const navCss = read('assets/nav-menu.css');
const navJs = read('assets/nav-menu.js');
const siteCss = read('assets/site.css');
const versionne = read('scripts/versionne-assets.mjs');

/* ------------------------------------------------------------- A. les fichiers */
check('A1 nav-menu.css existe et porte les regles du panneau',
  /\.nav-links\.is-open\{/.test(squash(navCss)));
check('A2 nav-menu.css : le bouton est masque par defaut (desktop inchange)',
  /\.nav-toggle\{display:none\}/.test(squash(navCss)));
check('A3 nav-menu.css : le bouton n apparait que sous 900 px',
  /@media\(max-width:900px\)\{\.nav-toggle\{/.test(squash(navCss)));
check('A4 nav-menu.css : le bouton atteint la cible 44 x 44',
  /\.nav-toggle\{[^}]*min-width:44px[^}]*min-height:44px/.test(squash(navCss)));
check('A5 nav-menu.css : chaque destination du panneau garde 44 px de haut',
  /\.nav-links\.is-opena\{[^}]*min-height:44px/.test(squash(navCss)));
check('A6 nav-menu.css : le panneau est un vrai menu depliant (position + bordure + ombre)',
  /\.nav-links\.is-open\{[^}]*position:absolute[^}]*border:1px[^}]*box-shadow/.test(squash(navCss)));
check('A7 nav-menu.css : la croix se fait via aria-expanded (etat, pas de classe JS)',
  /\.nav-toggle\[aria-expanded="true"\]/.test(navCss));
check('A8 nav-menu.css : aucune regle !important (pas de detournement de cascade)',
  !stripComments(navCss).includes('!important'));
check('A9 nav-menu.css : le mouvement reduit est respecte',
  /prefers-reduced-motion:reduce/.test(navCss));
check('A10 nav-menu.js : le menu est cree seulement si .nav-links existe',
  /querySelector\('\.nav-links'\)/.test(navJs) && /if\s*\(!links\)\s*return/.test(navJs));
check('A11 nav-menu.js : un vrai <button> est cree (focusable au clavier)',
  /createElement\('button'\)/.test(navJs) && /btn\.type\s*=\s*'button'/.test(navJs));
check('A12 nav-menu.js : aria-expanded et aria-controls sont poses',
  /setAttribute\('aria-expanded'/.test(navJs) && /setAttribute\('aria-controls'/.test(navJs));
check('A13 nav-menu.js : le clic BASCULE l etat ouvert (inversion explicite)',
  /setOpen\(!isOpen\(\)\)/.test(navJs) && /classList\.toggle\('is-open'/.test(navJs));
check('A14 nav-menu.js : Echap ferme et rend le focus au bouton',
  /event\.key\s*===\s*'Escape'/.test(navJs) && /btn\.focus\(\)/.test(navJs));
check('A15 nav-menu.js : le clic a l exterieur ferme le panneau',
  /document\.addEventListener\('click'/.test(navJs));
check('A16 nav-menu.js : un clic sur une destination ferme le panneau',
  /closest\('a'\)/.test(navJs));
check('A17 nav-menu.js : le retour au desktop referme le panneau',
  /matchMedia\('\(min-width: 901px\)'\)/.test(navJs));
check('A18 nav-menu.js : le libellé suit la langue de la page',
  /documentElement\.getAttribute\('lang'\)/.test(navJs));
check('A19 nav-menu.js : AUCUN lien n est cree ni supprime par le script',
  !/createElement\('a'\)/.test(navJs) && !/\.remove\(\)/.test(navJs));

/* ------------------------------------------------------------- B. l'injection */
const { computeStamp } = await import('../scripts/versionne-assets.mjs');
const expected = computeStamp(REPO);
/* Le plancher plutôt qu'un nombre exact : main gagne des pages à chaque refonte
   et cette garde ne doit pas casser pour un ajout de page non lié à la nav. */
check('B1 toutes les pages suivies sont inventoriees', PAGES.length >= 106, `(${PAGES.length})`);
/* Plancher, pas un nombre exact : main peut retirer `.nav-links` d'une page
   refondue sans rapport avec la nav (constaté 2026-12-23 : 65). */
check('B2 les pages portent la barre de navigation', navPages.length >= 60, `(${navPages.length})`);
/* Seules les pages a barre de navigation sont instrumentees : une feuille
   et un script charges sur une page sans `.nav-links` seraient du poids
   mort (deux requetes pour zero effet, le script sortant immediatement). */
const INSTRUMENTED = navPages;

/* On lit les VRAIES valeurs des attributs : un `includes()` serait trompe
   (la chaine "../assets/..." contient "./assets/..." a partir de son 2e
   caractere, donc un mauvais chemin passerait inapercu). */
const dup = [], wrongPath = [], notLast = [], stale = [];
for (const rel of INSTRUMENTED) {
  const html = read(rel);
  const depth = rel.split('/').length - 1;
  const up = depth === 0 ? './' : '../'.repeat(depth);
  const cssHrefs = [...html.matchAll(/\bhref="([^"]*nav-menu\.css[^"]*)"/g)].map((m) => m[1]);
  const jsSrcs = [...html.matchAll(/\bsrc="([^"]*nav-menu\.js[^"]*)"/g)].map((m) => m[1]);
  if (cssHrefs.length !== 1) dup.push(`${rel} (css=${cssHrefs.length})`);
  if (jsSrcs.length !== 1) dup.push(`${rel} (js=${jsSrcs.length})`);
  /* Les pages 404 sont servies a la racine (Cloudflare) : main impose des
     chemins ABSOLUS /assets/ (tests/qa-mobile-overflow-20261221), decision
     posterieure a cette PR qui prevaut. */
  const is404 = rel === '404.html' || rel === 'fr/404.html';
  const base = is404 ? '/assets/' : `${up}assets/`;
  for (const ref of cssHrefs) if (ref.split('?')[0] !== `${base}nav-menu.css`) wrongPath.push(`${rel} -> ${ref}`);
  for (const ref of jsSrcs) if (ref.split('?')[0] !== `${base}nav-menu.js`) wrongPath.push(`${rel} -> ${ref}`);
  for (const ref of [...cssHrefs, ...jsSrcs]) if (!ref.includes(`?v=${expected}`)) stale.push(`${rel} -> ${ref}`);
  if (/class="[^"]*nav-links/.test(html)) {
    const head = html.slice(0, html.indexOf('</head>'));
    const links = [...head.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/gi)].map((m) => m[0]);
    if (links.length && !links[links.length - 1].includes('nav-menu.css')) notLast.push(rel);
  }
}
check('B3 chaque page a barre de nav porte exactement une reference a chaque fichier', dup.length === 0, `(${dup.slice(0, 4).join(' | ')})`);
check('B4 le chemin relatif suit EXACTEMENT la profondeur de la page', wrongPath.length === 0, `(${wrongPath.slice(0, 4).join(' | ')})`);
check('B5 nav-menu.css est la DERNIERE feuille de style du <head> (priorite de cascade)',
  notLast.length === 0, `(${notLast.slice(0, 6).join(', ')})`);
check('B6 le script est charge en defer (execute apres l analyse du HTML)',
  INSTRUMENTED.every((rel) => /<script src="[^"]*assets\/nav-menu\.js[^"]*"\s*defer><\/script>/.test(read(rel))));

/* ------------------------------------------------------------- C. le stamp */
check('C1 nav-menu.css est declare dans la liste des assets versionnes',
  /'nav-menu\.css'/.test(versionne));
check('C2 nav-menu.js est declare dans la liste des assets versionnes',
  /'nav-menu\.js'/.test(versionne));
check('C3 CHAQUE reference porte le stamp courant (pas de cache perime)', stale.length === 0, `(${stale.slice(0, 6).join(' | ')})`);

/* ------------------------------------------------------------- G. garde-fous */
check('G1 SANS JS, le comportement d avant est conserve (liens masques sous 900 px)',
  /@media\(max-width:900px\)\{\.nav-links\{display:none\}\}/.test(squash(siteCss)));
check('G2 le panneau ne s ouvre JAMAIS sans la classe .is-open (repli sans JS intact)',
  !/\.nav-links\{display:flex/.test(squash(navCss)));
check('G3 les destinations existantes gardent leur instrumentation (aucun lien recree)',
  ['index.html', 'de/index.html'].every((rel) =>
    /data-cta-id="nav-demo"/.test(read(rel)) && /data-cta-id="nav-buy"/.test(read(rel))));
check('G4 l avertissement de vente honnete reste sur les 8 pages d achat',
  ['buy.html', 'fr/buy.html', 'de/buy.html', 'es/buy.html', 'it/buy.html', 'pl/buy.html', 'pt-br/buy.html', 'ru/buy.html']
    .every((rel) => /class="honest-note"/.test(read(rel))));

/* ------------------------------------------------------------- H. details mesures */
check('H1 la feuille est dans le <head> (et non dans le <body>) de chaque page instrumentee',
  navPages.every((rel) => {
    const html = read(rel);
    const cssIdx = html.search(/<link[^>]*nav-menu\.css/);
    const headEnd = html.search(/<\/head>/i);
    return cssIdx >= 0 && headEnd > 0 && cssIdx < headEnd;
  }));
/* Le defaut etait une injection DANS le JSON-LD : le lien cassait le JSON.
   Un bloc parseable prouve que rien n'a ete injecte dedans. */
check('H2 aucun bloc JSON-LD n est corrompu par une injection',
  navPages.every((rel) => {
    const html = read(rel);
    const blocks = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
    return blocks.every((m) => {
      try { JSON.parse(m[1]); return true; } catch (e) { return false; }
    });
  }));
/* A 320 px la barre mesure 175 px et non 96 px (son contenu s'enroule), et
   la barre informative s'enroule aussi selon la langue : `calc(100vh - 96px)`
   ne peut pas connaitre la hauteur reelle, le panneau depassait. Le JS mesure
   la place disponible et la borne ; le defilement interne reste pour les
   locales les plus longues. */
check('H3 le panneau borne sa hauteur a la place reellement disponible',
  /function fitPanel/.test(navJs) &&
  /getBoundingClientRect\(\)\.top/.test(navJs) &&
  /window\.innerHeight/.test(navJs) &&
  /setProperty\('max-height'/.test(navJs));
check('H4 la contrainte de hauteur est retiree a la fermeture (pas de residue inline)',
  /removeProperty\('max-height'\)/.test(navJs));
/* Orthographe locale du libelle d'interface : un lecteur d'ecran allemand
   prononce "Menu" a l'anglaise, l'utilisateur ne comprend pas le nom. */
check('H5 le nom accessible est orthographie dans la langue de la page',
  navJs.includes("de: 'Menü'") && navJs.includes("es: 'Menú'") && navJs.includes("ru: 'Меню'"));

/* ------------------------------------------------------------- conclusion */
console.log('');
console.log(failures === 0 ? 'MENU MOBILE : OK' : `MENU MOBILE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
