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
  /if \(state\.tier !== "studio"\) \{ \$\("load-upsell"\)\.hidden = false; return; \}/.test(html));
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
  /if \(state\.tier === "free"\) \{ \$\("export-upsell"\)\.hidden = false; return; \}/.test(html));
check('save-list : garde de palier',
  /if \(state\.tier !== "studio"\) \{ \$\("save-upsell"\)\.hidden = false; return; \}/.test(html));
check('journal : garde de palier',
  /if \(state\.tier !== "studio"\) \{ \$\("journal-upsell"\)\.hidden = false; return; \}/.test(html));
check('les controles payants sont decrits pour les lecteurs d ecran',
  /aria-describedby="export-upsell"/.test(html) && /aria-describedby="save-upsell"/.test(html) &&
  /aria-describedby="journal-upsell"/.test(html) && /setAttribute\("aria-describedby", "load-upsell"\)/.test(html));
check('les 4 explications renvoient vers les offres',
  (html.match(/class="upsell" id="(?:export|save|load|journal)-upsell" hidden>[^<]*<a href="\.\/buy\.html">/g) || []).length === 4);

// 9. Suppression d'un spot (defaut produit depuis la persistance)
check('chaque spot a un bouton de suppression accessible',
  /aria-label", `Remove \$\{s\.name\}`/.test(html));
check('la suppression retire le spot du state et du stockage',
  /state\.spots\.splice\(s\.i, 1\);[\s\S]{0,120}writeStored\("botwow_spots", state\.spots\)/.test(html));

console.log(failures === 0 ? '\nCOMPANION PERSISTANCE : OK' : `\nCOMPANION PERSISTANCE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
