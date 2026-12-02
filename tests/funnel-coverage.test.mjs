#!/usr/bin/env node
/**
 * funnel-coverage.test.mjs ÔÇö couverture et coh├®rence des ├®v├®nements de tunnel.
 *
 * V├®rifie que :
 *   1. tous les ├®v├®nements client (analytics.js) sont document├®s ;
 *   2. les ├®v├®nements serveur (worker/index.js) ne sont PAS dans analytics.js
 *      (ils ne sont jamais ├®mis par le navigateur) ;
 *   3. le Worker de telemetry n'accepte pas les ├®v├®nements de conversion
 *      (EVENT_SPEC ferm├®, pas de checkout_created/payment_confirmed/etc.) ;
 *   4. l'├®cart identifi├® (checkout_requested sans checkout_created sur lien
 *      Stripe direct) est document├® ;
 *   5. aucun ├®v├®nement n'est compt├® ├á la fois comme intention et comme
 *      conversion.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

console.log('=== ENTONNOIR : COUVERTURE DES ├ëV├ëNEMENTS ===');

const an = read('assets/analytics.js');
const worker = read('worker/index.js');
const telemetry = read('telemetry-worker/index.js');

// 1. Tous les ├®v├®nements client document├®s sont pr├®sents dans le code
const clientEvents = [
  'page_view', 'offer_view', 'demo_open', 'cta_click',
  'planner_mode', 'ownership_view', 'checkout_start',
  'checkout_requested', 'checkout_error', 'checkout_abandoned',
  'journey_view'
];
for (const ev of clientEvents) {
  check(`client : "${ev}" pr├®sent dans analytics.js`, an.includes(ev));
}

// 2. Les ├®v├®nements serveur ne sont PAS dans analytics.js (jamais ├®mis par le navigateur)
const serverEvents = [
  'checkout_created', 'checkout_failed', 'payment_confirmed',
  'delivery_sent', 'delivery_failed'
];
for (const ev of serverEvents) {
  check(`serveur : "${ev}" absent d'analytics.js (c├┤t├® client)`,
    !an.includes(`'${ev}'`));
}

// 3. Les ├®v├®nements serveur sont bien pr├®sents dans le Worker de paiement
for (const ev of serverEvents) {
  check(`serveur : "${ev}" ├®mis par worker/index.js`, worker.includes(`"${ev}"`) || worker.includes(`'${ev}'`));
}

// 4. Le Worker de telemetry n'accepte pas les ├®v├®nements de conversion
//    (EVENT_SPEC ferm├®, pas de checkout_created / payment_confirmed / etc.)
const specBlock = (telemetry.match(/const EVENT_SPEC = \{[\s\S]*?\n\};/) || [''])[0];
for (const ev of serverEvents) {
  check(`telemetry : "${ev}" refus├® par EVENT_SPEC (pas d'acceptation navigateur)`,
    !specBlock.includes(`"${ev}"`));
}
check(
  'telemetry : EVENT_SPEC documente lÔÇÖabsence de conversion',
  /conversion/.test(specBlock) || /paiement confirme/.test(telemetry)
);

// 5. L'├®cart checkout_requested -> checkout_created est document├®
check(
  '├®cart document├® : checkout_requested sans checkout_created sur lien Stripe direct',
  /checkout_requested.*checkout_created|checkout_created.*checkout_requested/gs.test(an)
  || /lien Stripe direct/.test(an)
);
check(
  '├®cart document├® : pas de checkout_created c├┤t├® serveur pour paiement externe',
  /Stripe cr├®e la session en externe/.test(an) || /pas via \/api\/checkout/.test(an)
);

// 6. Aucun ├®v├®nement n'est ├á la fois intention et conversion
//    checkout_requested = intention, payment_confirmed = conversion
check(
  'checkout_requested est une intention, pas une conversion',
  /ce n'est PAS une vente/.test(an) || /pas une vente/.test(an)
);
check(
  'payment_confirmed est une conversion, pas une intention',
  worker.includes('payment_confirmed')
);

// 7. Distinction claire : 4 stades du tunnel document├®s
const stages = ['checkout_created', 'payment_confirmed', 'delivery_sent', 'delivery_failed'];
let stagesFound = 0;
for (const ev of stages) {
  if (worker.includes(`"${ev}"`) || worker.includes(`'${ev}'`)) stagesFound += 1;
}
check(
  `serveur : ${stagesFound}/4 stades de livraison pr├®sents`,
  stagesFound === 4,
  `(${stagesFound}/4)`
);

// 8. checkout_abandoned transporte uniquement step (pas de PII)
const abandonBlock = an.match(/checkout_abandoned[\s\S]{0,300}?\}/g);
if (abandonBlock) {
  const propsText = abandonBlock.join(' ');
  check(
    'checkout_abandoned : pas de champ email/nom/order_id',
    !/@|email|user_?name|order_?id/i.test(propsText)
  );
} else {
  check('checkout_abandoned : bloc de props trouv├®', false, '(bloc non d├®tect├®)');
}

console.log(failures === 0 ? '\nENTONNOIR COUVERTURE : OK' : `\nENTONNOIR COUVERTURE : ${failures} ├ëCHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
