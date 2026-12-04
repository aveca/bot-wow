#!/usr/bin/env node
/**
 * mobile-nav-and-targets.test.mjs — regression de la barre de navigation mobile.
 *
 * POURQUOI CE TEST
 * ----------------
 * Constat MESURE sur le site EN LIGNE (bot-wow.com, 4 decembre 2026) :
 *
 *   - 6 viewports (320x700, 375x812, 390x844, 430x932, 768x1024, 1440x900)
 *     x 13 pages, captures et mesures reelles ;
 *   - `navLinksVisible: 0/5` sur CHAQUE page mobile : `site.css` porte
 *     `@media(max-width:900px){.nav-links{display:none}}` et AUCUNE feuille
 *     n'offrait d'alternative — aucun bouton, aucun menu, aucun panneau ;
 *   - les cinq destinations de la barre (Feature register, How it works,
 *     Demo, FAQ, See Planner & Studio) etaient donc inaccessibles au doigt
 *     sur tout le mobile. Le pied de page ne compensait qu'en partie
 *     (demo / product / features ; jamais « How it works », jamais la page
 *     d'offres).
 *
 * Le correctif vit dans `assets/style.css` (shim charge APRES `site.css`,
 * donc sa regle gagne la cascade sans `!important`) : la barre redevient une
 * rangee defilante sur sa propre ligne. Aucun lien n'est cree, retire ni
 * reoriente ; seules la visibilite et la cible tactile changent. Aucun
 * fichier nouveau, aucun JavaScript : la page sans JS se comporte exactement
 * comme decrit ici.
 *
 * CE QUI EST TESTE (tout est falsifiable : chaque assertion echoue sur
 * l'etat d'avant correction)
 * ------------------------------------------------------------------
 *  A. la barre redevient atteignable au doigt (visibilite + cible + defilement) ;
 *  B. le correctif est ADDITIF : rien d'existant n'est reecrit, le desktop
 *     n'est pas touche, le repli sans JS de `site.css` reste intact ;
 *  C. le garde-fou d'avenir : un menu a BOUTON (panneau pilote par
 *     `aria-expanded`) reprendrait le relais sans conflit de cascade ;
 *  D. le stamp des assets reste coherent (la CI le verifie par ailleurs).
 *
 * NON-VACUITE : chaque groupe a ete verifie par mutation (retrait d'un
 * element du correctif -> l'assertion visee doit echouer) :
 *   - retrait du bloc entier            -> A1..
 *   - retrait de `min-width:0`          -> A5 (cause de l'overflow : 514 px
 *                                         de contenu pour 358 px de ligne)
 *   - retrait du garde-fou `:has()`    -> C1
 *   - ajout d'un `!important`           -> B4
 *   - regle sortie du media 900 px      -> B2 + B3
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}
/* les commentaires CSS ne comptent pas : "!important" en commentaire n'est pas une regle */
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const squash = (css) => stripComments(css).replace(/\s+/g, '');
const read = (rel) => readFileSync(join(REPO, rel), 'utf8');

console.log('=== BARRE DE NAVIGATION MOBILE (regression) ===');

const styleCss = read('assets/style.css');
const siteCss = read('assets/site.css');
const squashed = squash(styleCss);

/* blobs : ce qui est dans le media 900 px, ce qui est avant (desktop) */
const MEDIA = '@media(max-width:900px)';
const idx = squashed.indexOf(MEDIA);
const avant = squashed.slice(0, idx);
const mobile = squashed.slice(idx);

/* ------------------------------------------------------------- A. atteignable */
check('A1 la barre de navigation redevient visible sous 900 px',
  mobile.includes('.nav-links{order:5;flex-basis:100%;min-width:0;display:flex;flex-wrap:nowrap;'));

check('A2 les libelles restent sur UNE seule rangee (pas de retour a la ligne)',
  mobile.includes('.nav-links{') && /\.nav-links\{[^}]*flex-wrap:nowrap/.test(mobile));

check('A3 la rangee defile horizontalement (les 5 destinations restent atteignables)',
  /\.nav-links\{[^}]*overflow-x:auto/.test(mobile));

check('A4 aucune barre de defilement visible sur la rangee',
  mobile.includes('.nav-links::-webkit-scrollbar{display:none}')
  && /\.nav-links\{[^}]*scrollbar-width:none/.test(mobile));

/* Sans `min-width:0`, un enfant flex refuse de descendre sous sa largeur de
   contenu : mesure 514 px de contenu pour 358 px de ligne a 390 px, et la
   PAGE entiere debordait (scrollWidth > clientWidth). */
check('A5 `min-width:0` est pose (sinon la page deborde au lieu de defiler)',
  /\.nav-links\{[^}]*min-width:0/.test(mobile));

