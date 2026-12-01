#!/usr/bin/env node
/**
 * commercial-consistency.test.mjs — invariants de cohérence commerciale EN/FR.
 *
 * Verrouille les corrections commerciales sur les pages d'accueil :
 *  1. le lien nav vers buy.html porte le libellé "Réservation bêta" (pas "Buy"/"Acheter"),
 *     identique aux autres CTA vers buy.html ;
 *  2. la FAQ Remboursements ne conditionne PAS le remboursement à une "licence activée" :
 *     il s'agit d'une réservation bêta remboursable, sans licence activée, sans
 *     téléchargement immédiat promis ;
 *  3. le prix 20 € / €20 est affiché de manière cohérente sur les deux langues.
 *
 * Aucune écriture disque, aucun appel réseau.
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

console.log('=== COHERENCE COMMERCIALE EN/FR (non-regression) ===');

const EN = read('index.html');
const FR = read('fr/index.html');
const FAQ_EN = read('faq.html');
const FAQ_FR = read('fr/faq.html');

// 1. Lien nav vers buy.html : libellé honnête (offres Planner/Studio), identique EN/FR.
//    Ancien libellé « Reserve beta — €20 » : obsolète depuis le passage aux prix
//    9,00 € / 29,00 € prouvés côté Stripe (audit #247).
check('index.html : nav buy.html = "See Planner & Studio"',
  /<a[^>]*href="\.\/buy\.html"[^>]*data-cta-id="nav-buy"[^>]*>See Planner &(?:amp;)? Studio<\/a>/.test(EN));
check('fr/index.html : nav buy.html = "Voir les offres"',
  /<a[^>]*href="\.\/buy\.html"[^>]*data-cta-id="nav-buy"[^>]*>Voir les offres<\/a>/.test(FR));

// 2. Pas de libellé générique "Buy"/"Acheter" sur le lien nav buy.html
check('index.html : pas de "Buy" générique sur nav buy.html', !/<a[^>]*href="\.\/buy\.html"[^>]*>Buy\s*<\/a>/.test(EN));
check('fr/index.html : pas de "Acheter" générique sur nav buy.html', !/<a[^>]*href="\.\/buy\.html"[^>]*>Acheter\s*<\/a>/.test(FR));

// 3. FAQ Remboursement (section visible) : pas de condition "licence activée"
//    L'ancien libellé conditionnait le remboursement à "licence non activée" : faux.
check('index.html : FAQ remboursement sans condition "licence activée"',
  !/licence has not been activated|if the licence has not been activated/.test(EN));
check('fr/index.html : FAQ remboursement sans condition "licence activée"',
  !/licence n.a pas été activée|si la licence n.a pas été activée/.test(FR));

// 4. FAQ Remboursement : la page renvoie à la politique publiée et ne conditionne
//    PAS le remboursement à une licence activée (assertion inchangée : non vacuous).
//    L'ancienne assertion « fully refunded » était devenue une affirmation de
//    remboursement que la politique publiée ne garantit pas texte pour texte.
check('index.html : FAQ remboursement renvoie à la politique publiée',
  /href="\.\/legal\/refund\.html"/.test(EN));
check('fr/index.html : FAQ remboursement renvoie à la politique publiée',
  /href="\.\.\/legal\/fr\/refund\.html"/.test(FR));

// 4b. Ne pas promettre une annulation avant livraison absente de la politique publiée.
check('English homepage and FAQ do not promise pre-delivery cancellation',
  !/request cancellation before delivery|cancel before delivery/i.test(EN + FAQ_EN));
check('French homepage and FAQ do not promise pre-delivery cancellation',
  !/demander l[’']annulation avant livraison/i.test(FR + FAQ_FR));

// 5. Prix réels 9,00 € / 29,00 € présents de manière cohérente (ancien « €20 » obsolète)
check('index.html : prix 9,00 € et 29,00 € presents',
  /9,00\s*€/.test(EN) && /29,00\s*€/.test(EN));
check('fr/index.html : prix 9,00 € et 29,00 € presents',
  /9,00\s*€/.test(FR) && /29,00\s*€/.test(FR));

// 6. JSON-LD : pas de promesse de livraison automatique non vérifiée, et mention
//    explicite que l'accès n'est pas immédiat. L'ancienne assertion vérifiait la
//    présence d'une négation textuelle ; elle est remplacée par une assertion
//    discriminante (une promesse « emailed after payment is confirmed » échoue).
check('index.html : JSON-LD sans promesse de clé après paiement confirmé',
  !/"text":"[^"]*key is emailed[^"]*confirmed/i.test(EN));
check('fr/index.html : JSON-LD sans promesse de clé après paiement confirmé',
  !/"text":"[^"]*(?:clé|cle)[^"]*(?:envoyée|envoye)[^"]*confirm/i.test(FR));
check('index.html : JSON-LD indique que l’accès n’est pas immédiat',
  /not immediate/i.test(EN));
check('fr/index.html : JSON-LD indique que l’accès n’est pas immédiat',
  /pas immédiat|n'est pas immédiat/i.test(FR));

// 7. Réconciliation 2026-12-01 (audit Stripe #247) : la réalité prouvée est
//    « Stripe prend le paiement, BOT-WOW le vérifie puis envoie la clé ».
//    Les pages ne doivent plus affirmer qu'aucun paiement n'est possible
//    (« checkout fermé », « aucun achat n'est disponible ») alors que les
//    Payment Links Stripe sont bien servis, ni promettre un accès immédiat.
//    Les avertissements de vente (pas de capture, pas de clic) restent obligatoires.

const BUY_PAGES = [
  { file: 'buy.html', lang: 'en' },
  { file: 'fr/buy.html', lang: 'fr' },
  { file: 'es/buy.html', lang: 'es' },
];
const STATUS_PAGES = ['success.html', 'fr/success.html', 'cancel.html', 'fr/cancel.html'];

// Chaque motif interdit est d'abord prouvé NON VACUEX : il doit matcher un
// échantillon synthétique portant l'ancienne affirmation fausse. Sans ce
// contrôle, un regex mort rendrait l'assertion suivante tautologique.
const FORBIDDEN = [
  ['en', /BOT-WOW checkout is (?:currently )?closed/i, 'BOT-WOW checkout is currently closed.'],
  ['en', /No purchase is available/i, 'No purchase is available'],
  ['en', /Do not send a payment/i, 'Do not send a payment while checkout is closed.'],
  ['fr', /Le checkout BOT-WOW est/i, 'Le checkout BOT-WOW est actuellement fermé.'],
  ['fr', /Aucun achat n[’']est disponible/i, "Aucun achat n'est disponible."],
  ['fr', /N[’']effectuez aucun paiement/i, "N'effectuez aucun paiement tant que le checkout est fermé."],
];
for (const [lang, re, sample] of FORBIDDEN) {
  check(`contrôle négatif ${lang} : le motif interdit ${re} est non vacant`,
    re.test(sample));
}

for (const { file, lang } of BUY_PAGES) {
  const html = read(file);
  const flat = html.replace(/\s+/g, ' ');
  check(file + ' : paiement pris par Stripe (et non « réservation » gratuite)',
    /stripe\.com/.test(html) && /Stripe (?:takes the charge|prend le montant|cobra el importe)/i.test(flat));
  check(file + ' : pas de promesse d’accès immédiat ni de téléchargement',
    /(?:Access is not immediate|accès n[’']est pas immédiat|El acceso no es inmediato)/i.test(flat));
  check(file + ' : avertissement de vente conservé (aucune capture, aucun clic)',
    /(?:No screen capture|Pas de capture|Sin captura)/i.test(flat) &&
    /(?:No clicks sent to the game|Pas de clic envoyé au jeu|aucun clic envoyé au jeu|Sin clics enviados al juego)/i.test(flat));
  for (const [flang, re] of FORBIDDEN) {
    if (flang !== lang) continue;
    check(file + ' : ne déclare plus le checkout fermé / aucun achat', !re.test(flat));
  }
}

for (const file of STATUS_PAGES) {
  const flat = read(file).replace(/\s+/g, ' ');
  const lang = file.startsWith('fr/') ? 'fr' : 'en';
  for (const [flang, re] of FORBIDDEN) {
    if (flang !== lang) continue;
    check(file + ' : ne déclare plus le checkout fermé / aucun achat', !re.test(flat));
  }
  check(file + ' : avertissement « statut non confirmé ici » conservé',
    /not confirmed here|n[’']est pas confirmé ici/i.test(flat));
}

console.log(failures === 0 ? '\nCOHERENCE COMMERCIALE : OK' : `\nCOHERENCE COMMERCIALE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
