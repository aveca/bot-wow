#!/usr/bin/env node
/**
 * telemetry-checkout-abandoned-contract.test.mjs
 *
 * Contrat de l evenement `checkout_abandoned` (mission issue #271).
 *
 * Ce test est executable SANS reseau et SANS depoiement : il importe le
 * collecteur (`telemetry-worker/index.js`) avec une base D1 simulee, et il
 * execute le client (`assets/analytics.js`) dans un sandbox DOM minimal.
 * Aucune requete vers la production, aucune ecriture reelle.
 *
 * Ce qu il verrouille :
 *
 * A. CONTRAT SERVEUR (ce que le Worker deploye DOIT accepter / refuser)
 *    1. evenement valide : accepte (202), stocke, bonne colonnes ;
 *    2. evenement incomplet (props absent ou nul) : accepte, step "unknown" ;
 *    3. step hors format : REFUSE (400), rien n est ecrit ;
 *    4. evenement inconnu : REFUSE ;
 *    5. evenement de conversion envoye par le navigateur
 *       (payment_confirmed, payment_failed, checkout_created, delivery_sent) :
 *       REFUSE — une conversion reelle n est ecrite que par le Worker de
 *       paiement apres webhook, jamais depuis le navigateur ;
 *    6. champs personnels (email, nom, order_id) : liste fermee, il sont
 *       ignores, aucune valeur n est stockee ;
 *    7. charge malformee : JSON invalide, tableau, version, page, langue ;
 *    8. methode et type de contenu ;
 *    9. la deduplication est CLIENT : le collecteur stocke deux POST
 *       identiques (aucune contrainte d unicite en base) — c est le client
 *       qui doit n emettre qu une fois.
 *
 * B. CONTRAT CLIENT (le mini-test d entonnoir)
 *    1. ABANDON : checkout_requested puis pagehide -> UN seul
 *       checkout_abandoned, avec l etape du CTA ;
 *    2. FERMETURE NORMALE : aucune intention d achat -> aucun abandon ;
 *    3. DOUBLE SORTIE : un second pagehide ne reemet pas l abandon ;
 *    4. CHANGEMENT D ONGLET : seules les sorties de page (pagehide)
 *       declenchent l abandon — le client n ecoute pas visibilitychange ;
 *    5. PAIEMENT REEL : le client ne peut pas savoir si le paiement est
 *       confirme ; l evenement de conversion est refuse par le collecteur,
 *       donc un paiement confirme ne se confond jamais avec un abandon ;
 *    6. UNE SEULE EMISSION par evenement : le tampon est vide apres l envoi
 *       immediat, le flush de sortie ne renvoie pas la session (sinon le
 *       tunnel serait compte deux fois).
 */
import { handleTrack, validateEvent } from '../telemetry-worker/index.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

