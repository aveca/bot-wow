// Garde demo sticky 2026-12-23 : la carte demo reste visible (sticky)
// pendant la lecture de la colonne droite en desktop >900px ; aucun
// sticky <=900px (grille 1 colonne). Defaut prouve live 22:28 -04 :
// moitie gauche vide une fois la carte terminee.
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0;
const check = (name, cond) => { cond ? ok++ : (ko++, console.log('not ok -', name)); };
const css = readFileSync(new URL('../assets/demo.css', import.meta.url), 'utf8');
check('sticky carte desktop >900px',
  /@media\(min-width:901px\)\{\.panel--map\{position:sticky;top:24px\}\}/.test(css));
check('un seul sticky carte', css.split('.panel--map{position:sticky').length === 2);
check('aucun sticky <=900px',
  !/@media\(max-width:(900|640)px\)\{[^}]*position:sticky/.test(css));
check('grille demo inchangee',
  css.includes('.grid-demo{display:grid;grid-template-columns:minmax(0,1.14fr) minmax(0,.86fr);align-items:start'));
console.log(`demo-map-sticky: ${ok} ok, ${ko} ko`);
process.exit(ko ? 1 : 0);
