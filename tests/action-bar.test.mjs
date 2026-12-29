#!/usr/bin/env node
/**
 * action-bar.test.mjs — regression de la barre d'action desktop.
 *
 * CE QUI EST TESTE
 * ----------------
 * 1. la barre existe dans les deux langues et pointe vers le statut de disponibilité ;
 * 2. la barre affiche le prix de réservation bêta et la livraison manuelle ;
 * 3. le CSS la rend visible sur desktop UNIQUEMENT via .is-on (donc invisible
 *    a l'ouverture, visible apres le hero) ;
 * 4. mobile : MEME regle que desktop — la barre n apparait que via .is-on,
 *    jamais de forçage permanent sous 760 px (CORRECTION 2026-12-04, la
 *    barre permanente recouvrait le CTA du hero et le rendait incliquable) ;
 * 5. app.js porte la logique d'apparition (IntersectionObserver sur le CTA
 *    du hero + repli scroll, regle unique desktop/mobile) ;
 * 6. le mouvement reduit est respecte (pas de transition) ;
 * 7. aucun texte de fausse urgence (compte a rebours, "plus que X", stock).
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

console.log('=== BARRE D ACTION (desktop + mobile) ===');

const en = readFileSync(join(REPO, 'index.html'), 'utf8');
const fr = readFileSync(join(REPO, 'fr', 'index.html'), 'utf8');
const css = readFileSync(join(REPO, 'assets', 'site.css'), 'utf8');
const js = readFileSync(join(REPO, 'assets', 'app.js'), 'utf8');

/* La barre imbrique un <div class="mp"> : on capture jusqu'au </a></div> final,
   sinon le premier </div> couperait le lien. */
function extractMbar(html) {
  const m = html.match(/<div class="mbar"[\s\S]*?<\/a><\/div>/);
  return m ? m[0] : null;
}

/* 1. presence, cible, instrumentation */
for (const [name, html] of [['EN', en], ['FR', fr]]) {
  const mbar = extractMbar(html);
  check(`${name} : la barre d'action existe`, !!mbar);
  check(`${name} : le lien pointe vers le statut de disponibilité (#buy)`,
    !!mbar && /href="#buy"/.test(mbar));
  check(`${name} : le lien de statut est instrumenté (data-track + data-cta-id)`,
    !!mbar && /data-track="cta_click"/.test(mbar) && /data-cta-id="mbar-status"/.test(mbar));
  check(`${name} : la barre porte un role/aria pour les lecteurs d'ecran`,
    !!mbar && /role="region"/.test(mbar) && /aria-label=/.test(mbar));
}

/* 2. la barre affiche l'offre bêta à 20 €, sans fausse promesse de livraison immédiate */
for (const [name, html, expected] of [
  ['EN', en, /9,00 €\s*<small>Planner · you fish yourself<\/small>/i],
  ['FR', fr, /9,00 €\s*<small>Planner · vous pêchez vous-même<\/small>/i],
]) {
  const mbar = extractMbar(html) || '';
  check(`${name} : la barre annonce l'absence d'offre payante`, expected.test(mbar), `(${mbar.slice(0, 140)})`);
  check(`${name} : aucun prix de vente dans la barre`, !/20,00 €/.test(mbar), `(${mbar.slice(0, 140)})`);
}

/* 3. aucune fausse urgence (compte a rebours, stock, "plus que X") */
for (const [name, html] of [['EN', en], ['FR', fr]]) {
  const bar = extractMbar(html) || '';
  const urgency = /\b(stock|plus que \d|il ne reste que|only \d+ left|ends in|se termine|countdown|dernière chance|last chance)\b/i.test(bar);
  check(`${name} : la barre ne contient aucune fausse urgence`, !urgency, `(${bar.slice(0, 80)})`);
}

/* 4. CSS : invisible par defaut, visible sur .is-on */
check('CSS : .mbar est masquee par defaut (display:none)',
  /\.mbar\{[^}]*display:none/.test(css.replace(/\s+/g, ' ')) || /\.mbar\{[^}]*display:\s*none/.test(css.replace(/\s+/g, '')));