/* ---------- D1 simule : memorise les INSERT et le compteur de debit ---- */
function makeDb() {
  const state = { inserts: [], rl: new Map() };
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async run() {
              if (/INSERT INTO rl/i.test(sql)) {
                const key = args[0] + '|' + args[1];
                state.rl.set(key, (state.rl.get(key) || 0) + 1);
              }
              if (/INSERT INTO events/i.test(sql)) state.inserts.push(args);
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

const ENV = { TELEMETRY_DB: null, TELEMETRY_SALT: 'sel-de-test' };
function req(body, headers = {}) {
  const h = new Headers({ 'content-type': 'application/json', ...headers });
  return new Request('https://bot-wow.com/api/track', {
    method: headers.__method || 'POST',
    headers: h,
    body: headers.__method === 'GET' ? undefined : body,
  });
}

/* Colonnes de la table events : ts, event, page, lang, cta, mode, years,
   step, ref, test, ip_hash, ua, journey_id, source. */
const COL = { event: 1, page: 2, lang: 3, cta: 4, mode: 5, years: 6, step: 7, ref: 8, test: 9, jid: 12, source: 13 };

console.log('=== CONTRAT checkout_abandoned : collecteur + client ===');

/* =====================================================================
   A. CONTRAT SERVEUR
   ===================================================================== */
console.log('--- A. collecteur (Worker, sans reseau) ---');

/* A1. evenement valide : accepte et stocke aux bonnes colonnes. */
{
  const { db, state } = makeDb();
  const env = { ...ENV, TELEMETRY_DB: db };
  const res = await handleTrack(req(JSON.stringify({
    v: 1, event: 'checkout_abandoned', page: '/buy.html', lang: 'fr',
    props: { step: 'planner-buy', journey_id: 'j_1761abcdef_0123456789', source: 'google' },
  })), env);
  const row = state.inserts[0] || [];
  check('abandon valide : reponse 202', res.status === 202, `(${res.status})`);
  check('abandon valide : une seule ligne ecrite', state.inserts.length === 1, `(${state.inserts.length})`);
  check('abandon valide : evenement stocke', row[COL.event] === 'checkout_abandoned', `(${row[COL.event]})`);
  check('abandon valide : page stockee', row[COL.page] === '/buy.html', `(${row[COL.page]})`);
  check('abandon valide : langue stockee', row[COL.lang] === 'fr', `(${row[COL.lang]})`);
  check('abandon valide : etape du CTA stockee', row[COL.step] === 'planner-buy', `(${row[COL.step]})`);
  check('abandon valide : pas de CTA (liste fermee)', row[COL.cta] === null, `(${row[COL.cta]})`);
  check('abandon valide : pas de mode', row[COL.mode] === null, `(${row[COL.mode]})`);
  check('abandon valide : pas d horizon', row[COL.years] === null, `(${row[COL.years]})`);
  check('abandon valide : pas de reference de test', row[COL.ref] === null, `(${row[COL.ref]})`);
  check('abandon valide : test=0 (ce n est pas un evenement de test)', row[COL.test] === 0, `(${row[COL.test]})`);
  check('abandon valide : parcours anonyme stocke', row[COL.jid] === 'j_1761abcdef_0123456789', `(${row[COL.jid]})`);
  check('abandon valide : provenance stockee', row[COL.source] === 'google', `(${row[COL.source]})`);
  check('abandon valide : aucun email dans la ligne',
    !JSON.stringify(row).includes('@'), `(${JSON.stringify(row)})`);
}

/* A2. evenement incomplet : accepte, etape ramenee a "unknown". */
{
  const { db, state } = makeDb();
  const env = { ...ENV, TELEMETRY_DB: db };
  for (const [label, body] of [
    ['props absent', { v: 1, event: 'checkout_abandoned', page: '/buy.html', lang: 'en' }],
    ['props nul', { v: 1, event: 'checkout_abandoned', page: '/buy.html', lang: 'en', props: null }],
    ['props vide', { v: 1, event: 'checkout_abandoned', page: '/buy.html', lang: 'en', props: {} }],
  ]) {
    const before = state.inserts.length;
    const res = await handleTrack(req(JSON.stringify(body)), env);
    const row = state.inserts[state.inserts.length - 1] || [];
    check(`abandon incomplet (${label}) : accepte 202`, res.status === 202, `(${res.status})`);
    check(`abandon incomplet (${label}) : stocke avec step=unknown`,
      state.inserts.length === before + 1 && row[COL.step] === 'unknown', `(${row[COL.step]})`);
  }
}

/* A3. etape hors format : refus, aucune ecriture. */
{
  const { db, state } = makeDb();
  const env = { ...ENV, TELEMETRY_DB: db };
  const cases = [
    ['caracteres interdits', 'BUY FORM!'],
    ['trop longue', 'x'.repeat(33)],
    ['type non chaine', 42],
    ['texte libre', 'abandon du client jean.dupont@example.com'],
  ];
  for (const [label, step] of cases) {
    const before = state.inserts.length;
    const res = await handleTrack(req(JSON.stringify({
      v: 1, event: 'checkout_abandoned', page: '/buy.html', lang: 'en', props: { step },
    })), env);
    check(`abandon : etape invalide refusee (${label})`,
      res.status === 400 && state.inserts.length === before, `(${res.status}, ${state.inserts.length - before} ligne(s))`);
  }
}

/* A4. evenement inconnu : refus. */
{
  const { db, state } = makeDb();
  const env = { ...ENV, TELEMETRY_DB: db };
  for (const ev of ['checkout_converted', 'sale', 'abandon', 'CHECKOUT_ABANDONED', 'checkout-abandoned']) {
    const before = state.inserts.length;
    const res = await handleTrack(req(JSON.stringify({
      v: 1, event: ev, page: '/buy.html', lang: 'en', props: { step: 'planner-buy' },
    })), env);
    check(`evenement inconnu refuse : ${ev}`,
      res.status === 400 && state.inserts.length === before, `(${res.status})`);
  }
}

/* A5. conversion envoyee par le navigateur : REFUSEE.
   Une conversion reelle (paiement confirme) n est ecrite que par le Worker
   de paiement apres verification du webhook. Si le navigateur pouvait
   ecrire ces evenements, un abandon pourrait etre presente comme une vente. */
{
  const { db, state } = makeDb();
  const env = { ...ENV, TELEMETRY_DB: db };
  for (const ev of ['payment_confirmed', 'payment_failed', 'checkout_created', 'checkout_failed', 'delivery_sent', 'delivery_failed', 'license_created']) {
    const before = state.inserts.length;
    const res = await handleTrack(req(JSON.stringify({
      v: 1, event: ev, page: '/buy.html', lang: 'en', props: { step: 'planner-buy' },
    })), env);
    check(`conversion refusee depuis le navigateur : ${ev}`,
      res.status === 400 && state.inserts.length === before, `(${res.status})`);
  }
}

/* A6. champs personnels : liste fermee, valeurs ignorees, rien de stocke. */
{
  const { db, state } = makeDb();
  const env = { ...ENV, TELEMETRY_DB: db };
  const pii = { email: 'jean.dupont@example.com', name: 'Jean Dupont', order_id: 'ord_1Sxxxxxxxx', phone: '+33612345678' };
  const res = await handleTrack(req(JSON.stringify({
    v: 1, event: 'checkout_abandoned', page: '/buy.html', lang: 'en',
    props: { step: 'planner-buy', ...pii },
  })), env);
  const row = state.inserts[0] || [];
  const serialized = JSON.stringify(row);
  check('abandon avec champs personnels : accepte 202', res.status === 202, `(${res.status})`);
  check('abandon avec champs personnels : rien de personnel stocke',
    !serialized.includes('jean.dupont') && !serialized.includes('Jean Dupont')
    && !serialized.includes('ord_1Sxxxxxxxx') && !serialized.includes('+33612345678'),
    `(${serialized})`);
  check('abandon avec champs personnels :etape conservee', row[COL.step] === 'planner-buy', `(${row[COL.step]})`);
  check('abandon avec champs personnels : CTA non ajoute', row[COL.cta] === null, `(${row[COL.cta]})`);
}

/* A7. charge malformee : refus (validation pure, sans ecriture). */
{
  const { db, state } = makeDb();
  const env = { ...ENV, TELEMETRY_DB: db };
  const before = state.inserts.length;
  const cases = [
    ['JSON invalide', '{pas du json'],
    ['tableau', JSON.stringify([{ v: 1, event: 'checkout_abandoned', page: '/', lang: 'en' }])],
    ['chaine', '"checkout_abandoned"'],
    ['nul', 'null'],
    ['version inconnue', JSON.stringify({ v: 2, event: 'checkout_abandoned', page: '/', lang: 'en' })],
    ['page absente', JSON.stringify({ v: 1, event: 'checkout_abandoned', lang: 'en' })],
    ['page hors format', JSON.stringify({ v: 1, event: 'checkout_abandoned', page: 'javascript:alert(1)', lang: 'en' })],
    ['langue inconnue', JSON.stringify({ v: 1, event: 'checkout_abandoned', page: '/buy.html', lang: 'xx' })],
  ];
  for (const [label, body] of cases) {
    const res = await handleTrack(req(body), env);
    check(`charge malformee refusee : ${label}`, res.status === 400, `(${res.status})`);
  }
  check('charge malformee : aucune ligne ecrite', state.inserts.length === before, `(${state.inserts.length})`);
}

/* A8. methode et type de contenu. */
{
  const { db } = makeDb();
  const env = { ...ENV, TELEMETRY_DB: db };
  const bad = await handleTrack(req(null, { __method: 'GET' }), env);
  check('methode non POST refusee', bad.status === 405, `(${bad.status})`);
  const wrongType = await handleTrack(req(JSON.stringify({ v: 1, event: 'checkout_abandoned', page: '/buy.html', lang: 'en' }), { 'content-type': 'text/plain' }), env);
  check('type de contenu non JSON refuse', wrongType.status === 415, `(${wrongType.status})`);
}

/* A9. la deduplication est CLIENT : deux POST identiques sont deux lignes.
   Le collecteur n a aucune contrainte d unicite : c est au client de n
   emettre qu une fois (partie B). */
{
  const { db, state } = makeDb();
  const env = { ...ENV, TELEMETRY_DB: db };
  const body = JSON.stringify({ v: 1, event: 'checkout_abandoned', page: '/buy.html', lang: 'en', props: { step: 'planner-buy' } });
  await handleTrack(req(body), env);
  await handleTrack(req(body), env);
  check('deux POST identiques : deux lignes (dedup client, pas serveur)',
    state.inserts.length === 2 && state.inserts.every((r) => r[COL.event] === 'checkout_abandoned'),
    `(${state.inserts.length} lignes)`);
}

/* A10. la limitation de debit s applique aussi a l abandon. */
{
  const { db } = makeDb();
  const env = { ...ENV, TELEMETRY_DB: db };
  let limited = 0;
  for (let i = 0; i < 65; i++) {
    const res = await handleTrack(req(JSON.stringify({
      v: 1, event: 'checkout_abandoned', page: '/buy.html', lang: 'en', props: { step: 'planner-buy' },
    })), env);
    if (res.status === 429) limited++;
  }
  check('limitation de debit : abandon limite comme les autres evenements',
    limited === 5, `(429 : ${limited} sur 65)`);
}

/* =====================================================================
   B. CONTRAT CLIENT — mini-test d entonnoir
   ===================================================================== */
console.log('--- B. client analytics.js (sandbox DOM) ---');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const an = fs.readFileSync(path.join(REPO, 'assets', 'analytics.js'), 'utf8');

/* Sandbox minimal : memes entrees que funnel-abandonment.test.mjs, plus
   l enregistrement de TOUS les ecouteurs de fenetre (pour prouver que le
   changement d onglet n est pas ecoute). */
function makeSandbox() {
  const sent = [];
  const store = new Map();
  const sessionStorage = {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, v); },
  };
  const winListeners = {};
  const docListeners = {};
  const win = {
    BOTWOW_TRACK_ENDPOINT: '/api/track',
    doNotTrack: '0',
    addEventListener(type, handler) { (winListeners[type] = winListeners[type] || []).push(handler); },
  };
  const document = {
    documentElement: { lang: 'fr' },
    readyState: 'complete',
    referrer: 'https://www.google.com/',
    addEventListener(type, handler) { (docListeners[type] = docListeners[type] || []).push(handler); },
    querySelector() { return null; },
  };
  const navigator = {
    doNotTrack: '0',
    sendBeacon(_url, blob) { sent.push(blob.text()); return true; },
  };
  function FakeBlob(parts) { this.parts = parts; }
  FakeBlob.prototype.text = function () { return this.parts.join(''); };
  const location = { search: '', pathname: '/buy.html', hostname: 'bot-wow.com' };
  runInNewContext(an, {
    window: win, document, navigator, location, sessionStorage,
    Blob: FakeBlob, Date, Math, JSON, Object, String, Number, RegExp, console,
  });
  return { win, sent, winListeners, docListeners };
}
const fire = (listeners, type) => { for (const h of (listeners[type] || [])) h({}); };
const bodies = (sent) => sent.map((b) => JSON.parse(b));
const events = (sent) => bodies(sent).map((p) => p.event);

