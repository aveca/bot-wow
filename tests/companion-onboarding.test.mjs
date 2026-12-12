#!/usr/bin/env node
/**
 * companion-onboarding.test.mjs - un premier utilisateur voit quoi faire en premier.
 *
 * CE QUI EST TESTE (contrat de source : pas de runner DOM dans ce depot)
 * ---------------------------------------------------------------
 * 1. l'etat vide du Companion est EXPLICITE : ordre des actions nomme, premiere
 *    action mise en avant, et mention qu'il faut au moins 2 spots pour un resultat ;
 * 2. l'etat vide disparait des qu'une route existe et revient quand tous les
 *    spots sont supprimes ;
 * 3. apres le premier spot, un message dit qu'il en faut un second (avant, rien
 *    ne s'affichait) ; apres le second, le message renvoie a la route calculee ;
 * 4. /api/access n'est pas affaibli : cle envoyee au serveur, palier uniquement
 *    depuis la reponse, cle refusee effacee, aucun palier stocke en local ;
 * 5. l'etat vide n'est pas une fonctionnalite payante et le message est annonce
 *    aux lecteurs d'ecran (role="status").
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');
const html = readFileSync(join(REPO, 'companion.html'), 'utf8');
const emptyBlock = (html.match(/<div id="spot-empty">[\s\S]*?<\/div>/) || [''])[0];

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

console.log('=== COMPANION : activation et onboarding ===');

// 1. Etat vide explicite, ordre des actions, premiere action mise en avant
check('un etat vide est present dans la section Spots',
  /<h2>Spots<\/h2>\s*<div id="spot-empty">/.test(html));
check('l ordre des actions est une liste ordonnee de 3 etapes',
  /<div id="spot-empty">[\s\S]*?<ol>[\s\S]*?name the spot[\s\S]*?X<\/strong> and <strong>Y<\/strong>[\s\S]*?Add spot[\s\S]*?<\/ol>/.test(html));
check('la premiere action est mise en avant',
  /<span class="first">First, name the spot<\/span>/.test(html));
check('le premier champ est la premiere etape de la liste',
  /<label>Name <input id="spot-name"/.test(html));
check('l etat vide dit qu il faut au moins 2 spots pour un resultat',
  /Add at least 2 spots[\s\S]{0,120}orders the route and shows the total distance/.test(html));

// 2. Visibilite de l'etat vide selon les spots
check('l etat vide est masque des qu une route existe',
  /\$\("spot-empty"\)\.hidden = route\.length > 0;/.test(html));
check('la route est recalculee a chaque rendu (donc l etat vide aussi)',
  /function render\(\)[\s\S]*?order\(state\.spots\)[\s\S]*?spot-empty/.test(html));
check('la suppression d un spot rappelle render()',
  /state\.spots\.splice\(s\.i, 1\);[\s\S]{0,260}render\(\);/.test(html));

// 3. Message apres ajout (avant : spot-msg vide, aucun guidage)
check('apres le premier spot, le message invite a en ajouter un second',
  /state\.spots\.length === 1[\s\S]{0,80}Add one more spot: the route and the distance appear with at least 2 spots/.test(html));
check('apres le second spot, le message renvoie a la route calculee',
  /Spot \$\{state\.spots\.length\} added\. The ordered route and the distance are updated below\./.test(html));
check('le message d ajout remplace l ancien texte vide',
  !/\$\("spot-msg"\)\.textContent = "";\s*\n\s*render\(\);\s*\n\}\);/.test(html));
check('apres suppression, un message exact est donne au lieu d un etat muet',
  /state\.spots\.length === 1\s*\n\s*\? "One spot left: add one more to see the route and the distance\."/.test(html));

// 4. /api/access non affaibli (contrat inchange)
check('la cle part au serveur en POST JSON vers /api/access',
  /fetch\("https:\/\/api\.bot-wow\.com\/api\/access", \{\s*\n\s*method: "POST",[\s\S]{0,120}body: JSON\.stringify\(\{ key/.test(html));
check('le palier vient uniquement de la reponse serveur',
  /state\.tier = body\.tier/.test(html));
check('aucun palier n est lu depuis le stockage local',
  !/state\.tier\s*=\s*(readStored|stored|localStorage)/.test(html));
check('une cle refusee est effacee du stockage',
  /if \(!res\.ok \|\| !body\.tier\)[\s\S]{0,200}clearStored\("botwow_access_key"\)/.test(html));
check('la cle n est stockee qu apres confirmation serveur',
  /Server confirmed[\s\S]{0,120}writeStored\("botwow_access_key", key\)/.test(html));
check('un serveur muet ne donne aucun acces',
  /catch \(e\)[\s\S]{0,140}No access was granted/.test(html));

// 5. Pas de paywall sur l onboarding, accessibilite
check('l etat vide n est pas reserve a un palier payant',
  emptyBlock.length > 0 && !/Reserved for|state\.tier|tier/i.test(emptyBlock));
check('le message de guidage est annonce (role="status")',
  /<p id="spot-msg" role="status"><\/p>/.test(html));
check('aucun nom de spot n est injecte en HTML dans l etat vide',
  emptyBlock.length > 0 && !/\$\{/.test(emptyBlock));

// 6. Disposition desktop (tache 25) : 2 colonnes a partir de 1024 px,
//    strictement sans effet sous 1024 px (mobile inchange, prouve au navigateur).
const style = (html.match(/<style>([\s\S]*?)<\/style>/) || ['', ''])[1];
const desktopStart = style.indexOf('@media (min-width:1024px)');
const desktopBlock = desktopStart === -1 ? '' : style.slice(desktopStart);
const belowDesktop = desktopStart === -1 ? style : style.slice(0, desktopStart);
check('la disposition desktop est une amelioration unique, bornee a >=1024px',
  desktopStart !== -1);
check('le contenu desktop utilise la largeur disponible (1100 px max)',
  /\.page \.w\{width:min\(1100px,94%\)\}/.test(desktopBlock));
check('les 2 colonnes sont un grid equilibre, minmax(0,..) contre tout debordement',
  /\.companion-cols\{display:grid;grid-template-columns:minmax\(0,1\.15fr\) minmax\(0,\.85fr\)/.test(desktopBlock));
check('aucune regle de colonne sous 1024px : le mobile garde son ordre et sa densite',
  !/\.companion-col/.test(belowDesktop));
check('les 2 colonnes existent dans le DOM, workflow avant outils',
  (html.match(/class="companion-col companion-col-(main|side)"/g) || []).length === 2 &&
  html.indexOf('companion-col-main') < html.indexOf('companion-col-side'));
check('colonne principale : spots, route, distance, semaine',
  /companion-col-main[\s\S]*?id="spot-form"[\s\S]*?id="route"[\s\S]*?id="distance"[\s\S]*?id="week-summary"/.test(html));
check('colonne laterale : marge, cle, journal (checklist entre marge et cle)',
  /companion-col-side[\s\S]*?id="margin-form"[\s\S]*?<h2>Checklist<\/h2>[\s\S]*?id="key-form"[\s\S]*?id="journal-form"/.test(html));
check('l ordre de lecture mobile est inchange',
  ['<h2>Spots</h2>', '<h2>This week</h2>', '<h2>Margin</h2>', '<h2>Checklist</h2>', '<h2>Catch journal</h2>']
    .map((s) => html.indexOf(s))
    .every((v, i, a) => v !== -1 && (i === 0 || a[i - 1] < v)));
check('la disposition desktop ne masque aucune section',
  !/display:none/.test(desktopBlock));
const originalIds = ['spot-form', 'spot-name', 'spot-x', 'spot-y', 'spot-msg', 'route', 'distance',
  'export-btn', 'list-name', 'save-list', 'lists', 'week-summary', 'margin-form', 'margin-out',
  'key-form', 'access-key', 'journal-form', 'journal'];
check('tous les elements fonctionnels d origine sont presents une seule fois',
  originalIds.every((id) => (html.match(new RegExp(`id="${id}"`, 'g')) || []).length === 1));
check('les paliers ne bougent pas (4 / 12 / 40)',
  html.includes('const FREE = 4, PLANNER = 12, STUDIO = 40;'));
check('la disposition n ajoute aucun acces au stockage',
  !/localStorage\.(getItem|setItem)\(/.test(desktopBlock));

console.log(failures === 0 ? '\nCOMPANION ONBOARDING : OK' : `\nCOMPANION ONBOARDING : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
