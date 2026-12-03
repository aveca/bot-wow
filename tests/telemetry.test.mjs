#!/usr/bin/env node
/**
 * telemetry.test.mjs — validation du point de collecte /api/track.
 *
 * La logique serveur est testee sans reseau : le Worker est importe et
 * appele avec un D1 simule, ce qui permet de verifier :
 *   - la validation stricte des evenements et de leurs proprietes ;
 *   - la separation invalid_json (corps illisible) / invalid_event
 *     (contrat invalide) : un diagnostic de sonde doit savoir les
 *     distinguer, sinon il accuse le serveur a tort ;
 *   - le refus des charges malformees, trop grosses ou hors liste ;
 *   - la limitation de debit (429) ;
 *   - l'ecriture effective en base, avec les bonnes colonnes ;
 *   - l'absence de toute donnee personnelle acceptee.
 *
 * Le test de bout en bout (requete reelle + relecture en base) est dans
 * `scripts/telemetry-e2e.mjs` : il vise la production.
 */
import { handleTrack, validateEvent } from '../telemetry-worker/index.js';

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

/* --- D1 simule : memorise les INSERT et le compteur de debit --- */
function makeDb() {
  const state = { inserts: [], rl: new Map(), purged: 0 };
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async run() {
              if (/INSERT INTO rl/i.test(sql)) {
                const key = args[0] + '|' + args[1];
                state.rl.set(key, (state.rl.get(key) || 0) + 1);
                return { success: true };
              }
              if (/INSERT INTO events/i.test(sql)) {
                state.inserts.push(args);
                return { success: true };
              }
              if (/DELETE FROM events/i.test(sql)) { state.purged++; return { success: true }; }
              return { success: true };
            },
            async first() {
              if (/SELECT count FROM rl/i.test(sql)) {
                const key = args[0] + '|' + args[1];
                return { count: state.rl.get(key) || 0 };
              }
              return null;
            },
          };
        },
      };
    },
  };
  return { db, state };
}

const BASE_ENV = { TELEMETRY_DB: null, TELEMETRY_SALT: 'sel-de-test' };
let CURRENT_ENV = BASE_ENV;

function req(body, headers = {}) {
  const h = new Headers({ 'content-type': 'application/json', ...headers });
  return new Request('https://bot-wow.com/api/track', {
    method: headers.__method || 'POST',
    headers: h,
    body: headers.__method === 'GET' ? undefined : body,
  });
}

console.log('=== TELEMETRIE : validation du point de collecte ===');

/* --- 1. evenement valide : ecrit en base --- */
{
  const { db, state } = makeDb();
  CURRENT_ENV = { ...BASE_ENV, TELEMETRY_DB: db };
  const res = await handleTrack(req(JSON.stringify({
    v: 1, event: 'cta_click', page: '/', lang: 'en', props: { cta: 'hero-buy', step: 'hero' },
  })), CURRENT_ENV);
  const r = await res.json();
  check('un evenement valide renvoie 202', res.status === 202, `(status ${res.status})`);
  check('un evenement valide est marque "stored"', r.stored === true, `(corps ${JSON.stringify(r)})`);
  check('une ligne est ecrite en base', state.inserts.length === 1, `(lignes ${state.inserts.length})`);
  const row = state.inserts[0] || [];
  check('la ligne contient l evenement', row[1] === 'cta_click', `(${row[1]})`);
  check('la ligne contient la page', row[2] === '/', `(${row[2]})`);
  check('la ligne contient la langue', row[3] === 'en', `(${row[3]})`);
  check('la ligne contient le CTA', row[4] === 'hero-buy', `(${row[4]})`);
  check('la ligne ne contient aucun email', !JSON.stringify(row).includes('@'), '');
  check('l IP n est pas stockee en clair', !JSON.stringify(row).includes('203.0.113'), '');
  check('l IP est hashee', typeof row[10] === 'string' && row[10].length === 16, `(${row[10]})`);
}