/* B1. ABANDON : intention d achat puis sortie de page. */
{
  const { win, sent, winListeners } = makeSandbox();
  win.botwowTrack('checkout_requested', { step: 'planner-buy' });
  fire(winListeners, 'pagehide');
  const evs = events(sent);
  const abandons = bodies(sent).filter((p) => p.event === 'checkout_abandoned');
  check('abandon : checkout_requested emis', evs.includes('checkout_requested'), `(${evs.join(', ')})`);
  check('abandon : UN seul checkout_abandoned emis',
    abandons.length === 1, `(${abandons.length} : ${evs.join(', ')})`);
  check('abandon : l abandon porte l etape du CTA',
    abandons[0] && abandons[0].props.step === 'planner-buy',
    `(${abandons[0] ? abandons[0].props.step : 'aucun'})`);
  check('abandon : l abandon vient APRES la demande',
    evs.indexOf('checkout_abandoned') > evs.indexOf('checkout_requested'), `(${evs.join(', ')})`);
  const props = abandons[0] ? Object.keys(abandons[0].props).sort() : [];
  check('abandon : seules les proprietes autorisees (step, parcours, provenance)',
    JSON.stringify(props) === JSON.stringify(['journey_id', 'source', 'step']), `(${props.join(', ')})`);
  check('abandon : aucune donnee personnelle dans la charge',
    !sent.join('').includes('@'), '');
  check('abandon : version de schema 1', abandons[0] && abandons[0].v === 1, `(${abandons[0] ? abandons[0].v : 'aucun'})`);
}

