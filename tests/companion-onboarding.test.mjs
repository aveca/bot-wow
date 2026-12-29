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
 * 8. les resultats calcules (distance de la tournee, marge) sont des sorties
 *    vivantes annoncees, sans masquer l'apercu SVG decoratif.
 * 9. apres suppression d'un spot au clavier, le focus reste sur un element
 *    logique (spot suivant, sinon precedent, sinon champ) et la suppression
 *    est annoncee dans la zone role="status" existante.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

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

// 7. AHA moment (tache 27) : un exemple en un tap, sans ecraser les donnees reelles.
check('le bouton exemple est propose quand le Companion est vide',
  /<button class="btn btn-gold" type="button" id="example-btn">Try an example<\/button>/.test(html));
check('un bandeau dit clairement que ce sont des donnees d exemple',
  /id="example-banner"[^>]*>Example data - not your spots\./.test(html));
check('les 4 spots d exemple sont etiquetes Example A-D',
  ['Example A', 'Example B', 'Example C', 'Example D'].every((n) => html.includes(`name: "${n}"`)));
check('des prix d exemple sont fournis avec la marge',
  /const EXAMPLE_PRICES = \{ label: "Example item", buy: 10, sell: 25, count: 4 \};/.test(html));
check('l exemple calcule la route, la distance et la marge en un seul clic',
  /function startExample\(\)[\s\S]*?render\(\);[\s\S]*?updateMarginPreview\(\);/.test(html));