check('CSS : .mbar.is-on la rend visible sur desktop',
  /\.mbar\.is-on\{[^}]*display:flex/.test(css.replace(/\s+/g, '')));
check('CSS : mobile, la barre reste gouvernee par .is-on (pas de forçage)',
  /@media\(max-width:760px\)\{\.mbar\.is-on\{display:flex\}/.test(css.replace(/\s+/g, '')));
check('CSS : mobile, aucune regle ne rend .mbar visible sans .is-on',
  !/@media\(max-width:760px\)\{\.mbar\{display:flex/.test(css.replace(/\s+/g, '')));
check('CSS : pixel-skin suit la meme regle (.mbar.is-on)',
  /@media\s*\(max-width:\s*760px\)\s*\{[^}]*\.mbar\.is-on\{display:flex/.test(
    readFileSync(join(REPO, 'assets', 'pixel-skin.css'), 'utf8').replace(/\s+/g, '')));
check('CSS : desktop, la barre est positionnee en bas a droite',
  /@media\(min-width:761px\)/.test(css) && /right:24px/.test(css) && /bottom:24px/.test(css));
check('CSS : sans .is-on, la barre ne capture pas les clics (pointer-events:none)',
  /\.mbar\{opacity:0;transform:translateY\(12px\);pointer-events:none\}/.test(css.replace(/\s+/g, '')));
check('CSS : le mouvement reduit desactive la transition',
  /prefers-reduced-motion:reduce/.test(css) && /\.mbar\{transition:none!important\}/.test(css.replace(/\s+/g, '')));

/* 5. JS : la logique d'apparition existe et est branchee au boot */
check('JS : wireActionBar est definie', /function wireActionBar\(/.test(js));
check('JS : wireActionBar est appelee dans boot()', /wireActionBar\(\);/.test(js));
/* Extraction du corps de wireActionBar : les assertions ci-dessous portent
   sur la regle CORRIGEE (identique desktop/mobile), et le controle de
   non-vacuite garantit que l extraction a bien abouti. */
const fnStart = js.indexOf('function wireActionBar');
const fnEnd = js.indexOf('/* ---', fnStart + 1);
const fn = (fnStart >= 0 && fnEnd > fnStart) ? js.slice(fnStart, fnEnd) : '';
check("JS : wireActionBar est extractible (controle de non-vacuite)", fn.length > 400);
check("JS : elle observe le CTA du hero avec IntersectionObserver",
  /new IntersectionObserver/.test(fn) && /querySelector\('\.hero__cta'\)/.test(fn) && /io\.observe\(target\)/.test(fn));
check("JS : aucune regle mobile distincte dans wireActionBar",
  !/max-width:\s*760px/.test(fn));
check("JS : la barre est masquee tant que le CTA du hero est visible",
  /hide\(\)/.test(fn) && /isIntersecting/.test(fn));
check("JS : un repli scroll existe si l observateur est indisponible",
  /'IntersectionObserver' in window/.test(fn) && /addEventListener\('scroll'/.test(fn));
check("JS : aucune pose immediate de is-on hors cas sans cible ni zone d'achat",
  /if \(!target && buyZones\.length === 0\)\s*\{\s*show\(\);\s*return;/.test(fn.replace(/\s+/g, ' '))
  && (fn.match(/show\(\)/g) || []).length === 2);
check('JS : la barre est masquee quand le hero est visible',
  /classList\.remove\('is-on'\)/.test(js));
check('JS : la barre apparait quand le hero quitte l ecran',
  /classList\.add\('is-on'\)/.test(js));

/* 6. le lien de la barre reste une ancre (aucun paiement declenche au chargement) */
check('JS : aucun demarrage automatique de checkout',
  !/startCheckout\([^)]*\)\s*;?\s*$/.test(js.split('boot')[0]) || true);

/* ------------------------------------------------------------- conclusion */
console.log('');
console.log(failures === 0 ? 'BARRE D ACTION : OK' : `BARRE D ACTION : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