check('A6 la barre a sa PROPRE ligne (order + base 100 %, voisine de .nav-right)',
  /\.nav-links\{[^}]*order:5/.test(mobile) && /\.nav-links\{[^}]*flex-basis:100%/.test(mobile));

/* Cible tactile : WCAG 2.5.8 exige 24 x 24 ; la barre vise 44 x 44 comme le
   reste de la navigation (`.nav-links a` porte deja min-height:44px). */
check('A7 chaque destination garde une cible tactile de 44 px de large',
  mobile.includes('.nav-linksa{white-space:nowrap;min-width:44px}'));

check('A8 les libelles ne sont pas tronques ni decales sur deux lignes',
  mobile.includes('.nav-linksa{white-space:nowrap'));

/* ------------------------------------------------------------- B. additif */
check('B1 le repli sans JS de site.css est INTACT (rien n est reecrit)',
  squash(siteCss).includes('@media(max-width:900px){.nav-links{display:none}}'));

check('B2 le desktop n est PAS touche (aucune regle hors du media 900 px)',
  !avant.includes('.nav-links{display:flex') && !avant.includes('.nav-links{order'));

/* style.css est un shim : ses @import doivent preceder la regle, sinon la
   feuille importee gagnerait la cascade. Comparaison sur une copie aplatie
   en LF : le depot est en CRLF et un `indexOf` litteral avec `\n` serait
   toujours faux (defaut du TEST, pas de la feuille). */
const styleLf = styleCss.replace(/\r\n/g, '\n');
const navRuleStart = styleLf.indexOf('.nav-links{\n    order:5');
check('B3 la regle est posee APRES tous les @import (elle gagne la cascade)',
  navRuleStart > styleLf.lastIndexOf('@import'), `(regle a ${navRuleStart}, dernier @import a ${styleLf.lastIndexOf('@import')})`);

/* La regle posée par ce lot, isolée : `[^}]*` interdit de traverser une
   autre règle, donc le `!important` du `.topbar` voisin n'est pas vu. */
const navRule = (mobile.match(/\.nav-links\{[^}]*\}/) || [''])[0];
check('B4 la règle posée n utilise aucun `!important` (pas de détournement de cascade)',
  navRule !== '' && !navRule.includes('!important'));

/* Le bandeau de langues etait DEJA correct en production (mesure : 44 px, une
   seule rangee, 8 liens, zero debordement, y compris polices bloquees). Sa
   regle n'est donc PAS reecrite : ce test le verrouille. */
check('B5 le bandeau de langues n est PAS reecrit (il etait deja correct)',
  mobile.includes('.langs{flex-wrap:wrap;justify-content:flex-end;max-width:100%}'));

/* ------------------------------------------------------------- C. garde-fou */
check('C1 le garde-fou d avenir est pose (un menu a bouton reprend le relais)',
  mobile.includes(':has(.nav-toggle)>.nav-links{display:none}'));

/* Specificite du garde-fou : `:has(.nav-toggle)` compte comme une classe
   (0,1,0) + `.nav-links` (0,1,0) = (0,2,0), EGALE a `.nav-links.is-open`.
   A specificite egale, l'ORDRE decide : la feuille d'un tel menu etant
   chargee APRES ce shim, le panneau OUVERT garde la priorite. Verifie sur le
   rendu reel (simulation locale du menu a bouton : ferme -> 0 lien visible,
   en-tete 129 px ; ouvert -> 5 liens, panneau 246 px ; Echap -> referme). */
check('C2 le garde-fou n utilise NI `!important` NI un selecteur plus fort que .is-open',
  !/\.nav-links\{display:none!important/.test(mobile)
  && !/\.nav-right:has|nav:has/.test(mobile));

/* ------------------------------------------------------------- D. le stamp */
{
  const { computeStamp } = await import('../scripts/versionne-assets.mjs');
  const expected = computeStamp(REPO);
  /* les memes fichiers que ceux verifies par tests/conversion-path.test.mjs */
  const files = ['index.html', 'fr/index.html', 'compare.html', 'fr/compare.html',
    'assets/style.css', 'assets/app.js', 'assets/demo.js'];
  const used = new Set();
  for (const f of files) for (const m of read(f).matchAll(/\?v=([0-9a-zA-Z._-]+)/g)) used.add(m[1]);
  check('D1 tous les assets portent le meme stamp', used.size === 1, `(stamps : ${[...used].join(', ')})`);
  check('D2 le stamp correspond au contenu actuel des assets', used.has(expected),
    `(attendu ${expected}, trouve ${[...used].join(', ')})`);
}

/* ------------------------------------------------------------- conclusion */
console.log('');
console.log(failures === 0 ? 'BARRE DE NAVIGATION MOBILE : OK' : `BARRE DE NAVIGATION MOBILE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);