/* --- 2. evenement de test : marque et rattache a une reference --- */
{
  const { db, state } = makeDb();
  CURRENT_ENV = { ...BASE_ENV, TELEMETRY_DB: db };
  const res = await handleTrack(req(JSON.stringify({
    v: 1, event: 'page_view', page: '/compare', lang: 'fr', props: { step: 'load' },
    test: true, ref: 'e2e-abc123',
  })), CURRENT_ENV);
  const row = state.inserts[0] || [];
  check('un evenement de test est accepte', res.status === 202, `(status ${res.status})`);
  check('un evenement de test est marque test=1', row[9] === 1, `(${row[9]})`);
  check('un evenement de test porte sa reference', row[8] === 'e2e-abc123', `(${row[8]})`);
}

/* --- 3. charges invalides --- */
{
  const { db } = makeDb();
  CURRENT_ENV = { ...BASE_ENV, TELEMETRY_DB: db };
  const cases = [
    ['JSON invalide', '{pas du json', 400],
    ['version inconnue', JSON.stringify({ v: 99, event: 'cta_click', page: '/', lang: 'en' }), 400],
    ['evenement hors liste', JSON.stringify({ v: 1, event: 'hack', page: '/', lang: 'en' }), 400],
    ['page hors liste', JSON.stringify({ v: 1, event: 'page_view', page: 'javascript:alert(1)', lang: 'en' }), 400],
    ['langue inconnue', JSON.stringify({ v: 1, event: 'page_view', page: '/', lang: 'xx' }), 400],
    ['propriete hors liste', JSON.stringify({ v: 1, event: 'planner_mode', page: '/', lang: 'en', props: { mode: 'hack; DROP TABLE' } }), 400],
    ['annee hors bornes', JSON.stringify({ v: 1, event: 'ownership_view', page: '/', lang: 'en', props: { years: 9999 } }), 400],
    ['test sans reference', JSON.stringify({ v: 1, event: 'page_view', page: '/', lang: 'en', test: true }), 400],
    ['corps trop gros', JSON.stringify({ v: 1, event: 'page_view', page: '/', lang: 'en', props: { step: 'x'.repeat(9000) } }), 413],
  ];
  for (const [label, body, expected] of cases) {
    const res = await handleTrack(req(body), CURRENT_ENV);
    check(`refuse : ${label}`, res.status === expected, `(status ${res.status}, attendu ${expected})`);
  }
}

/* --- 4. methode et type de contenu --- */
{
  const { db } = makeDb();
  CURRENT_ENV = { ...BASE_ENV, TELEMETRY_DB: db };
  const bad = await handleTrack(req(null, { __method: 'GET' }), CURRENT_ENV);
  check('refuse : methode non POST', bad.status === 405, `(status ${bad.status})`);
  const wrongType = await handleTrack(req(JSON.stringify({ v: 1, event: 'page_view', page: '/', lang: 'en' }), { 'content-type': 'text/plain' }), CURRENT_ENV);
  check('refuse : type de contenu non JSON', wrongType.status === 415, `(status ${wrongType.status})`);
}

/* --- 5. limitation de debit --- */
{
  const { db } = makeDb();
  CURRENT_ENV = { ...BASE_ENV, TELEMETRY_DB: db };
  let limited = 0;
  for (let i = 0; i < 70; i++) {
    const res = await handleTrack(req(JSON.stringify({ v: 1, event: 'page_view', page: '/', lang: 'en', props: { step: 'load' } })), CURRENT_ENV);
    if (res.status === 429) limited++;
  }
  check('la limitation de debit se declenche', limited > 0, `(429 : ${limited} fois)`);
  check('la limite est atteinte a 60/min', limited === 10, `(429 : ${limited} fois sur 70)`);
}

/* --- 6. stockage indisponible : reponse gracieuse --- */
{
  CURRENT_ENV = BASE_ENV; // pas de base : le site ne doit pas dependre de la collecte
  const res = await handleTrack(req(JSON.stringify({ v: 1, event: 'page_view', page: '/', lang: 'en' })), CURRENT_ENV);
  const r = await res.json();
  check('sans base, la reponse reste 202', res.status === 202, `(status ${res.status})`);
  check('sans base, stored=false', r.stored === false, `(corps ${JSON.stringify(r)})`);
}

