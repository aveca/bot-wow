#!/usr/bin/env node
/**
 * return-page-measurement.test.mjs — les pages de retour de checkout
 * portent la police du site ET la mesure de parcours first-party.
 *
 * Constat mesure le 2026-12-06 dans un vrai Chromium sur le domaine
 * public (https://bot-wow.com/thanks.html, sondes conservees dans
 * reports/operations/) :
 *
 *   thanks.html — l'URL de succes Stripe reelle
 *   (https://bot-wow.com/thanks.html?session_id={CHECKOUT_SESSION_ID},
 *   cf. reports/operations/2026-11-13-stripe-catalog.md), donc la page
 *   sur laquelle terre CHAQUE payeur — etait la seule page de retour du
 *   depot a ne pas porter :
 *     - la balise de police Google Fonts : mesure 0 <link>, 0 requete
 *       reseau vers les CDN de polices, 0 FontFace chargee, alors que
 *       success.html charge Sora pour de vrai (2 <link>, requetes,
 *       FontFace "loaded"). Le payeur voyait donc la page de retour en
 *       police de repli systeme, alors que tout le reste du site (et les
 *       liens qu'il allait cliquer ensuite) est en Sora ;
 *     - la mesure de parcours : 0 requete analytics, alors que ses
 *       quatre pages soeurs (success.html, fr/success.html, cancel.html,
 *       fr/cancel.html) chargent assets/analytics.js. Le retour de
 *       paiement n'etait compte NULLE PART, alors que les deux autres
 *       parcours de retour le sont — le proprietaire ne pouvait pas
 *       mesurer les retours de checkout sur la page qui les recoit.
 *
 * Effet de bord utile et verifie : le <h1> anglais de cette page etit
 * dans un document <html lang="fr"> sans repere de langue, un lecteur
 * d'ecran francais prononcait le premier texte lu par le payeur avec la
 * phonetique francaise. Le h1 porte desormais lang="en" (les blocs
 * francais portent deja lang="fr").
 *
 * Le test verrouille les trois points, pour toutes les pages de retour
 * du depot, afin qu'aucune nouvelle page de retour ne reparte sans.
 *
 * Perimetre : AUCUN texte de statut de paiement n'est modifie par ce
 * test ni par le correctif (les garde-fous de tests/legacy-landing.test.mjs
 * restent la reference sur le fond : pas de promesse de cle envoyee, pas
 * de confirmation de paiement depuis l'URL, canal support accessible).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

console.log('=== PAGES DE RETOUR DE CHECKOUT (police du site + mesure first-party) ===');

/* 1. Pages de retour reelles du depot : celles designees par le catalogue
      de paiement (reports/operations/2026-11-13-stripe-catalog.md) et leurs
      variantes localisees deja en place. Liste fermee et nommee : pas de
      decouverte implicite qui melangerait les pages de statut. */
const RETURN_PAGES = [
  'thanks.html',
  'success.html',
  'fr/success.html',
  'cancel.html',
  'fr/cancel.html',
];

const FONT_HREF = 'https://fonts.googleapis.com/css2?family=Sora:wght@400;600;700;800;900&family=JetBrains+Mono:wght@400;700&display=swap';

/* 2. La police et la mesure sont presentes sur chaque page de retour. */
for (const page of RETURN_PAGES) {
  const abs = path.join(REPO, page);
  if (!fs.existsSync(abs)) {
    check(`${page} : page de retour presente dans le depot`, false, 'fichier absent');
    continue;
  }
  const html = fs.readFileSync(abs, 'utf8');

  /* Police du site : depuis le 2026-12-21 les polices sont AUTO-HEBERGEES
     (assets/fonts.css remplace le lien Google Fonts). Le point verrouille
     reste le meme : la page charge la police du site, pas une approximation. */
  check(`${page} : charge la police du site (Sora / JetBrains Mono)`,
    /<link[^>]+href="[^"]*assets\/fonts\.css/.test(html) || html.includes(FONT_HREF) || /fonts\.googleapis\.com\/css2\?family=Sora/.test(html));

  /* Mesure first-party : assets/analytics.js, meme domaine, aucun tier.
     Verification par le nom de fichier, pas par une balise recopiee :
     c'est le fait de charger CE script qui compte. */
  check(`${page} : charge la mesure de parcours first-party`,
    /<script src="[^"]*analytics\.js/.test(html));
}

/* 3. thanks.html est bien l'URL de succes Stripe : c'est le seul endroit
      du depot ou cette URL est ecrite. Si le catalogue de paiement change
      d'URL de retour, ce test echoue et force a remettre la page de
      retour dans cet etat (police + mesure) sur la NOUVELLE url. */
const catalog = 'reports/operations/2026-11-13-stripe-catalog.md';
if (fs.existsSync(path.join(REPO, catalog))) {
  const doc = fs.readFileSync(path.join(REPO, catalog), 'utf8');
  const declared = /https:\/\/bot-wow\.com\/(\S*?)thanks\.html/.exec(doc);
  check('le catalogue de paiement designe toujours thanks.html comme URL de succes',
    !!declared, declared ? '' : 'URL de succes introuvable dans ' + catalog);
}

/* 4. La langue du premier titre lu par le payeur est repere. thanks.html
      est declaree lang="fr" et commence par un titre anglais : sans
      lang="en" sur ce titre, un lecteur d'ecran francais le prononce mal. */
{
  const html = fs.readFileSync(path.join(REPO, 'thanks.html'), 'utf8');
  const h1 = /<h1([^>]*)>/.exec(html);
  const docLang = /<html lang="([^"]+)"/.exec(html);
  check('thanks.html : le titre anglais porte son repere de langue',
    !!h1 && /lang="en"/.test(h1[1]), h1 ? h1[1] : 'h1 absent');
  check('thanks.html : les blocs francais portent lang="fr"',
    (html.match(/lang="fr"/g) || []).length >= 3,
    `trouve ${(html.match(/lang="fr"/g) || []).length} reperes fr`);
}

console.log(failures === 0
  ? 'PAGES DE RETOUR : OK'
  : `PAGES DE RETOUR : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);