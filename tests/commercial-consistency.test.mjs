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

/* 7. Vérité produit EN/FR : les routes jumelles décrivent le même produit et
       le même état de disponibilité, sans formulation contradictoire. */
const ROUTE_PAIRS = [
  ['home', 'index.html', 'fr/index.html'],
  ['product', 'product.html', 'fr/product.html'],
  ['buy', 'buy.html', 'fr/buy.html'],
  ['faq', 'faq.html', 'fr/faq.html'],
];
const ROUTES = ROUTE_PAIRS.flatMap(([, en, fr]) => [en, fr]);
const pageOf = Object.fromEntries(ROUTE_PAIRS.flatMap(([, en, fr]) => [[en, read(en)], [fr, read(fr)]]));

/* 7a. Aucune route EN/FR ne promet une livraison automatique : le chemin
       opérationnel de production n'est pas prouvé, la FAQ annonce une
       vérification et aucune activation immédiate. */
for (const file of ROUTES) {
  check(`${file} : aucune promesse de livraison automatique`,
    !/sent automatically by email|envoy[ée]e automatiquement par e-mail/i.test(pageOf[file]));
}

/* 7b. Le carnet de prises n'est plus présenté comme futur : Studio le fournit
       déjà dans le navigateur. */
for (const file of ['index.html', 'fr/index.html']) {
  check(`${file} : carnet de prises décrit comme existant`,
    !/future catch notebook|futur carnet de prises/i.test(pageOf[file]));
}

/* 7c. Phrase FR grammaticale sur l'exclusion de l'automatisation. */
check('fr/index.html : exclusion de l’automatisation grammaticale',
  !/ne couvre l.automatisation/i.test(pageOf['fr/index.html']));

/* 7d. FAQ d'accueil FR : le lien des offres n'est pas présenté comme un e-mail. */
check('fr/index.html : lien des offres sans action e-mail',
  !/Voir les offres<\/a>\s*par e-mail/i.test(pageOf['fr/index.html']));

/* 7e. Chaque route annonce les deux offres, sans prix fantôme. */
for (const [, en, fr] of ROUTE_PAIRS) {
  for (const file of [en, fr]) {
    check(`${file} : offre Planner/Studio annoncée`,
      /Planner/.test(pageOf[file]) && /Studio/.test(pageOf[file]));
    check(`${file} : aucun prix 20 €`, !/20\s?€|€\s?20\b|20\.00/.test(pageOf[file]));
  }
}

/* 7f. Le statut de l'automatisation est le même des deux côtés : non proposée. */
for (const [file, re] of [
  ['index.html', /automation client is not for sale/i],
  ['fr/index.html', /client d.automatisation n.est pas en vente/i],
  ['buy.html', /not included/i],
  ['fr/buy.html', /n.est pas inclus/i],
]) {
  check(`${file} : automatisation non proposée`, re.test(pageOf[file]));
}

/* 7g. Les pages d'achat et produit ne garantissent aucun délai ; les FAQ ne
       promettent ni téléchargement ni activation immédiats. */
for (const file of ['buy.html', 'fr/buy.html', 'product.html', 'fr/product.html']) {
  check(`${file} : délai de livraison non garanti`,
    /No delivery delay is guaranteed|Aucun délai de livraison n.est garanti/i.test(pageOf[file]));
}
for (const file of ['faq.html', 'fr/faq.html']) {
  check(`${file} : aucune activation immédiate promise`,
    /not an immediate download or activated licence|no immediate download or activation is promised|n.est pas un téléchargement ni une activation immédiate|aucun téléchargement ni accès immédiat n.est promis/i.test(pageOf[file]));
}

/* 7h. Identité produit : aucune page fonctionnalités ne nomme l'ancien
       runtime « Fishing Assistant 1.2.0 » ; le produit actuel est le
       compagnon de planification dans le navigateur. */
for (const file of ['features.html', 'fr/features.html', 'de/features.html', 'es/features.html', 'it/features.html', 'pl/features.html', 'pt-br/features.html', 'ru/features.html']) {
  check(`${file} : pas d'identité produit héritée`, !/Fishing Assistant 1\.2\.0/.test(read(file)));
}

/* 7i. L'addon de notes gratuit est réellement servi (assets/addon/BotWowNotes,
       lié depuis l'accueil EN) : l'accueil ne peut pas nier tout addon, il
       borne la promesse à la non-automatisation. */
for (const file of ['index.html', 'fr/index.html']) {
  check(`${file} : pas de négation globale des addons`,
    !/No addon is offered today|Aucun addon n.est proposé aujourd.hui/i.test(pageOf[file]));
  check(`${file} : addon borné à la non-automatisation`,
    /No addon that automates the game is offered today|Aucun addon qui automatise le jeu n.est proposé aujourd.hui/i.test(pageOf[file]));
}

/* 7j. La même vérité de livraison vaut pour les huit locales : aucune page
       d'achat ou produit ne promet une remise automatique de la clé. Le délai
       n'est pas garanti et la vérification serveur reste décrite. */
const KEY_DELIVERY_CLAIMS = [
  ['buy.html', /sent automatically by email/i],
  ['fr/buy.html', /envoy[ée]e automatiquement par e-mail/i],
  ['de/buy.html', /automatisch per E-Mail gesendet/i],
  ['es/buy.html', /enviada automáticamente por e-mail/i],
  ['it/buy.html', /inviata automaticamente via e-mail/i],
  ['pl/buy.html', /wysłany automatycznie e-mailem/i],
  ['pt-br/buy.html', /enviada automaticamente por e-mail/i],
  ['ru/buy.html', /автоматически отправ(ляется|ится) по e-mail/i],
  ['product.html', /sent automatically by email/i],
  ['fr/product.html', /envoy[ée]e automatiquement par e-mail/i],
  ['de/product.html', /automatisch per E-Mail gesendet/i],
  ['es/product.html', /enviada automáticamente por e-mail/i],
  ['it/product.html', /inviata automaticamente via e-mail/i],
  ['pl/product.html', /wysłany automatycznie e-mailem/i],
  ['pt-br/product.html', /enviada automaticamente por e-mail/i],
  ['ru/product.html', /автоматически отправ(ляется|ится) по e-mail/i],
];
for (const [file, re] of KEY_DELIVERY_CLAIMS) {
  check(`${file} : aucune promesse de livraison automatique`, !re.test(read(file)));
}

/* 7k. Parité de l'échelle d'offres sur les huit pages d'achat : mêmes paliers
       (4 / 12 / 40 spots) et mêmes prix (9,00 € / 29,00 €), sans prix fantôme. */
for (const file of ['buy.html', 'fr/buy.html', 'de/buy.html', 'es/buy.html', 'it/buy.html', 'pl/buy.html', 'pt-br/buy.html', 'ru/buy.html']) {
  const html = read(file);
  const scale = html.match(/id="tier-scale"[^>]*>([\s\S]*?)<\/p>/);
  check(`${file} : echelle d'offres presente`, Boolean(scale));
  if (scale) {
    const text = scale[1].replace(/<[^>]+>/g, ' ');
    check(`${file} : paliers 4/12/40 spots`, /\b4\b/.test(text) && /\b12\b/.test(text) && /\b40\b/.test(text));
    check(`${file} : prix 9,00 € / 29,00 €`, text.includes('9,00 €') && text.includes('29,00 €'));
    check(`${file} : aucun prix 20 € dans l'echelle`, !/20\s?€/.test(text));
  }
}

console.log(failures === 0 ? '\nCOHERENCE COMMERCIALE : OK' : `\nCOHERENCE COMMERCIALE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);