/* --- 7. validation pure --- */
{
  check('validateEvent rejette un null', validateEvent(null) === null);
  check('validateEvent rejette un tableau', validateEvent([]) === null);
  const ok = validateEvent({ v: 1, event: 'planner_mode', page: '/', lang: 'en', props: { mode: 'exploration' } });
  check('validateEvent accepte un evenement valide', ok && ok.mode === 'exploration');
  check('validateEvent refuse une propriete non listee', validateEvent({ v: 1, event: 'cta_click', page: '/', lang: 'en', props: { email: 'a@b.c' } }) === null);
}

/* --- 7 bis. le contrat d'erreur separe corps illisible et contrat invalide --- */
{
  // Distinction operatoire, apprise par une sonde reelle : un corps dont les
  // guillemets ont ete arraches en route (artefact de shell) est illisible et
  // repond invalid_json — ce n'est PAS un evenement refuse. Un diagnostic qui
  // lit invalid_json comme un refus d'evenement se trompe de cause. Les deux
  // chemins sont donc verrouilles ici, et aucun n'ecrit en base.
  const { db, state } = makeDb();
  CURRENT_ENV = { ...BASE_ENV, TELEMETRY_DB: db };
  const before = state.inserts.length;

  const illisible = await handleTrack(req('{oops'), CURRENT_ENV);
  const rIllisible = await illisible.json();
  check('corps illisible -> 400 invalid_json',
    illisible.status === 400 && rIllisible.error === 'invalid_json',
    `(status ${illisible.status}, error ${rIllisible.error})`);

  // guillemets arraches : un JSON valide arrive en corps corrompu, la cause
  // est la sonde, pas l'evenement.
  const arraches = await handleTrack(req('{event:checkout_abandoned,step:buy_form}'), CURRENT_ENV);
  const rArraches = await arraches.json();
  check('guillemets arraches -> 400 invalid_json (pas un refus d evenement)',
    arraches.status === 400 && rArraches.error === 'invalid_json',
    `(status ${arraches.status}, error ${rArraches.error})`);

  // JSON lisible mais contrat incomplet (l'exemple exact de la sonde live) :
  // le Worker doit repondre invalid_event, jamais invalid_json.
  const incomplet = await handleTrack(req(JSON.stringify({ event: 'checkout_abandoned', step: 'buy_form' })), CURRENT_ENV);
  const rIncomplet = await incomplet.json();
  check('contrat incomplet -> 400 invalid_event',
    incomplet.status === 400 && rIncomplet.error === 'invalid_event',
    `(status ${incomplet.status}, error ${rIncomplet.error})`);

  // evenement hors liste fermee : invalide aussi, meme code d'erreur.
  const horsListe = await handleTrack(req(JSON.stringify({ v: 1, event: 'paiement_confirme', page: '/', lang: 'en' })), CURRENT_ENV);
  const rHorsListe = await horsListe.json();
  check('evenement hors liste -> 400 invalid_event',
    horsListe.status === 400 && rHorsListe.error === 'invalid_event',
    `(status ${horsListe.status}, error ${rHorsListe.error})`);

  check('aucun corps rejete n est ecrit en base', state.inserts.length === before,
    `(${state.inserts.length - before} insertions)`);
}

