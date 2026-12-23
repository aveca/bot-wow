#!/usr/bin/env node
/**
 * companion-retention.test.mjs - le Companion garde une raison de revenir.
 *
 * CE QUI EST TESTE (contrat de source + comportement des fonctions pures)
 * ---------------------------------------------------------------
 * 1. un historique local de sessions est stocke dans `botwow_sessions`,
 *    une seule entree par jour, plafonne a 30 entrees ;
 * 2. une entree ne contient QUE la date (jour ISO), le nombre de spots
 *    planifies, la meilleure marge et la distance de la derniere route :
 *    jamais la cle d'acces, jamais d'e-mail, jamais le nom d'un spot ;
 * 3. la lecture est defensive : JSON corrompu, valeurs non-tableau ou
 *    entrees invalides -> on repart vide, sans casser la page ;
 * 4. le bloc "This week" affiche les jours actifs sur 7, le total de spots,
 *    la meilleure marge de la semaine et la derniere session ;
 * 5. les cles existantes (botwow_spots, botwow_access_key, botwow_lists,
 *    botwow_journal) ne sont jamais ecrasees par cette boucle.
 *
 * Le comportement est execute : les fonctions pures delimitees dans
 * companion.html entre RETENTION HELPERS et END RETENTION HELPERS sont
 * evaluees dans un contexte node:vm, sans DOM ni localStorage.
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

console.log('=== COMPANION : boucle de retention locale ===');

/* ------------------------------------------------------------------ *
 * A. Comportement des fonctions pures (extraites du HTML)
 * ------------------------------------------------------------------ */
