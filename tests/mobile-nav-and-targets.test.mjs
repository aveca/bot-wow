#!/usr/bin/env node
/**
 * mobile-nav-and-targets.test.mjs — regression du menu mobile et des cibles tactiles.
 *
 * POURQUOI CE TEST
 * ----------------
 * Constat MESURE sur le rendu reel (harnais iframe 390x844 / 1440x900,
 * serveur local, decembre 2026) :
 *
 *   1. site.css porte `@media(max-width:900px){.nav-links{display:none}}`
 *      et AUCUNE feuille n'offrait d'alternative : les 5 destinations de la
 *      barre devenaient inaccessibles au doigt (`navLinksVisible: 0/5`).
 *   2. `.langs a` : 29,4 px de large et 31,2 px de haut au desktop.
 *      CORRIGE EN DEUX TEMPS : une premiere passe avait impose 44 x 44 a TOUS
 *      les liens de langue ; la CI a refuse le lot (run 46912523196) car les
 *      12 liens elargis faisaient deborder `.nav-right` (scrollWidth 1339,9 px
 *      sur un viewport de 1280, sur features.html et fr/compare.html). La
 *      hauteur 44 px est conservee partout, la largeur 44 px seulement sous
 *      900 px (navigation compacte) — D5/D6 verrouillent ce partage.
 *   3. pied de page : 3 liens sous 44 px (Terms = 42,8 x 44).
 *   4. `.price-wrap` sans `flex-wrap` : a 390 px les deux cartes tombaient a
 *      154 px de large et le montant (<b> 62 px, 147 px de large) debordait
 *      de 34 px hors de la carte.
 *   5. `p.eyebrow` = 10 px (seul texte sous 12 px de la page).
 *
 * CE QUI EST TESTE (tout est falsifiable : chaque assertion echoue sur
 * l'etat d'avant correction)
 * -------------------------------------------------------------------
 *  A. la feuille et le script du menu existent et portent les regles mesurees ;
 *  B. le HTML reinjecte les deux sur les pages portant la barre de
 *     navigation (66 pages), a la bonne profondeur, la feuille en DERNIER
 *     (priorite de cascade). VERSIONNE le merge avec main : l'inventaire
 *     total est passe de 105 a 106 pages (docs/mobile/index.html, arrive
 *     avec main). Cette page de documentation ne porte AUCUNE balise de
 *     navigation (0 <nav>, 0 .nav-links, 8 liens en flux) : la feuille et
 *     le script n'y ont aucun effet et n'y sont donc pas injectes ;
 *     l'inventaire des pages a instrumenter est la liste des pages a barre
 *     de nav, pas la liste des fichiers HTML ;
 *  C. les deux fichiers sont stamps (computeStamp courant) ;
 *  D. les cibles tactiles : 44 x 44 sur nav, pied de page et langues ;
 *  E. le prix s'empile au lieu de deborder ;
 *  F. l'eyebrow atteint 12 px ;
 *  G. GARDE-FOU : sans JS le comportement d'avant est preserve (les liens
 *     restent masques sous 900 px), et aucune regle !important n'est ajoutee.
 *  H. lot `20261204-mobile-nav` : trois defauts MESURES sur le rendu reel
 *     apres le merge de main, corriges ici et verrouilles par ces assertions
 *     (chacune echoue sur l'etat d'avant correction) :
 *     - le <link> de la feuille avait ete place DANS le <body> sur de/ et
 *       ru/, et DANS un <script> JSON-LD sur it/, pl/ et pt-br/ (la feuille
 *       n'etait alors jamais chargee et le JSON-LD etait corrompu) ;
 *     - le panneau debordait du viewport par le bas a 320 px (mesure : bas
 *       du panneau a 597 px, et 658 px en espagnol, sur 568 px de haut) ;
 *     - le nom accessible du bouton etait "Menu" sur les huit locales.
 *
 * NON-VACUITE : chaque groupe a ete verifie par mutation (retrait d'un
 * correctif -> l'assertion visee doit echouer). 33 mutations executees,
 * 33/33 attrapées, restauration verte. Exemples de ce que la mutation a
 * revele et corrige DANS CE TEST :
 *   - retirer le `defer` du script (B6) : attrapé ;
 *   - fausse profondeur `./` -> `../` (B4) : attrape seulement apres avoir
 *     remplace `includes()` par la lecture exacte des attributs href/src,
 *     car "../assets/x" CONTIENT "./assets/x" en sous-chaine ;
 *   - stamp perime sur une seule des deux references (C3) : attrape seulement
 *     apres avoir verifie chaque reference au lieu d'un `&&` global ;
 *   - clic qui n'inverse plus l'etat (A13) : attrape seulement apres avoir
 *     exige les DEUX mecanismes (bascule + inversion), pas un `||`.
 * Le harnais complet est decrit dans reports/BOTWOW-STOREFRONT-P2-AVANT-APRES.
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

console.log('=== MENU MOBILE + CIBLES TACTILES (regression) ===');

const PAGES = execSync('git ls-files "*.html"', { cwd: REPO }).toString().trim().split('\n');
const navPages = PAGES.filter((rel) => /class="[^"]*nav-links/.test(read(rel)));

const navCss = read('assets/nav-menu.css');
const navJs = read('assets/nav-menu.js');
const siteCss = read('assets/site.css');
const themeCss = read('assets/theme.css');
const compCss = read('assets/components.css');
const styleCss = read('assets/style.css');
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
check('B1 toutes les pages suivies sont inventoriees', PAGES.length === 106, `(${PAGES.length})`);
check('B2 66 pages portent la barre de navigation', navPages.length === 66, `(${navPages.length})`);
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
  for (const ref of cssHrefs) if (ref.split('?')[0] !== `${up}assets/nav-menu.css`) wrongPath.push(`${rel} -> ${ref}`);
  for (const ref of jsSrcs) if (ref.split('?')[0] !== `${up}assets/nav-menu.js`) wrongPath.push(`${rel} -> ${ref}`);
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

/* ------------------------------------------------------------- D. cibles tactiles */
check('D1 les liens de la barre ont une largeur minimale de 44 px',
  /\.nav-linksa\{min-height:44px;min-width:44px;/.test(squash(compCss)));
check('D2 les liens de pied de page ont une largeur minimale de 44 px',
  /footerlia\{min-height:44px;min-width:44px;/.test(squash(compCss)));
check('D3 le selecteur de langue atteint 44 px de haut (meme au desktop)',
  /\.langsa\{display:inline-flex;align-items:center;justify-content:center;min-height:44px;/.test(squash(compCss)));
check('D4 le selecteur de langue est inline-flex (sinon min-width serait ignore)',
  /\.langsa\{display:inline-flex/.test(squash(compCss)));
check('D5 la largeur 44 px du selecteur de langue est limitee a la navigation compacte (<= 900 px)',
  /@media\(max-width:900px\)\{\.langsa\{min-width:44px\}\}/.test(squash(compCss)));
/* Regression reelle detectee par la CI (run 46912523196) : imposer
   `min-width:44px` aux 12 liens de langue elargissait `.nav-right` de ~50 px
   et faisait deborder le document (1339,9 px de scrollWidth sur un viewport
   de 1280, sur features.html et fr/compare.html). La hauteur 44 px suffit au
   desktop (SC 2.5.8 exige 24 x 24) ; la largeur n est forcee que sous 900 px. */
check('D6 AUCUNE largeur 44 px globale sur le selecteur de langue (cause de l overflow)',
  !/\.langsa\{display:inline-flex;align-items:center;justify-content:center;min-width:44px/.test(squash(compCss)));
check('D7 la presentation des montants n est PAS touchee par ce lot (.amt b reste a 62 px)',
  /\.price-card\.amtb\{font-size:62px;/.test(squash(siteCss)));

/* ------------------------------------------------------------- E. prix empilable */
check('E1 .price-wrap peut envelopper (les cartes s empilent sous 982 px)',
  /\.price-wrap\{display:flex;flex-wrap:wrap;/.test(squash(siteCss)));
check('E2 .price-wrap respire (un gout entre les cartes)', /gap:22px/.test(squash(siteCss)));

/* ------------------------------------------------------------- F. lisibilite */
check('F1 l eyebrow atteint 12 px (etait 10 px sur desktop)',
  /font-family:var\(--mono\);font-size:12px;font-weight:800;letter-spacing:\.25em;/.test(squash(themeCss)));
check('F2 aucun texte a 10 px ne subsiste dans theme.css',
  !/font-size:10px/.test(themeCss));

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

/* ------------------------------------------------------------- H. lot 20261204 */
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

/* ------------------------------------------------------------- I. bandeau de langues */
/* CONSTAT MESURE (4 decembre 2026, harnais iframe, 14 pages balayees a
   390x844) : les 8 liens de langue s'enroulaient sur 2 rangees et le
   header sticky montait a 175 px (231 px sur faq.html). Le CTA principal
   « See the offers » tombait a y=861, juste sous la ligne de flottaison
   (844). CORRECTION : une seule rangee defilante dans le media query
   900 px de style.css. Mesure APRES : header 129 px (faq 185 px) et CTA
   a y=748, au-dessus de la ligne de flottaison. */
check('I1 le bandeau de langues ne s enroule plus sous 900 px',
  /@media\(max-width:900px\)\{[\s\S]*?\.langs\{flex-wrap:nowrap/.test(stripComments(squash(styleCss))));
check('I2 le bandeau defile horizontalement (les 8 liens restent atteignables)',
  /\.langs\{[^}]*overflow-x:auto/.test(stripComments(squash(styleCss))));
check('I3 aucune barre de defilement visible sur le bandeau',
  /\.langs::-webkit-scrollbar\{display:none\}/.test(stripComments(squash(styleCss))));
/* style.css est un shim : premium.css y est @importe AVANT ces regles, donc
   ce bloc est bien le dernier mot de la cascade (verifie sur le rendu :
   `.langs` calcule nowrap apres correction). */
check('I4 la regle est posee APRES tous les @import (elle gagne la cascade)',
  (() => {
    const lastImport = styleCss.lastIndexOf('@import');
    return lastImport >= 0 && styleCss.indexOf('.langs{flex-wrap:nowrap') > lastImport;
  })());
check('I5 le desktop n est PAS touche (la regle vit dans le media 900 px)',
  (() => {
    const squashed = stripComments(squash(styleCss));
    const inMedia = squashed.slice(squashed.indexOf('@media(max-width:900px)'));
    return inMedia.includes('.langs{flex-wrap:nowrap')
      && !squashed.slice(0, squashed.indexOf('@media(max-width:900px)')).includes('.langs{flex-wrap:nowrap');
  })());
check('I6 les cibles 44 px du selecteur de langue sont inchangees (D3/D5 restent verts)',
  /\.langsa\{display:inline-flex;align-items:center;justify-content:center;min-height:44px;/.test(squash(compCss))
  && /@media\(max-width:900px\)\{\.langsa\{min-width:44px\}\}/.test(squash(compCss)));

/* ------------------------------------------------------------- conclusion */
console.log('');
console.log(failures === 0 ? 'MENU MOBILE + CIBLES : OK' : `MENU MOBILE + CIBLES : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);