/* --- 8. journey_id + source : mesure du parcours commercial --- */
{
  const { db, state } = makeDb();
  CURRENT_ENV = { ...BASE_ENV, TELEMETRY_DB: db };

  // journey_id doit etre accepte et stocke meme quand props est absent,
  // nul ou vide (defaut historique : props || {} figeait la reference).
  const okJid = 'j_1761abcdef_0123456789';
  const cases = [
    ['props absent', undefined],
    ['props null', null],
    ['props vide', {}],
  ];
  for (const [label, props] of cases) {
    const before = state.inserts.length;
    const body = { v: 1, event: 'page_view', page: '/', lang: 'en' };
    if (props !== undefined) body.props = props;
    body.props = Object.assign({}, props, { journey_id: okJid });
    const res = await handleTrack(req(JSON.stringify(body)), CURRENT_ENV);
    const row = state.inserts[state.inserts.length - 1] || [];
    check(`journey_id accepte et stocke (${label})`,
      res.status === 202 && row[12] === okJid, `(status ${res.status}, jid ${row[12]})`);
  }

  // source : liste fermee, valeurs inconnues ramenees a "other".
  const srcCases = [
    ['google', 'google', 'google'],
    ['reddit', 'reddit', 'reddit'],
    ['absent', undefined, 'other'],
    ['inconnu', 'tiktok', 'other'],
    ['forge trop long', 'google'.repeat(20), 'other'],
    ['non chaine', 42, 'other'],
  ];
  for (const [label, value, expected] of srcCases) {
    const res = await handleTrack(req(JSON.stringify({
      v: 1, event: 'page_view', page: '/', lang: 'en',
      props: value === undefined ? { step: 'load' } : { step: 'load', source: value },
    })), CURRENT_ENV);
    const row = state.inserts[state.inserts.length - 1] || [];
    check(`source "${label}" -> ${expected}`, res.status === 202 && row[13] === expected, `(got ${row[13]})`);
  }

  // checkout_requested est une intention d'achat, pas une conversion :
  // il doit etre accepte et stocke, jamais compte comme une vente.
  const res = await handleTrack(req(JSON.stringify({
    v: 1, event: 'checkout_requested', page: '/', lang: 'en',
    props: { step: 'final-buy', journey_id: okJid, source: 'google' },
  })), CURRENT_ENV);
  const row = state.inserts[state.inserts.length - 1] || [];
  check('checkout_requested accepte et stocke (intention, pas conversion)',
    res.status === 202 && row[1] === 'checkout_requested' && row[12] === okJid,
    `(status ${res.status}, event ${row[1]})`);

  // checkout_abandoned est emis cote client (pagehide apres
  // checkout_requested / checkout_start) et doit etre accepte cote serveur.
  // Ce n'est jamais une conversion ; il mesure le desistement.
  const resAbandoned = await handleTrack(req(JSON.stringify({
    v: 1, event: 'checkout_abandoned', page: '/', lang: 'en',
    props: { step: 'buy_form', journey_id: okJid, source: 'google' },
  })), CURRENT_ENV);
  const rowAbandoned = state.inserts[state.inserts.length - 1] || [];
  check('checkout_abandoned accepte et stocke (abandon, pas conversion)',
    resAbandoned.status === 202 && rowAbandoned[1] === 'checkout_abandoned' && rowAbandoned[12] === okJid,
    `(status ${resAbandoned.status}, event ${rowAbandoned[1]})`);

  // un journey_id malforme est refuse (pas de fabrication).
  const bad = await handleTrack(req(JSON.stringify({
    v: 1, event: 'page_view', page: '/', lang: 'en', props: { journey_id: 'x'.repeat(80) },
  })), CURRENT_ENV);
  check('journey_id trop long refuse', bad.status === 400, `(status ${bad.status})`);
}

/* --- 9. tous les evenements emis par le site sont acceptes --------- */
{
  // Le site emis par assets/analytics.js : si l'un est refuse, le parcours
  // de vente devient invisible cote mesure.
  const emitted = {
    page_view: {}, journey_view: {}, cta_click: { cta: 'hero-buy' },
    planner_mode: { mode: 'equilibre' }, ownership_view: { years: 1 },
    checkout_start: {}, checkout_requested: {}, offer_view: {},
    demo_open: {}, checkout_error: {}, checkout_abandoned: {},
  };
  for (const [name, extra] of Object.entries(emitted)) {
    const ev = validateEvent({ v: 1, event: name, page: '/', lang: 'en', props: { step: 'load', ...extra } });
    check(`l evenement emis par le site est accepte : ${name}`, ev && ev.event === name);
  }
}

console.log(failures === 0 ? '\nTELEMETRIE : OK' : `\nTELEMETRIE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