const block = (html.match(/\/\* --- RETENTION HELPERS[\s\S]*?\/\* --- END RETENTION HELPERS --- \*\//) || [''])[0];
check('le bloc de fonctions de retention est delimite dans companion.html', block.length > 0);

let api = null;
if (block) {
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(
    block + '\nglobalThis.__api = { sanitizeSessions, mergeSession, weekStats, dayOf, MAX_SESSIONS, WEEK_DAYS };',
    sandbox
  );
  api = sandbox.__api;
}
const { sanitizeSessions, mergeSession, weekStats, MAX_SESSIONS } = api || {};

if (api) {
  // 1. Lecture defensive : tout ce qui n'est pas une liste d'entrees valides -> vide.
  check('une chaine JSON corrompue (non-tableau) repart vide', sanitizeSessions('{oops').length === 0);
  check('null repart vide', sanitizeSessions(null).length === 0);
  check('un objet repart vide', sanitizeSessions({ date: '2026-12-10' }).length === 0);
  check('les entrees invalides sont ignorees',
    sanitizeSessions([null, 42, 'x', {}, { date: 'nope' }, { date: '2026-13-45' }]).length === 0);

  // 2. Une entree ne porte que 4 champs, sans donnee personnelle.
  const one = sanitizeSessions([{ date: '2026-12-10', spots: 3, margin: 12, distance: 5.5, key: 'BOTW-SECRET', email: 'a@b.c', name: 'Dock' }])[0];
  check('une entree ne garde que date, spots, margin, distance',
    JSON.stringify(Object.keys(one).sort()) === JSON.stringify(['date', 'distance', 'margin', 'spots']));
  check('la cle d acces, l e-mail et le nom du spot ne sont jamais recopies',
    !JSON.stringify(one).includes('BOTW-SECRET') && !JSON.stringify(one).includes('a@b.c') && !JSON.stringify(one).includes('Dock'));

  // 3. Une seule entree par jour : fusion avec max spots, meilleure marge, derniere distance.
  const merged = sanitizeSessions([
    { date: '2026-12-10', spots: 2, margin: 5, distance: 3 },
    { date: '2026-12-10', spots: 5, margin: 2, distance: 7 },
  ]);
  check('deux entrees du meme jour deviennent une seule entree', merged.length === 1);
  check('le jour garde le maximum de spots', merged[0].spots === 5);
  check('le jour garde la meilleure marge', merged[0].margin === 5);
  check('le jour garde la distance de la derniere route', merged[0].distance === 7);

  // 4. Plafond strict de 30 entrees, les plus recentes conservees.
  const many = Array.from({ length: 40 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
    spots: 1,
    margin: i,
    distance: null,
  }));
  const capped = sanitizeSessions(many);
  check(`le plafond est strict (${MAX_SESSIONS} entrees)`, capped.length === 30);
  check('le plafond garde les 30 jours les plus recents', capped[29].date === '2026-02-09' && capped[0].date === '2026-01-11');

  // 5. Valeurs extremes assainies.
  const extreme = sanitizeSessions([{ date: '2026-12-10', spots: -4, margin: NaN, distance: Infinity }])[0];
  check('des spots negatifs sont ramenes a 0', extreme.spots === 0);
  check('une marge NaN est rejetee (null)', extreme.margin === null);
  check('une distance infinie est rejetee (null)', extreme.distance === null);
  check('des spots absurdes sont plafonnes a 999',
    sanitizeSessions([{ date: '2026-12-10', spots: 1e9 }])[0].spots === 999);

  // 6. mergeSession : met a jour le jour courant sans doublonner, sans effacer.
  const day = [{ date: '2026-12-10', spots: 4, margin: 10, distance: 5 }];
  const afterMargin = mergeSession(day, { date: '2026-12-10', spots: 2, margin: 20, distance: null });
  check('mergeSession ne cree pas de doublon pour le meme jour', afterMargin.length === 1);
  check('mergeSession conserve le maximum de spots', afterMargin[0].spots === 4);
  check('mergeSession conserve la meilleure marge', afterMargin[0].margin === 20);
  check('mergeSession conserve la derniere distance connue', afterMargin[0].distance === 5);
  check('mergeSession ignore une entree invalide',
    JSON.stringify(mergeSession(day, { date: 'bad' })) === JSON.stringify(sanitizeSessions(day)));

  // 7. Statistiques de la semaine : 7 jours glissants, totaux et derniere session.
  const stats = weekStats([
    { date: '2026-12-02', spots: 9, margin: 99, distance: 1 }, // hors des 7 jours
    { date: '2026-12-05', spots: 2, margin: 4, distance: 2 },
    { date: '2026-12-10', spots: 3, margin: 12, distance: 5 },
    { date: '2026-12-11', spots: 4, margin: 7, distance: 8 },
  ], '2026-12-11');
  check('les jours actifs comptent les 7 derniers jours seulement', stats.activeDays === 3);
  check('le total de spots est la somme de la semaine', stats.spots === 9);
  check('la meilleure marge de la semaine est retenue', stats.bestMargin === 12);
  check('la derniere session est la plus recente', stats.last.date === '2026-12-11');
  const emptyStats = weekStats([], '2026-12-11');
  check('sans historique, la semaine est vide (0 jour, marge nulle)',
    emptyStats.activeDays === 0 && emptyStats.spots === 0 && emptyStats.bestMargin === null && emptyStats.last === null);
}

/* ------------------------------------------------------------------ *
 * B. Contrat de source : stockage, affichage, preservation des cles
 * ------------------------------------------------------------------ */
check('le bloc "This week" est affiche dans le Companion',
  /<h2>This week<\/h2>\s*<div id="week-summary"/.test(html));
check('le bloc est annonce aux lecteurs d ecran',
  /id="week-summary" class="callout" aria-live="polite"/.test(html));
check('l historique utilise la cle botwow_sessions',
  /const SESSIONS_KEY = "botwow_sessions";/.test(html));
check('le plafond est de 30 entrees',
  /const MAX_SESSIONS = 30;/.test(html));
check('le bloc est rendu au chargement de la page',
  /render\(\);\s*\nrenderSaved\(\);\s*\nrenderWeek\(\);/.test(html));

const recordBody = (html.match(/function recordSession\(\) \{[\s\S]*?\n\}/) || [''])[0];
check('une session est enregistree apres ajout, suppression, chargement d un spot ou d une route partagee',
  (html.match(/writeStored\("botwow_spots", state\.spots\);\s*\n\s*recordSession\(\);/g) || []).length === 4);
check('une session est enregistree apres un calcul de marge',
  /lastMargin = margin;\s*\n\s*recordSession\(\);/.test(html));
check('l enregistrement n ecrit que botwow_sessions',
  /writeStored\(SESSIONS_KEY,/.test(recordBody) && !/botwow_(spots|access_key|lists|journal)/.test(recordBody));
check('l enregistrement ne stocke jamais la cle d acces',
  !/access_key|accessKey|storedKey/.test(recordBody));
check('l enregistrement stocke un nombre de spots, pas les spots eux-memes',
  /spots: state\.spots\.length/.test(recordBody) && !/spots: state\.spots[,}]/.test(recordBody));
check('aucune autre cle n est ecrite par la boucle de retention',
  !/localStorage\.setItem\((?!SESSIONS_KEY)/.test(block) &&
  !/writeStored\("(?!botwow_sessions)/.test(block));
check('la lecture passe par readStored (try/catch JSON)',
  /readStored\(SESSIONS_KEY, \[\]\)/.test(html) && /catch \(e\) \{ return fallback; \}/.test(html));
check('les listes nommees et le journal ne sont pas touches par la retention',
  !/botwow_lists|botwow_journal/.test(block) && !/botwow_lists|botwow_journal/.test(recordBody));

console.log(failures === 0 ? '\nCOMPANION RETENTION : OK' : `\nCOMPANION RETENTION : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