/* B2. FERMETURE NORMALE : aucune intention d achat -> aucun abandon. */
{
  const { win, sent, winListeners } = makeSandbox();
  win.botwowTrack('cta_click', { cta: 'hero-buy', step: 'hero' });
  fire(winListeners, 'pagehide');
  check('fermeture normale : aucun checkout_abandoned',
    !events(sent).includes('checkout_abandoned'), `(${events(sent).join(', ')})`);
}

/* B3. DOUBLE SORTIE : le second pagehide ne reemet pas l abandon. */
{
  const { win, sent, winListeners } = makeSandbox();
  win.botwowTrack('checkout_start', { step: 'buy_form' });
  fire(winListeners, 'pagehide');
  fire(winListeners, 'pagehide');
  const abandons = events(sent).filter((e) => e === 'checkout_abandoned');
  check('double sortie : un seul abandon au total',
    abandons.length === 1, `(${abandons.length} : ${events(sent).join(', ')})`);
}

/* B4. CHANGEMENT D ONGLET : seules les sorties de page declenchent l abandon.
   Le client n ecoute pas visibilitychange : un changement d onglet n est
   donc pas compte comme un abandon (ecart connu : sur mobile, certains
   navigateurs emettent pagehide en changement d onglet — l abandon peut
   alors surcompter ; seul l evenement serveur payment_confirmed distingue
   un paiement reel d un abandon). */
{
  const { sent, winListeners } = makeSandbox();
  const types = Object.keys(winListeners).sort();
  check('changement d onglet : seul pagehide est ecoute',
    JSON.stringify(types) === JSON.stringify(['pagehide']), `(${types.join(', ')})`);
  check('changement d onglet : aucun evenement emis sans sortie de page',
    events(sent).length === 1 && events(sent)[0] === 'page_view', `(${events(sent).join(', ')})`);
}

