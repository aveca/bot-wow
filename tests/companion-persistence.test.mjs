#!/usr/bin/env node
/**
 * companion-persistence.test.mjs — les fonctions payantes Studio survivent au rechargement.
 *
 * CE QUI EST TESTE (contrat de source : pas de runner DOM dans ce dépôt)
 * ---------------------------------------------------------------
 * 1. les listes nommées enregistrées sont RENDUES au chargement (pas seulement
 *    après un clic sur "Save"), avec un bouton "Load" par liste ;
 * 2. "Load" est réservé au palier Studio et REFUSE une liste qui dépasse le
 *    plafond de spots du palier courant ;
 * 3. le journal de pêche Studio est RÉAFFICHÉ au chargement ;
 * 4. localStorage illisible/corrompu ne casse pas la page (readStored try/catch) ;
 * 5. les noms saisis par l'utilisateur ne sont plus injectés en HTML
 *    (plus de innerHTML pour listes/journal, échappement sur la route) ;
 * 6. après la confirmation d'une clé par le serveur, les listes se rafraîchissent
 *    pour refléter le nouveau palier.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');
const html = readFileSync(join(REPO, 'companion.html'), 'utf8');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

console.log('=== COMPANION : persistance des fonctions Studio ===');

// 1. Restauration au chargement
check('renderSaved est defini', /function renderSaved\(\)/.test(html));
check('renderSaved est appele au demarrage (apres render())',
  /render\(\);\s*\nrenderSaved\(\);/.test(html));
check('les listes enregistrees sont relues depuis localStorage',
  /readStored\("botwow_lists", \{\}\)/.test(html));
check('chaque liste rendue a un bouton "Load"',
  /load\.textContent = "Load"/.test(html));

// 2. Controle d'acces et plafond sur le rechargement
check('"Load" est reserve au palier Studio',
  /load\.setAttribute\("aria-disabled", state\.tier !== "studio"/.test(html));
check('le clic "Load" re-verifie le palier et affiche l offre',
  /if \(state\.tier !== "studio"\) \{ trackPaywallBlocked\("load", state\.tier\); \$\("load-upsell"\)\.hidden = false; return; \}/.test(html));
check('une liste au-dessus du plafond est refusee avec un message',
  /saved\.length > cap\(\).*above your cap/.test(html));

// 3. Journal restaure
check('le journal est relu au chargement',
  /readStored\("botwow_journal", \[\]\)\.forEach/.test(html));

// 4. Robustesse localStorage
check('readStored protege JSON.parse (stockage corrompu)',
  /function readStored[\s\S]{0,400}catch \(e\) \{ return fallback; \}/.test(html));

// 5. Plus d'injection HTML depuis les saisies utilisateur
check('la route n\'est plus injectee en innerHTML', !html.includes('$("route").innerHTML'));
check('la route construit le nom en textNode (jamais interprete)',
  /createTextNode\(`\$\{n \+ 1\}\. \$\{s\.name\}/.test(html));
check('les listes ne sont plus injectees en innerHTML',
  !/\$\("lists"\)\.innerHTML/.test(html));
check('le journal n\'est plus injecte en innerHTML',
  !/\$\("journal"\)\.innerHTML/.test(html));

// 6. Rafraichissement apres confirmation de cle
check('la confirmation de cle rafraichit les listes',
  /function verifyKey[\s\S]*?render\(\);\s*\n\s*renderSaved\(\);\s*\n\}/.test(html));

// 7. Persistance des spots et de la cle (mission 2026-12-09)
check('les spots sont enregistres a chaque ajout et chargement',
  (html.match(/writeStored\("botwow_spots", state\.spots\)/g) || []).length >= 2);
check('les spots sont relus au demarrage et assainis',
  /readStored\("botwow_spots", \[\]\)/.test(html) &&
  /Number\.isFinite\(Number\(s\.x\)\)/.test(html));
check('la cle est enregistree apres confirmation serveur',
  /writeStored\("botwow_access_key", key\)/.test(html));
check('la cle est relue au demarrage et revalidee',
  /readStored\("botwow_access_key", ""\)/.test(html) && /verifyKey\(storedKey\)/.test(html));
check('une cle refusee est effacee du stockage',
  /clearStored\("botwow_access_key"\)/.test(html));
check('le palier vient UNIQUEMENT de la reponse serveur (pas du stockage)',
  /state\.tier = body\.tier/.test(html) && !/state\.tier\s*=\s*(readStored|stored|localStorage)/.test(html));
check('les spots restaures sont plafonnes par le palier confirme',
  /pendingSpots\.slice\(0, cap\(\)\)/.test(html));

// 8. Upsell contextuel sur les controles payants (mission 2026-12-10)
check('export : garde de palier avant telechargement',
  /if \(state\.tier === "free"\) \{ trackPaywallBlocked\("export", state\.tier\); \$\("export-upsell"\)\.hidden = false; return; \}/.test(html));
check('save-list : garde de palier',
  /if \(state\.tier !== "studio"\) \{ trackPaywallBlocked\("save_list", state\.tier\); \$\("save-upsell"\)\.hidden = false; return; \}/.test(html));
check('journal : garde de palier',
  /if \(state\.tier !== "studio"\) \{ trackPaywallBlocked\("journal", state\.tier\); \$\("journal-upsell"\)\.hidden = false; return; \}/.test(html));
check('les controles payants sont decrits pour les lecteurs d ecran',
  /aria-describedby="export-upsell"/.test(html) && /aria-describedby="save-upsell"/.test(html) &&
  /aria-describedby="journal-upsell"/.test(html) && /setAttribute\("aria-describedby", "load-upsell"\)/.test(html));
check('les 4 explications renvoient vers les offres (ancre directe du plan, S3)',
  (html.match(/class="upsell" id="(?:export|save|load|journal)-upsell" hidden>[^<]*<a href="\.\/buy#(?:offer-planner|studio)" data-upsell="(?:export|save_list|load|journal)">/g) || []).length === 4);

// 9. Suppression d'un spot (defaut produit depuis la persistance)
check('chaque spot a un bouton de suppression accessible',
  /aria-label", `Remove \$\{s\.name\}`/.test(html));
check('la suppression retire le spot du state et du stockage',
  /state\.spots\.splice\(s\.i, 1\);[\s\S]{0,120}writeStored\("botwow_spots", state\.spots\)/.test(html));

// 10. Tentatives d'action verrouillee (tache 65) : mesurer l'intention, pas
//     changer la limite. Chaque clic bloque sur une fonction reservee est emis
//     UNE fois par action et par session, uniquement pour un utilisateur gratuit.
const attemptsBlock = (html.match(/\/\* --- PAYWALL ATTEMPTS[\s\S]*?\/\* --- END PAYWALL ATTEMPTS --- \*\//) || [''])[0];
check('le bloc de mesure des tentatives verrouillees existe', attemptsBlock.length > 0);
check('export : tentative mesuree avant l affichage de l offre',
  /if \(state\.tier === "free"\) \{ trackPaywallBlocked\("export", state\.tier\); \$\("export-upsell"\)\.hidden = false; return; \}/.test(html));
check('save list : tentative mesuree avant l affichage de l offre',
  /if \(state\.tier !== "studio"\) \{ trackPaywallBlocked\("save_list", state\.tier\); \$\("save-upsell"\)\.hidden = false; return; \}/.test(html));
check('journal : tentative mesuree avant l affichage de l offre',
  /if \(state\.tier !== "studio"\) \{ trackPaywallBlocked\("journal", state\.tier\); \$\("journal-upsell"\)\.hidden = false; return; \}/.test(html));
check('Load : tentative mesuree avant l affichage de l offre',
  /if \(state\.tier !== "studio"\) \{ trackPaywallBlocked\("load", state\.tier\); \$\("load-upsell"\)\.hidden = false; return; \}/.test(html));
check('l evenement passe par le pont existant window.botwowTrack',
  /window\.botwowTrack\("paywall_blocked", \{ step: action \}\)/.test(html));
check('le handler n est appele que depuis les 4 gardes (jamais au rendu)',
  (html.match(/trackPaywallBlocked\(/g) || []).length === 5);

// Execution reelle du handler extrait du HTML (aucun DOM requis).
const sent = [];
let attemptsApi = null;
if (attemptsBlock) {
  const sandbox = { sent };
  vm.createContext(sandbox);
  vm.runInContext(
    'const window = { botwowTrack: (event, props) => sent.push({ event, props }) };\n' + attemptsBlock,
    sandbox
  );
  attemptsApi = (action, tier) =>
    vm.runInContext(`trackPaywallBlocked(${JSON.stringify(action)}, ${JSON.stringify(tier)})`, sandbox);
}
if (attemptsApi) {
  attemptsApi('export', 'free');
  check('clic verrouille Export (gratuit) : paywall_blocked, step export',
    sent.length === 1 && sent[0].event === 'paywall_blocked' && sent[0].props.step === 'export',
    `(${JSON.stringify(sent)})`);
  attemptsApi('export', 'free');
  check('second clic Export : aucun doublon', sent.length === 1, `(${sent.length} evenements)`);
  attemptsApi('journal', 'free');
  check('action differente : un nouvel evenement, step journal',
    sent.length === 2 && sent[1].event === 'paywall_blocked' && sent[1].props.step === 'journal',
    `(${JSON.stringify(sent)})`);
  attemptsApi('save_list', 'planner');
  check('palier payant (Planner) : aucun evenement', sent.length === 2, `(${sent.length} evenements)`);
  attemptsApi('load', 'studio');
  check('palier payant (Studio) : aucun evenement', sent.length === 2, `(${sent.length} evenements)`);
  attemptsApi('load', 'free');
  check('Load verrouille (gratuit) : evenement, step load',
    sent.length === 3 && sent[2].props.step === 'load', `(${JSON.stringify(sent)})`);
  check('aucun autre nom d evenement n est emis',
    sent.every((e) => e.event === 'paywall_blocked'));
} else {
  check('le handler des tentatives est executable', false);
}

// Troncature jamais silencieuse + prix au point de decision (2026-12-28).
check('troncature spots affichee avec compteurs, jamais silencieuse',
  html.includes('saved spots: your plan caps spots at') && html.includes('are not shown')
  && html.includes('saved spots: the free companion caps spots at'));
check('prix Planner 9 / Studio 29 au cap-meter et a la troncature',
  html.includes('Planner 12 spots · 9,00 € once · Studio 40 spots · 29,00 € once')
  && html.includes('Planner: 12 spots (9,00 € once). Studio: 40 spots (29,00 € once).'));

console.log(failures === 0 ? '\nCOMPANION PERSISTANCE : OK' : `\nCOMPANION PERSISTANCE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
