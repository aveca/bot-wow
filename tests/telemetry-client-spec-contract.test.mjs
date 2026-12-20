#!/usr/bin/env node
/**
 * telemetry-client-spec-contract.test.mjs — contrat client <-> Worker
 * /api/track (cycle S2 du plan CEO, 2026-12-20).
 *
 * CAUSE PROUVEE des 400 /api/track du parcours mobile (2026-12-19, x3) :
 * sondes marquees test le 2026-12-20 sur bot-wow.com/api/track —
 * page_view, checkout_abandoned, demo_cta_view/click, payment_return,
 * paywall_blocked, plan_selected, offer_view, cta_click -> 202 ;
 * demo_quest -> 400 invalid_event. L'evenement demo_quest a ete ajoute
 * cote client ET dans EVENT_SPEC le 2026-12-16 (a91bf398), mais le
 * Worker botwow-telemetry en production est anterieur : son deploiement
 * est un gate humain (agents/blockers.md B-telemetry-deploy, AGENTS.md
 * regle 5). Le code du repo est donc correct ; seule la publication du
 * Worker manque (plan : reports/operations/
 * 2026-12-20-telemetry-demo-quest-publication-plan.md).
 *
 * CE QUE CE TEST VERROUILLE (anti-recurrence cote code) :
 *   1. tout evenement emis par le client (assets/*.js, companion.html,
 *      attributs data-track des pages) existe dans EVENT_SPEC du Worker ;
 *   2. un payload canonique de chaque evenement emis est accepte par
 *      validateEvent (le contrat que le Worker deploye devra servir) ;
 *   3. demo_quest explicitement : les 5 quetes reelles de la demo
 *      (cast|spotter|explorer|full|collector) sont acceptees.
 * Il ne prouve PAS le deploiement : apres publication du Worker, la
 * sonde test demo_quest doit passer de 400 a 202 (voir plan).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateEvent } from '../telemetry-worker/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}

console.log('=== CONTRAT CLIENT <-> /api/track (EVENT_SPEC) ===');

// 1. Evenements emis par le client : appels track/botwowTrack litteraux
//    dans assets/*.js + companion.html, et valeurs data-track des pages.
const emitted = new Set();
const scan = (text) => {
  for (const m of text.matchAll(/(?:botwowTrack|track)\(\s*['"]([a-z_]+)['"]/g)) emitted.add(m[1]);
  for (const m of text.matchAll(/data-track="([a-z_]+)"/g)) emitted.add(m[1]);
};
for (const f of fs.readdirSync(path.join(REPO, 'assets')).filter((f) => f.endsWith('.js'))) {
  scan(read(path.join('assets', f)));
}
scan(read('companion.html'));
for (const f of ['index.html', 'demo.html', 'buy.html', 'compare.html', 'faq.html', 'fr/index.html', 'fr/demo.html']) {
  scan(read(f));
}
check('inventaire des evenements emis non vide', emitted.size >= 15, `(${emitted.size})`);
check('demo_quest est bien emis par le client (assets/demo.js)', emitted.has('demo_quest'));

// 2. EVENT_SPEC du Worker : cles de la liste fermee.
const telemetry = read('telemetry-worker/index.js');
const specBlock = (telemetry.match(/const EVENT_SPEC = \{[\s\S]*?\n\};/) || [''])[0];
const specKeys = new Set([...specBlock.matchAll(/^\s{2}([a-z_]+):/gm)].map((m) => m[1]));
check('EVENT_SPEC parse (cles trouvees)', specKeys.size >= 15, `(${specKeys.size})`);

for (const ev of [...emitted].sort()) {
  check(`client -> spec : "${ev}" accepte par EVENT_SPEC`, specKeys.has(ev));
}

// 3. Payload canonique par evenement emis, accepte par validateEvent.
//    Props minimales reelles par famille (miroir des emetteurs).
const CANONICAL_PROPS = {
  cta_click: { cta: 'hero-demo', step: 'hero' },
  planner_mode: { mode: 'equilibre' },
  ownership_view: { years: 3 },
  payment_return: { step: 'success', ref: 'sid_none' },
};
for (const ev of [...emitted].sort()) {
  const props = { step: 'load', journey_id: 'j_contract_test', source: 'direct', ...(CANONICAL_PROPS[ev] || {}) };
  if (ev === 'planner_mode' || ev === 'ownership_view') delete props.step;
  const row = validateEvent({ v: 1, event: ev, page: '/demo', lang: 'en', props });
  check(`validateEvent accepte le payload canonique "${ev}"`, row !== null && row.event === ev);
}

// 4. demo_quest : les 5 quetes reelles de la demo.
for (const quest of ['cast', 'spotter', 'explorer', 'full', 'collector']) {
  const row = validateEvent({
    v: 1, event: 'demo_quest', page: '/demo', lang: 'en',
    props: { step: quest, journey_id: 'j_contract_test', source: 'direct' },
  });
  check(`demo_quest step="${quest}" accepte par le contrat du repo`, row !== null && row.step === quest);
}

if (failures) {
  console.error(`\n${failures} echec(s)`);
  process.exit(1);
}
console.log('\nCONTRAT CLIENT <-> /api/track : OK');