/* B5. PAIEMENT REEL : le client ne peut pas le savoir ; le collecteur refuse
   l evenement de conversion venu du navigateur. Un paiement confirme est
   donc TOUJOURS un evenement serveur, jamais un evenement de parcours. */
{
  const { win, sent, winListeners } = makeSandbox();
  win.botwowTrack('checkout_requested', { step: 'planner-buy' });
  fire(winListeners, 'pagehide');
  const clientEvents = events(sent);
  const okJid = 'j_1761abcdef_0123456789';
  for (const ev of ['payment_confirmed', 'delivery_sent']) {
    check(`paiement reel : le collecteur refuse ${ev} (evenement serveur uniquement)`,
      validateEvent({ v: 1, event: ev, page: '/buy.html', lang: 'fr', props: { step: 'planner-buy', journey_id: okJid } }) === null);
  }
  check('paiement reel : le parcours client ne contient que des evenements de mesure',
    clientEvents.every((e) => ['page_view', 'checkout_requested', 'checkout_abandoned'].includes(e)),
    `(${clientEvents.join(', ')})`);
}

/* B6. UNE SEULE EMISSION par evenement : le flush de sortie ne renvoie pas
   la session entiere (sinon chaque evenement serait stocke deux fois). */
{
  const { win, sent, winListeners } = makeSandbox();
  win.botwowTrack('offer_view', { step: 'pricing' });
  win.botwowTrack('checkout_requested', { step: 'planner-buy' });
  fire(winListeners, 'pagehide');
  const evs = events(sent);
  const counts = {};
  for (const e of evs) counts[e] = (counts[e] || 0) + 1;
  check('une seule emission : aucun evenement compte deux fois',
    Object.values(counts).every((n) => n === 1), `(${evs.join(', ')})`);
  check('une seule emission : la session complete est presente',
    ['page_view', 'offer_view', 'checkout_requested', 'checkout_abandoned'].every((e) => evs.includes(e)),
    `(${evs.join(', ')})`);
}

console.log(failures === 0 ? '\nCONTRAT ABANDON : OK' : `\nCONTRAT ABANDON : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);