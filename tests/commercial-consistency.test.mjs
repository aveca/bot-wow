#!/usr/bin/env node
/**
 * commercial-consistency.test.mjs — invariants de cohérence commerciale EN/FR.
 *
 * Modèle courant (mesuré sur /api/config en production, rapport opérationnel
 * 2026-12-02-monetization-unblocking-plan.md) :
 *   - deux offres payantes uniques : Planner 9,00 € et Studio 29,00 € ;
 *   - aucun prix fantôme de 20 €, aucun JSON-LD Product PreOrder ;
 *   - les liens Stripe LIVE vivent dans {locale}/buy.html, jamais sur l'accueil ;
 *   - l'ancien lien retiré 00wbJ3gHAdHEf78fF863K00 est interdit partout ;
 *   - les CTA de l'accueil visent ./buy.html (parcours en deux étapes).
 *
 * Ne modifie aucun prix, aucun checkout, aucun paiement, aucun secret.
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

console.log('=== COHERENCE COMMERCIALE EN/FR (modele Planner/Studio) ===');

const EN = read('index.html');
const FR = read('fr/index.html');
const FAQ_EN = read('faq.html');
const FAQ_FR = read('fr/faq.html');
const BUY_EN = read('buy.html');
const BUY_FR = read('fr/buy.html');

const PLANNER_LINK = 'buy.stripe.com/4gM4gB62W4749MO78C63K01';
const STUDIO_LINK = 'buy.stripe.com/eVqdRb8b4dHE6AC50u63K02';
const REMOVED_LINK = '00wbJ3gHAdHEf78fF863K00';
const HOMES = [['index.html', EN], ['fr/index.html', FR]];

/* 1. Les deux offres payantes sont annoncées avec leur prix réel. */
for (const [name, html] of HOMES) {
  check(`${name} : annonce Planner`, /Planner/.test(html));
  check(`${name} : annonce Studio`, /Studio/.test(html));
  check(`${name} : prix Planner 9,00 €`, html.includes('9,00 €'));
  check(`${name} : prix Studio 29,00 €`, html.includes('29,00 €'));
}

/* 2. Aucun prix fantôme de 20 €, aucun JSON-LD Product/PreOrder. */
for (const [name, html] of [...HOMES, ['faq.html', FAQ_EN], ['fr/faq.html', FAQ_FR]]) {
  check(`${name} : aucun prix 20 €`, !/20\s?€|€\s?20\b|20\.00/.test(html));
  check(`${name} : aucun JSON-LD Product`, !/"@type"\s*:\s*"Product"/.test(html));
  check(`${name} : aucune disponibilite PreOrder`, !html.includes('PreOrder'));
  check(`${name} : lien Stripe retire absent`, !html.includes(REMOVED_LINK));
}

/* 3. Les accueils gardent le parcours en deux étapes : CTA vers ./buy
   (URL réellement servie par Pages, sans extension). */
for (const [name, html] of HOMES) {
  check(`${name} : CTA Planner vers ./buy#planner`, html.includes('href="./buy#planner"'));
  check(`${name} : CTA Studio vers ./buy#studio`, html.includes('href="./buy#studio"'));
  check(`${name} : CTA nav/footer vers ./buy`, html.includes('href="./buy"'));
  check(`${name} : aucun lien Stripe en dur sur l'accueil`, !html.includes('buy.stripe.com/'));
  check(`${name} : ne charge pas payment-links.js`, !html.includes('payment-links.js'));
}

/* 4. Les pages d'achat portent les liens Stripe LIVE et les ancres. */
for (const [name, html] of [['buy.html', BUY_EN], ['fr/buy.html', BUY_FR]]) {
  check(`${name} : lien LIVE Planner`, html.includes(PLANNER_LINK));
  check(`${name} : lien LIVE Studio`, html.includes(STUDIO_LINK));
  check(`${name} : ancre #planner`, /id="planner"/.test(html));
  check(`${name} : ancre #studio`, /id="studio"/.test(html));
  check(`${name} : prix Planner 9,00 €`, html.includes('9,00 €'));
  check(`${name} : prix Studio 29,00 €`, html.includes('29,00 €'));
  check(`${name} : lien retire absent`, !html.includes(REMOVED_LINK));
}

/* 5. Les FAQ désavouent explicitement le remboursement automatique et
       renvoient à la politique publiée ; les accueils ne promettent rien. */
for (const [name, html] of HOMES) {
  check(`${name} : aucune promesse de remboursement automatique`,
    !/automatic refund|remboursement automatique/i.test(html));
}
check('faq.html : désaveu explicite du remboursement automatique',
  /does not promise an automatic refund/i.test(FAQ_EN));
check('fr/faq.html : désaveu explicite du remboursement automatique',
  /ne promet pas de remboursement automatique/i.test(FAQ_FR));

/* 6. Le remboursement reste régi par la politique publiée, contactable. */
for (const [name, html] of [['faq.html', FAQ_EN], ['fr/faq.html', FAQ_FR]]) {
  check(`${name} : politique de remboursement publiée référencée`,
    /refund policy|politique (publiée|de remboursement)/i.test(html));
  check(`${name} : support joignable`, html.includes('mailto:botwow@outlook.com'));
}

console.log(failures === 0 ? '\nCOHERENCE COMMERCIALE : OK' : `\nCOHERENCE COMMERCIALE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);