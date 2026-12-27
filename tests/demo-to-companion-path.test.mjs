#!/usr/bin/env node
/**
 * demo-to-companion-path.test.mjs - la ronde de la demo continue dans le Companion.
 *
 * CE QUI EST TESTE (execution reelle des deux cotes)
 * -------------------------------------------------
 * 1. le lien construit par assets/demo.js est decode par le VRAI decodeur de
 *    companion.html (#r=nom:x:y;...), pas par une copie du format ;
 * 2. aller-retour : noms generes "Spot N" (EN) / "Banc N" (FR) et coordonnees
 *    exactement preservees ;
 * 3. plafond : 45 spots -> 40 transmis, jamais plus que le maximum partage ;
 * 4. seules des coordonnees finies sont transmises (un spot sans x/y est ignore) ;
 * 5. rien d'autre que noms et coordonnees : aucune cle, aucun stockage local ;
 * 6. les pages demo.html et fr/demo.html portent le lien statique de base
 *    (aucun #r= code en dur) et l'attribut data-companion-share.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

console.log('=== PARCOURS DEMO -> COMPAGNON (ronde transmise) ===');

/* --- A. Les deux blocs de code, extraits et executes --------------------- */
const demoJs = read('assets/demo.js');
const demoBlock = (demoJs.match(/\/\* --- COMPANION LINK HELPERS[\s\S]*?\/\* --- END COMPANION LINK HELPERS --- \*\//) || [''])[0];
check('le bloc de construction du lien est delimite dans assets/demo.js', demoBlock.length > 0);

const companionHtml = read('companion.html');
const shareBlock = (companionHtml.match(/\/\* --- SHARE ROUTE HELPERS[\s\S]*?\/\* --- END SHARE ROUTE HELPERS --- \*\//) || [''])[0];
check('le decodeur de partage est delimite dans companion.html', shareBlock.length > 0);

const demoCtx = {};
vm.createContext(demoCtx);
if (demoBlock) vm.runInContext(demoBlock + '\nglobalThis.__h = companionRouteHash;', demoCtx);
const companionRouteHash = demoCtx.__h;

const shareCtx = {};
vm.createContext(shareCtx);
if (shareBlock) vm.runInContext(shareBlock + '\nglobalThis.__d = decodeSharedRoute;', shareCtx);
const decodeSharedRoute = shareCtx.__d;

/* --- B. Aller-retour par le vrai decodeur -------------------------------- */
if (companionRouteHash && decodeSharedRoute) {
  const spots = [
    { id: 'a', x: 12.5, y: -3 },
    { id: 'b', x: 0, y: 1e6 },
    { id: 'c', x: -8.25, y: 42 },
  ];
  const hash = companionRouteHash(spots, false);
  check('le lien commence par #r=', hash.startsWith('#r='), hash);
  const decoded = decodeSharedRoute(hash);
  check('le Companion decode les 3 spots', Array.isArray(decoded) && decoded.length === 3, JSON.stringify(decoded));
  check('les noms sont generes en anglais', JSON.stringify((decoded || []).map((s) => s.name)) === '["Spot 1","Spot 2","Spot 3"]');
  check('les coordonnees sont exactement preservees',
    JSON.stringify((decoded || []).map((s) => [s.x, s.y])) === JSON.stringify(spots.map((s) => [s.x, s.y])));

  const fr = decodeSharedRoute(companionRouteHash(spots, true));
  check('en francais les noms sont generes en francais', JSON.stringify((fr || []).map((s) => s.name)) === '["Banc 1","Banc 2","Banc 3"]');

  const many = Array.from({ length: 45 }, (_, i) => ({ x: i, y: i + 1 }));
  const capped = decodeSharedRoute(companionRouteHash(many, false));
  check('45 spots -> 40 transmis (plafond du Companion)', Array.isArray(capped) && capped.length === 40, String(capped && capped.length));

  const withBad = companionRouteHash([{ x: 1, y: 2 }, { x: 'nope', y: 3 }, null, { x: 4, y: 5 }], false);
  const badDecoded = decodeSharedRoute(withBad);
  check('un spot sans coordonnee finie est ignore', Array.isArray(badDecoded) && badDecoded.length === 2, JSON.stringify(badDecoded));
  check('les noms restent numerotes dans l ordre transmis',
    JSON.stringify((badDecoded || []).map((s) => s.name)) === '["Spot 1","Spot 2"]');

  check('un hash corrompu est rejete par le decodeur',
    decodeSharedRoute(hash + ';corrompu') === null);

  const raw = decodeURIComponent(hash);
  check('rien d autre que noms et coordonnees (aucune cle)',
    !/BOTW-|key|token|localStorage|email/i.test(raw), raw.slice(0, 120));
} else {
  check('les deux fonctions ont pu etre executees', false);
}

/* --- C. Les pages demo portent le lien ----------------------------------- */
for (const page of ['demo.html', 'fr/demo.html']) {
  const html = read(page);
  const anchors = [...html.matchAll(/<a\b[^>]*data-companion-share[^>]*>/g)].map((m) => m[0]);
  check(`${page} : au moins un lien marque data-companion-share`, anchors.length >= 1, String(anchors.length));
  check(`${page} : aucun #r= code en dur dans le HTML`,
    anchors.every((a) => !a.includes('#r=')), anchors.join(' ').slice(0, 160));
  check(`${page} : le lien statique reste la page Companion`,
    anchors.every((a) => /href="(\.\.?\/)companion"/.test(a)), anchors.join(' ').slice(0, 160));
}

console.log(failures === 0 ? '\nPARCOURS DEMO -> COMPAGNON : OK' : `\nPARCOURS DEMO -> COMPAGNON : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