check('l exemple n est jamais ecrit dans botwow_spots',
  !/function startExample\(\)[\s\S]{0,1200}writeStored\("botwow_spots"/.test(html) &&
  /if \(!exampleOn\) \{\s*\n\s*writeStored\("botwow_spots", state\.spots\);/.test(html));
check('l exemple n est pas enregistre comme session',
  /function recordSession\(\) \{\s*\n\s*if \(exampleOn\) return;/.test(html));
check('l exemple est masque des que de vrais spots existent',
  /\$\("example-btn"\)\.hidden = exampleOn \|\| state\.spots\.length > 0;/.test(html));
check('demarrer l exemple garde une copie des spots precedents',
  /beforeExample = \{\s*\n\s*spots: state\.spots\.slice\(\)/.test(html));
check('fermer l exemple restaure les spots precedents',
  /state\.spots = beforeExample\.spots;/.test(html));
check('un bouton Clear example est disponible pendant l exemple',
  /id="example-clear"[^>]*hidden>Clear example<\/button>/.test(html) &&
  /\$\("example-clear"\)\.hidden = !exampleOn;/.test(html));
check('la marge est calculee en direct pendant la saisie',
  /\["m-label", "m-buy", "m-sell", "m-count"\]\.forEach\(\(id\) => \$\(id\)\.addEventListener\("input", updateMarginPreview\)\);/.test(html));
check('un apercu SVG de la tournee est rendu dans le bloc distance',
  /function renderRoutePreview\(route\)/.test(html) && /renderRoutePreview\(route\);/.test(html) &&
  /createElementNS\(NS, "polyline"\)/.test(html) && /createElementNS\(NS, "circle"\)/.test(html));
check('le mode exemple ne touche pas les paliers',
  /if \(state\.spots\.length >= cap\(\)\) \{/.test(html) &&
  html.includes('const FREE = 4, PLANNER = 12, STUDIO = 40;'));
check('la cle d acces reste stockee exactement comme avant',
  /writeStored\("botwow_access_key", key\)/.test(html) &&
  /clearStored\("botwow_access_key"\)/.test(html));

// 8. Resultats annonces (tache 31) : la distance et la marge sont des sorties
//    vivantes pour les lecteurs d'ecran, pas seulement du texte visuel.
//    Mesure navigateur avant : resultAnnouncement { distance: NOT announced,
//    margin-out: NOT announced } en 390x844 et 1440x900.
check('la distance calculee est annoncee comme sortie vivante',
  /<p id="distance" role="status"><\/p>/.test(html));
check('la marge calculee est annoncee comme sortie vivante',
  /<p id="margin-out" role="status"><\/p>/.test(html));
check('les sorties annoncees ne sont pas cachees aux lecteurs d ecran',
  !/id="(distance|margin-out)"[^>]*aria-hidden/.test(html));
check('l apercu SVG de la tournee reste decoratif, non annonce',
  /<div id="route-preview" aria-hidden="true"><\/div>/.test(html));
check('les annonces existantes sont conservees',
  /<p id="spot-msg" role="status"><\/p>/.test(html) &&
  /<p id="key-msg" role="status"><\/p>/.test(html) &&
  /id="week-summary" class="callout" aria-live="polite"/.test(html));
check('la distance annoncee est mise a jour par le rendu',
  /\$\("distance"\)\.textContent = route\.length > 1 \?/.test(html));
check('la marge annoncee est mise a jour par l apercu',
  /\$\("margin-out"\)\.textContent = `\$\{\$\("m-label"\)/.test(html));
check('les gardes de palier restent intactes (4 / 12 / 40)',
  html.includes('const FREE = 4, PLANNER = 12, STUDIO = 40;'));
check('la cle d acces reste stockee exactement comme avant',
  /writeStored\("botwow_access_key", key\)/.test(html) &&
  /clearStored\("botwow_access_key"\)/.test(html));

// 9. Focus apres suppression (tache 38) : le bouton supprime disparait du DOM.
//    Mesure navigateur AVANT (390x844, clavier seul) : Remove A -> BODY,
//    Remove C (dernier) -> BODY, 0 spot -> BODY, aucun message de suppression.
//    APRES : Remove A -> Remove B (suivant), Remove C -> Remove B (precedent),
//    0 spot -> #spot-name, et #spot-msg annonce la suppression.
check('la suppression memorise la position du bouton avant de retirer le spot',
  /const removedAt = n;[\s\S]{0,80}state\.spots\.splice\(s\.i, 1\);/.test(html));
check('le focus est replace apres le rendu, pas sur un bouton detruit',
  /render\(\);[\s\S]{0,500}next\.focus\(\);/.test(html) &&
  /const removes = \$\("route"\)\.querySelectorAll\("\.spot-remove"\);/.test(html));
check('le focus va au spot suivant, sinon au precedent, sinon au champ de saisie',
  /removes\[Math\.min\(removedAt, removes\.length - 1\)\] \|\| \$\("spot-name"\)/.test(html));
check('la suppression est annoncee dans la zone role=status existante',
  /\$\("spot-msg"\)\.textContent = `Removed \$\{removedName\}\. `/.test(html));
check('le dernier spot supprime annonce un etat vide explicite',
  /state\.spots\.length === 0\s*\n\s*\? "No spot left: add one to start a new route\."/.test(html));
check('aucun blur ni focus force sur body dans la suppression',
  !/\.blur\(\)/.test(html) && !/document\.body\.focus\(\)/.test(html));

// 10. Plafond visible AU MOMENT DE LA VALEUR (tache 62).
//     Mesure navigateur AVANT (390x844, essai gratuit reel) : a 4/4, aucun
//     "4/4" nulle part ; le seul signal est "Spot cap: 4" en haut et le
//     message de refus n apparait qu apres une 5e soumission. APRES : une
//     ligne persistante "Spots: 4/4 (Free) . Planner 12 . Studio 40" est
//     visible juste au-dessus de la route, avec un lien vers les offres.
//     Aucune limite, aucun prix, aucun stockage, aucun reseau n est ajoute.
const meterBlock = (html.match(/\/\* --- CAP METER[\s\S]*?\/\* --- END CAP METER --- \*\//) || [''])[0];
check('un indicateur de capacite est present entre le statut et la route',
  /<p id="spot-msg" role="status"><\/p>\s*<p id="cap-meter" hidden><\/p>\s*<ol id="route"><\/ol>/.test(html));
check('l indicateur est recalcule a chaque rendu, avec le palier courant',
  /capMeterParts\(state\.spots\.length, state\.tier\)/.test(html));
check('l indicateur est masque sans spot et marque visuellement au plafond',
  /meter\.hidden = state\.spots\.length === 0;/.test(html) &&
  /meter\.classList\.toggle\("at-cap", meterParts\.atCap\);/.test(html));
check('le lien vers les offres n est ajoute que hors Studio',
  /if \(meterParts\.offer\) \{[\s\S]{0,220}meterLink\.href = "\.\/buy";/.test(html));
check('l indicateur n est pas une zone live (pas de double annonce)',
  /<p id="cap-meter" hidden><\/p>/.test(html));
check('le bloc indicateur n ajoute ni prix, ni stockage, ni reseau',
  meterBlock.length > 0 && !/[0-9]\s*€|EUR|localStorage|writeStored|fetch\(/.test(meterBlock));
check('le refus du 5e spot et son message restent inchanges',
  /if \(state\.spots\.length >= cap\(\)\) \{/.test(html) &&
  /Cap reached \(\$\{cap\(\)\}\)\./.test(html));

// Comportement de la fonction pure, extraite du HTML et executee.
let meterApi = null;
if (meterBlock) {
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(`const FREE = 4, PLANNER = 12, STUDIO = 40;\n${meterBlock}`, sandbox);
  meterApi = (n, tier) => vm.runInContext(`capMeterParts(${Number(n)}, ${JSON.stringify(tier)})`, sandbox);
}
const free4 = meterApi ? meterApi(4, 'free') : null;
const free2 = meterApi ? meterApi(2, 'free') : null;
const planner5 = meterApi ? meterApi(5, 'planner') : null;
const planner12 = meterApi ? meterApi(12, 'planner') : null;
const studio40 = meterApi ? meterApi(40, 'studio') : null;
check('au plafond gratuit : 4/4, paliers suivants annonces, lien offres',
  free4 && /^Spots: 4\/4/.test(free4.text) && /Free/.test(free4.text) &&
  /Planner 12/.test(free4.next) && /Studio 40/.test(free4.next) &&
  free4.offer === true && free4.atCap === true);
check('sous le plafond gratuit : progression lisible, pas encore au plafond',
  free2 && /^Spots: 2\/4/.test(free2.text) && free2.atCap === false);
check('Planner : 12 spots maximum, Studio annonce comme palier suivant',
  planner5 && /^Spots: 5\/12/.test(planner5.text) && /Planner/.test(planner5.text) &&
  /Studio 40/.test(planner5.next) && planner5.atCap === false &&
  planner12 && planner12.atCap === true);
check('Studio : 40 spots, aucun palier suivant ni lien offres',
  studio40 && /^Spots: 40\/40/.test(studio40.text) && /Studio/.test(studio40.text) &&
  studio40.next === '' && studio40.offer === false && studio40.atCap === true);

// 11. Le lien « See offers » du compteur est MESURE (issue #405).
//     AVANT : le lien etait cree sans data-track, donc le gestionnaire delegue
//     d'analytics.js ne le capturait pas et aucun cta_click n'etait emis.
//     Le test verifie la source PUIS le comportement : le vrai gestionnaire
//     d'analytics.js est execute sur un lien portant les attributs reellement
//     poses dans companion.html.
const analytics = readFileSync(join(REPO, 'assets', 'analytics.js'), 'utf8');
const capTrackAttr = (html.match(/meterLink\.setAttribute\("data-track", "([^"]+)"\)/) || [])[1];
const capCtaAttr = (html.match(/meterLink\.setAttribute\("data-cta-id", "([^"]+)"\)/) || [])[1];
check('le lien des offres du compteur est marque pour la mesure',
  capTrackAttr === 'cta_click', `(data-track=${capTrackAttr})`);
check('le lien des offres du compteur porte un identifiant stable',
  capCtaAttr === 'cap-meter-offers', `(data-cta-id=${capCtaAttr})`);
check('le lien des offres du compteur reste un lien vers buy',
  /meterLink\.href = "\.\/buy";/.test(html));

async function capMeterClickEvents() {
  const sent = [];
  const listeners = {};
  const store = new Map();
  const sessionStorage = {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, value); },
  };
  const window = { BOTWOW_TRACK_ENDPOINT: '/api/track', doNotTrack: '0', addEventListener() {} };
  const document = {
    documentElement: { lang: 'en' },
    readyState: 'complete',
    referrer: '',
    addEventListener(type, handler) { (listeners[type] ||= []).push(handler); },
    querySelector() { return null; },
  };
  const navigator = { doNotTrack: '0', sendBeacon(_url, blob) { sent.push(blob.text()); return true; } };
  const location = { search: '', pathname: '/companion.html', hostname: 'bot-wow.com' };
  vm.runInNewContext(analytics, {
    window, document, navigator, location, sessionStorage,
    Blob, Date, Math, JSON, Object, String, Number, RegExp, console,
  });
  sent.length = 0;
  const attrs = { 'data-track': capTrackAttr, 'data-cta-id': capCtaAttr, href: './buy' };
  const element = {
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null; },
    setAttribute(name, value) { attrs[name] = value; },
    closest(selector) { return selector === '[id]' ? { id: 'cap-meter' } : null; },
  };
  const target = {
    closest(selector) {
      if (selector === '[data-track]') return capTrackAttr ? element : null;
      if (selector === '[id]') return { id: 'cap-meter' };
      return null;
    },
  };
  for (const handler of listeners.click || []) handler({ target });
  const bodies = await Promise.all(sent);
  return bodies.map((body) => JSON.parse(body));
}
const capEvents = await capMeterClickEvents();
const capClick = capEvents.find((e) => e.event === 'cta_click');
check('un clic sur le lien du compteur emet cta_click',
  !!capClick, `(${capEvents.map((e) => e.event).join(', ') || 'aucun evenement'})`);
check('le cta_click du compteur porte le cta id et la zone du compteur',
  !!capClick && capClick.props.cta === 'cap-meter-offers' && capClick.props.step === 'cap-meter',
  `(${JSON.stringify(capClick && capClick.props)})`);


// 10. Companion FR (2026-12-28) : le CTA gratuit depuis les pages FR ne retombe
// plus sur la page anglaise et /fr/companion existe (avant : 404).
const frHtml = readFileSync(join(REPO, 'fr/companion.html'), 'utf8');
const frHome = readFileSync(join(REPO, 'fr/index.html'), 'utf8');
const frBuy = readFileSync(join(REPO, 'fr/buy.html'), 'utf8');
check('companion FR declare lang=fr et canonical /fr/companion',
  /<html lang="fr">/.test(frHtml) &&
  frHtml.includes('<link rel="canonical" href="https://bot-wow.com/fr/companion">'));
check('companion FR en francais visible (H1, CTA, prix inchanges)',
  frHtml.includes('<h1>Compagnon</h1>') &&
  frHtml.includes('Ajouter le spot') &&
  frHtml.includes('Planner (9,00 €)') && frHtml.includes('Studio (29,00 €)'));
check('companion FR partage vers /fr/companion',
  frHtml.includes('https://bot-wow.com/fr/companion#r='));
check('accueil et buy FR lient le companion FR, pas l anglais',
  frHome.includes('href="./companion"') && !frHome.includes('href="../companion"') &&
  frBuy.includes('href="./companion"') && !frBuy.includes('href="../companion"'));
check('hreflang reciproque EN/FR sur les deux companions',
  html.includes('hreflang="fr" href="https://bot-wow.com/fr/companion"') &&
  frHtml.includes('hreflang="en" href="https://bot-wow.com/companion"'));

console.log(failures === 0 ? '\nCOMPANION ONBOARDING : OK' : `\nCOMPANION ONBOARDING : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
