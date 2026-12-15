#!/usr/bin/env node
/**
 * companion-share-route.test.mjs - une route se partage par lien, jamais par ecrasement.
 *
 * CE QUI EST TESTE (contrat de source + execution reelle des fonctions du HTML)
 * ---------------------------------------------------------------
 * 1. encodage : #r=nom:x:y;... ne contient QUE les noms et coordonnees des
 *    spots (jamais la cle d'acces, jamais un champ stocke en plus) ;
 * 2. aller-retour : encoder puis decoder redonne exactement les spots, y
 *    compris avec ':' ';' '%' et des caracteres non ASCII dans le nom ;
 * 3. decodage strict : hash corrompu, tronque, champs manquants, pourcentage
 *    invalide, coordonnee non finie, nom trop long ou vide -> ignore (null),
 *    sans exception ;
 * 4. plafond : 40 spots acceptes, 41 refuses ;
 * 5. au chargement, un hash valide n'AFFICHE qu'une banniere : aucune
 *    ecriture, les spots existants sont preserves ; "Load into my spots" est
 *    le seul chemin qui ecrit, "Dismiss" n'ecrit rien ;
 * 6. chargement : respecte le plafond du palier (cap()) et le dit ;
 * 7. mesure : les boutons reutilisent cta_click avec les data-cta-id
 *    partages (share-route, shared-route-load), sans nouvel evenement.
 *
 * Le comportement est execute : les fonctions pures delimitees entre SHARE
 * ROUTE HELPERS et le bloc d'interface entre SHARED ROUTE et END SHARED ROUTE
 * sont evaluees dans un contexte node:vm avec un DOM minimal simule.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');
const html = readFileSync(join(REPO, 'companion.html'), 'utf8');
const helpersBlock = (html.match(/\/\* --- SHARE ROUTE HELPERS[\s\S]*?\/\* --- END SHARE ROUTE HELPERS --- \*\//) || [''])[0];
const sharedBlock = (html.match(/\/\* --- SHARED ROUTE:[\s\S]*?\/\* --- END SHARED ROUTE --- \*\//) || [''])[0];

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

console.log('=== COMPANION : partage d une route par lien ===');

/* ------------------------------------------------------------------ *
 * A. Les aides d'encodage/decodage, extraites et executees
 * ------------------------------------------------------------------ */
check('le bloc d encodage/decodage est delimite dans companion.html', helpersBlock.length > 0);

const apiSandbox = {};
vm.createContext(apiSandbox);
let shareApi = null;
if (helpersBlock) {
  vm.runInContext(
    helpersBlock + '\nglobalThis.__share = { shareableSpots, encodeSharedRoute, decodeSharedRoute, SHARE_BASE, SHARE_MAX_SPOTS, SHARE_MAX_NAME, SHARE_MAX_HASH };',
    apiSandbox
  );
  shareApi = apiSandbox.__share;
}
const { shareableSpots, encodeSharedRoute, decodeSharedRoute, SHARE_BASE, SHARE_MAX_SPOTS, SHARE_MAX_HASH } = shareApi || {};

if (shareApi) {
  // 1. Format du lien : base exacte, spots seulement.
  check('l URL partagee est celle du Companion public',
    SHARE_BASE === 'https://bot-wow.com/companion.html#r=');
  check('le plafond de spots partages est 40', SHARE_MAX_SPOTS === 40);

  const sample = [
    { name: 'Dock', x: 12.5, y: -3 },
    { name: 'A:B;C%', x: 0, y: 1e6 },
    { name: 'Récif nord', x: -8.25, y: 42 },
  ];
  const encoded = encodeSharedRoute(sample);
  check('chaque spot est encode nom:x:y, separes par ;',
    /^Dock:12\.5:-3;A%3AB%3BC%25:0:1000000;R%C3%A9cif%20nord:-8\.25:42$/.test(encoded), `(${encoded})`);

  // 2. Aller-retour exact, y compris separateurs et non-ASCII.
  const roundTrip = decodeSharedRoute('#r=' + encoded);
  check('l aller-retour redonne exactement les spots',
    JSON.stringify(roundTrip) === JSON.stringify(sample), `(${JSON.stringify(roundTrip)})`);
  const one = [{ name: 'Solo', x: -0.5, y: 7 }];
  check('un seul spot fait aussi l aller-retour',
    JSON.stringify(decodeSharedRoute('#r=' + encodeSharedRoute(one))) === JSON.stringify(one));

  // 3. Aucune donnee en plus des spots : cle, e-mail, identifiant ignores.
  const withExtras = [{
    name: 'Dock', x: 1, y: 2,
    key: 'BOTW-SECRET-KEY', email: 'fisher@example.com', journey_id: 'j_abc123',
  }];
  const extras = encodeSharedRoute(withExtras);
  check('la cle d acces, l e-mail et le journey id ne sont jamais encodes',
    !extras.includes('BOTW-SECRET-KEY') && !extras.includes('fisher@example.com') && !extras.includes('j_abc123'),
    `(${extras})`);
  const helpersCode = helpersBlock.replace(/\/\*[\s\S]*?\*\//g, '');
  check('le bloc d encodage ne lit aucun stockage ni aucune cle',
    !/localStorage|sessionStorage|access_key|accessKey|storedKey|botwow_/.test(helpersCode));
  check('un spot sans coordonnee finie ou sans nom est ecarte du partage',
    shareableSpots([
      { name: 'Ok', x: 1, y: 2 },
      { name: 'BadX', x: 'nope', y: 2 },
      { name: 'BadY', x: 1, y: Infinity },
      { name: '  ', x: 3, y: 4 },
      null,
    ]).length === 1);

  // 4. Decodage strict : tout ce qui n'est pas un hash complet est ignore.
  const badHashes = [
    null, '', '#', '#r=', '#x=Dock:1:2', '#r=Dock', '#r=Dock:1', '#r=Dock:1:2:3',
    '#r=:1:2', '#r=Dock::2', '#r=Dock:1:',
    '#r=Dock:abc:2', '#r=Dock:1:Infinity', '#r=Dock:NaN:2', '#r=Dock:1e999:2',
    '#r=%E0%A4%A:1:2', '#r=Dock:1:2;', '#r=Dock:1:2;;Pier:3:4',
    '#r=' + 'Dock:1:2;'.repeat(41).slice(0, -1),
    '#r=' + 'x'.repeat(41) + ':1:2',
    '#r=Do%0Ack:1:2',
    '#r=' + 'Dock:1:2;'.repeat(3000),
  ];
  let threw = null;
  let accepted = [];
  for (const hash of badHashes) {
    try { if (decodeSharedRoute(hash) !== null) accepted.push(String(hash).slice(0, 30)); }
    catch (e) { threw = String(e && e.message); }
  }
  check('un hash invalide est ignore sans exception JS', threw === null, `(${threw})`);
  check('un hash invalide n est jamais accepte', accepted.length === 0, `(${accepted.join(', ')})`);
  check('un hash au-dela de la taille maximale est refuse',
    decodeSharedRoute('#r=' + 'Dock:1:2;'.repeat(3000)) === null && typeof SHARE_MAX_HASH === 'number');

  // 5. Plafond 40 : accepte a 40, refuse a 41.
  const forty = Array.from({ length: 40 }, (_, i) => ({ name: 'S' + i, x: i, y: -i }));
  const decoded40 = decodeSharedRoute('#r=' + encodeSharedRoute(forty));
  check('40 spots sont acceptes', decoded40 && decoded40.length === 40 &&
    decoded40[0].name === 'S0' && decoded40[39].name === 'S39');
  check('41 spots sont refuses',
    decodeSharedRoute('#r=' + forty.concat([{ name: 'S40', x: 40, y: -40 }])
      .map((s) => `${s.name}:${s.x}:${s.y}`).join(';')) === null);
  check('un nom de 40 caracteres est accepte, 41 refuse',
    (decodeSharedRoute('#r=' + 'a'.repeat(40) + ':1:2') || []).length === 1 &&
    decodeSharedRoute('#r=' + 'a'.repeat(41) + ':1:2') === null);
}

/* ------------------------------------------------------------------ *
 * B. L'interface du hash : banniere, preservation, chargement explicite
 * ------------------------------------------------------------------ */
check('le bloc d interface du partage est delimite dans companion.html', sharedBlock.length > 0);

function runShared(hash, options = {}) {
  const existing = options.existing || [];
  const clipboard = [];
  const writes = [];
  let sessions = 0;
  let renders = 0;
  const elements = {};
  const makeEl = (id) => ({
    id,
    hidden: id === 'shared-route-banner',
    textContent: '',
    handlers: {},
    addEventListener(type, fn) { (this.handlers[type] = this.handlers[type] || []).push(fn); },
    setAttribute() {},
  });
  for (const id of ['shared-route-banner', 'shared-route-info', 'shared-route-dismiss',
    'shared-route-load', 'share-btn', 'share-msg', 'spot-msg']) {
    elements[id] = makeEl(id);
  }
  const sandbox = {
    location: { hash },
    navigator: options.noClipboard ? {} : { clipboard: { writeText: async (text) => { clipboard.push(text); } } },
    document: {},
    state: { spots: existing.map((s) => ({ ...s })), tier: 'free' },
    exampleOn: false,
    cap: () => 4,
    writeStored: (key, value) => writes.push({ key, value: JSON.parse(JSON.stringify(value)) }),
    recordSession: () => { sessions += 1; },
    render: () => { renders += 1; },
    $: (id) => elements[id],
    console,
  };
  vm.createContext(sandbox);
  const errors = [];
  try {
    vm.runInContext(helpersBlock + '\n' + sharedBlock, sandbox);
  } catch (e) { errors.push(String(e && e.message)); }
  return {
    sandbox, elements, writes, clipboard, errors,
    sessions: () => sessions,
    renders: () => renders,
  };
}

if (sharedBlock && helpersBlock) {
  const validHash = '#r=' + encodeSharedRoute([
    { name: 'Dock', x: 1, y: 2 },
    { name: 'Pier', x: 3, y: 4 },
  ]);
  const mine = [{ name: 'Mine', x: 9, y: 9 }];

  // 6. Ouverture d'un lien valide : banniere seule, aucune ecriture.
  const open = runShared(validHash, { existing: mine });
  check('un hash valide s execute sans erreur', open.errors.length === 0, `(${open.errors.join(' | ')})`);
  check('la banniere est affichee', open.elements['shared-route-banner'].hidden === false);
  check('la banniere nomme les spots recus',
    /2 spots: Dock, Pier/.test(open.elements['shared-route-info'].textContent));
  check('aucune ecriture au chargement du hash', open.writes.length === 0);
  check('aucune session enregistree au chargement du hash', open.sessions() === 0);
  check('aucun rendu force au chargement du hash', open.renders() === 0);
  check('les spots existants sont preserves sans clic',
    JSON.stringify(open.sandbox.state.spots) === JSON.stringify(mine));

  // Dismiss : la banniere part, rien n'est ecrit.
  open.elements['shared-route-dismiss'].handlers.click[0]();
  check('Dismiss masque la banniere', open.elements['shared-route-banner'].hidden === true);
  check('Dismiss n ecrit rien et ne touche pas aux spots',
    open.writes.length === 0 && JSON.stringify(open.sandbox.state.spots) === JSON.stringify(mine));

  // 7. Clic explicite : la route partagee remplace les spots et est persistee.
  const load = runShared(validHash, { existing: mine });
  load.elements['shared-route-load'].handlers.click[0]();
  check('Load into my spots est le seul chemin qui ecrit',
    load.writes.length === 1 && load.writes[0].key === 'botwow_spots');
  check('Load charge les spots partages',
    JSON.stringify(load.writes[0].value) === JSON.stringify([{ name: 'Dock', x: 1, y: 2 }, { name: 'Pier', x: 3, y: 4 }]));
  check('Load met a jour l etat affiche',
    JSON.stringify(load.sandbox.state.spots) === JSON.stringify([{ name: 'Dock', x: 1, y: 2 }, { name: 'Pier', x: 3, y: 4 }]));
  check('Load masque la banniere', load.elements['shared-route-banner'].hidden === true);
  check('Load enregistre une session et redessine',
    load.sessions() === 1 && load.renders() === 1);

  // 8. Le chargement respecte le plafond du palier (free = 4) et le dit.
  const sixHash = '#r=' + encodeSharedRoute(Array.from({ length: 6 }, (_, i) => ({ name: 'S' + i, x: i, y: i })));
  const capped = runShared(sixHash, { existing: [] });
  capped.elements['shared-route-load'].handlers.click[0]();
  check('le chargement est plafonne par cap() (4 en gratuit)',
    capped.sandbox.state.spots.length === 4 && capped.writes[0].value.length === 4);
  check('le plafonnement est annonce, pas silencieux',
    /Loaded 4 of 6 shared spots/.test(capped.elements['spot-msg'].textContent) &&
    /caps spots at 4/.test(capped.elements['spot-msg'].textContent),
    `(${capped.elements['spot-msg'].textContent})`);

  // 9. Hash invalide : ignore, sans banniere, sans ecriture, sans erreur.
  const broken = runShared('#r=broken:1', { existing: mine });
  check('un hash corrompu est ignore sans erreur', broken.errors.length === 0);
  check('un hash corrompu n affiche pas la banniere', broken.elements['shared-route-banner'].hidden === true);
  check('un hash corrompu n ecrit rien et preserve les spots',
    broken.writes.length === 0 && JSON.stringify(broken.sandbox.state.spots) === JSON.stringify(mine));

  // 10. Bouton de partage : copie le lien de la route courante.
  const share = runShared('', { existing: [{ name: 'Dock', x: 1, y: 2 }, { name: 'Pier', x: 3, y: 4 }] });
  await share.elements['share-btn'].handlers.click[0]();
  check('le bouton de partage copie une URL Companion',
    share.clipboard.length === 1 && share.clipboard[0].startsWith('https://bot-wow.com/companion.html#r='),
    `(${share.clipboard.join(' | ')})`);
  check('l URL copiee se redecode en la route courante',
    JSON.stringify(decodeSharedRoute('#' + share.clipboard[0].split('#')[1])) ===
    JSON.stringify([{ name: 'Dock', x: 1, y: 2 }, { name: 'Pier', x: 3, y: 4 }]));
  check('la confirmation de copie est annoncee',
    /Route link copied/.test(share.elements['share-msg'].textContent));

  const noClipboard = runShared('', { existing: [{ name: 'Dock', x: 1, y: 2 }], noClipboard: true });
  await noClipboard.elements['share-btn'].handlers.click[0]();
  check('sans clipboard, le lien est affiche pour copie manuelle',
    /Copy failed/.test(noClipboard.elements['share-msg'].textContent) &&
    noClipboard.elements['share-msg'].textContent.includes('https://bot-wow.com/companion.html#r='));

  const emptyShare = runShared('', { existing: [] });
  await emptyShare.elements['share-btn'].handlers.click[0]();
  check('sans spot, le partage est refuse avec un message',
    emptyShare.clipboard.length === 0 && /Add a spot first/.test(emptyShare.elements['share-msg'].textContent));
}

/* ------------------------------------------------------------------ *
 * C. Contrat de source : mesure, markup, et aucun ecrasement implicite
 * ------------------------------------------------------------------ */
check('le bouton de partage porte cta_click / share-route',
  /id="share-btn"[^>]*data-track="cta_click"[^>]*data-cta-id="share-route"/.test(html));
check('le bouton de chargement porte cta_click / shared-route-load',
  /id="shared-route-load"[^>]*data-track="cta_click"[^>]*data-cta-id="shared-route-load"/.test(html));
check('aucun nouvel evenement de mesure n est invente',
  !/data-track="(?!cta_click)/.test(html),
  '(un data-track inconnu est present)');
check('la banniere dit exactement "Shared route - not saved to your spots"',
  /<div id="shared-route-banner" role="status" hidden>\s*\n\s*<p><strong>Shared route - not saved to your spots<\/strong><\/p>/.test(html));
check('la banniere offre Load into my spots et Dismiss',
  /id="shared-route-load"[^>]*>Load into my spots<\/button>/.test(html) &&
  /id="shared-route-dismiss">Dismiss<\/button>/.test(html));
check('le hash est lu une seule fois au chargement, sans ecriture',
  /const sharedFromHash = decodeSharedRoute\(location\.hash \|\| ""\);\s*\nif \(sharedFromHash\) showSharedRoute\(sharedFromHash\);/.test(sharedBlock));
check('afficher la banniere n ecrit jamais',
  !/writeStored|localStorage|sessionStorage|setItem/.test(
    (sharedBlock.match(/function showSharedRoute\(spots\) \{[\s\S]*?\n\}/) || [''])[0]));
check('la seule ecriture du bloc est dans le clic de chargement',
  (sharedBlock.match(/writeStored\("botwow_spots", state\.spots\)/g) || []).length === 1 &&
  sharedBlock.indexOf('writeStored("botwow_spots", state.spots)') >
  sharedBlock.indexOf('shared-route-load").addEventListener("click"'));
check('le chargement respecte le plafond du palier',
  /sharedRoute\.slice\(0, cap\(\)\)/.test(sharedBlock));
check('le bloc de partage ne touche ni a la cle ni au palier',
  !/state\.tier|access_key|accessKey|storedKey/.test(sharedBlock));

console.log(failures === 0 ? '\nCOMPANION PARTAGE : OK' : `\nCOMPANION PARTAGE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
