#!/usr/bin/env node
/**
 * buy-page-clarity.test.mjs — garde-fou des 8 pages d'achat.
 *
 * Mission BOTWOW-BUY-CLARITY-FAQ : chaque page d'achat doit
 *   1. afficher une phrase de profil sous le prix de chaque offre
 *      (Planner : 12 spots + export ; Studio : 40 spots + listes + journal) ;
 *   2. garder une FAQ commerciale qui repond aux objections d'achat
 *      (est-ce un bot, reception de la cle, remboursement/contact) ;
 *   3. conserver exactement les deux Payment Links Stripe officiels et les
 *      prix 9,00 EUR / 29,00 EUR ;
 *   4. montrer une preuve visuelle reelle du Companion et une micro-echelle
 *      de valeur (gratuit 4 spots, Planner 12 + export, Studio 40 + listes
 *      nommees + journal) sans inventer de fonctionnalite ;
 *   5. garder un unique JSON-LD WebPage valide, sans Product/Offer, prix,
 *      note, avis ni disponibilite (decision 2026-12-13 : aucune promesse
 *      commerciale inventee dans les donnees structurees).
 * Aucun prix, aucun checkout, aucun paiement n'est modifie par ce test.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');

const PLANNER = 'https://buy.stripe.com/4gM4gB62W4749MO78C63K01';
const STUDIO = 'https://buy.stripe.com/eVqdRb8b4dHE6AC50u63K02';

/* Une page par langue publiee, avec sa politique de remboursement locale. */
const PAGES = [
  ['buy.html', 'legal/refund.html'],
  ['fr/buy.html', 'legal/fr/refund.html'],
  ['de/buy.html', 'legal/de/refund.html'],
  ['es/buy.html', 'legal/es/refund.html'],
  ['it/buy.html', 'legal/it/refund.html'],
  ['pl/buy.html', 'legal/pl/refund.html'],
  ['pt-br/buy.html', 'legal/pt-br/refund.html'],
  ['ru/buy.html', 'legal/ru/refund.html'],
];

/* Termes acceptes dans les 8 langues (pas de litteralisme d'une langue). */
const EXPORT = /export|esportazione|экспорт|eksport/i;
const JOURNAL = /journal|tagebuch|di[áa]rio|dziennik|дневник/i;
const BOT_Q = /<summary>[^<]*(?:bot|бот)/i;
const KEY_Q = /<summary>[^<]*(?:key|clé|schlüssel|clave|chiave|klucz|chave|ключ)/i;
const REFUND_Q = /<summary>[^<]*(?:refund|remboursement|erstattung|reembolso|rimborso|zwrot|возврат)/i;

let failures = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name}${detail ? ' - ' + detail : ''}`); }
};

console.log('=== PAGES D ACHAT : CLARTE DES OFFRES ET FAQ (8 LANGUES) ===');

for (const [file, refund] of PAGES) {
  const html = read(file);
  const profiles = [...html.matchAll(/<p class="once center">([^<]+)<\/p>/g)].map((m) => m[1]);
  const plannerAt = html.indexOf(PLANNER);
  const studioAt = html.indexOf(STUDIO);

  /* 1. Profil de chaque offre, sous son prix et avant son bouton. */
  check(`${file} : deux phrases de profil`, profiles.length === 2, `(${profiles.length})`);
  check(`${file} : profil Planner 12 spots + export`,
    Boolean(profiles[0]) && profiles[0].includes('12') && EXPORT.test(profiles[0]), profiles[0]);
  check(`${file} : profil Studio 40 spots + journal`,
    Boolean(profiles[1]) && profiles[1].includes('40') && JOURNAL.test(profiles[1]), profiles[1]);
  check(`${file} : profil Planner place avant le lien Planner`,
    profiles.length === 2 && html.indexOf(profiles[0]) > -1 && html.indexOf(profiles[0]) < plannerAt);
  check(`${file} : profil Studio place avant le lien Studio`,
    profiles.length === 2 && html.indexOf(profiles[1]) > -1 && html.indexOf(profiles[1]) < studioAt);

  /* 2. FAQ commerciale : bot, cle, remboursement/contact. */
  const qaCount = (html.match(/<details class="qa">/g) || []).length;
  check(`${file} : FAQ commerciale de 4 questions`, qaCount === 4, `(${qaCount})`);
  check(`${file} : question « est-ce un bot »`, BOT_Q.test(html));
  check(`${file} : question « comment recevoir la cle »`, KEY_Q.test(html));
  check(`${file} : question remboursement`, REFUND_Q.test(html));
  check(`${file} : page de remboursement locale liee`, html.includes(`href="./${refund}"`) || html.includes(`href="../${refund}"`));
  check(`${file} : contact botwow@outlook.com`, html.includes('mailto:botwow@outlook.com'));

  /* 3. Invariants commerciaux : aucun prix ni lien de paiement nouveau. */
  const links = (html.match(/https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+/g) || []).sort();
  check(`${file} : exactement les deux Payment Links officiels`,
    links.length === 2 && links[0] === [PLANNER, STUDIO].sort()[0] && links[1] === [PLANNER, STUDIO].sort()[1],
    links.join(' '));
  const prices = [...html.matchAll(/(\d+[.,]\d{2})\s*€/g)].map((m) => m[1]);
  check(`${file} : seulement les prix 9,00 EUR et 29,00 EUR`,
    prices.length > 0 && prices.every((p) => p === '9,00' || p === '29,00'), [...new Set(prices)].join(' '));

  /* 4. Structure HTML des blocs depliables. */
  const openDetails = (html.match(/<details[\s>]/g) || []).length;
  const closeDetails = (html.match(/<\/details>/g) || []).length;
  check(`${file} : balises details equilibrees`, openDetails === closeDetails, `${openDetails}/${closeDetails}`);

  /* 5. Preuve visuelle reelle du Companion, une seule fois, avec legende. */
  const prefix = file.includes('/') ? '../' : './';
  const figures = [...html.matchAll(/<figure class="pixel-shot"[\s\S]*?<\/figure>/g)]
    .map((m) => m[0])
    .filter((f) => f.includes('companion-onboarding-390-top.png'));
  check(`${file} : une seule capture du Companion`, figures.length === 1, `(${figures.length})`);
  const figure = figures[0] || '';
  const img = figure.match(/<img\b[^>]*>/)?.[0] || '';
  check(`${file} : capture versionnee docs/media/companion-onboarding-390-top.png`,
    (html.match(/companion-onboarding-390-top\.png/g) || []).length === 1 &&
    img.includes(`src="${prefix}docs/media/companion-onboarding-390-top.png"`));
  check(`${file} : capture dimensionnee et chargee en differe`,
    /\bwidth="780"/.test(img) && /\bheight="1600"/.test(img) && /loading="lazy"/.test(img) && /decoding="async"/.test(img));
  check(`${file} : alternative et legende honnetes, non vides`,
    /\balt="[^"]{20,}"/.test(img) && /<figcaption>[^<]{20,}<\/figcaption>/.test(figure));

  /* 6. Micro-echelle de valeur : les 3 paliers deja traduits, sans prix nouveau. */
  const scales = [...html.matchAll(/<p class="small" id="tier-scale">([\s\S]*?)<\/p>/g)].map((m) => m[1]);
  check(`${file} : micro-echelle de valeur unique`, scales.length === 1, `(${scales.length})`);
  const scale = (scales[0] || '').replace(/<[^>]+>/g, '');
  check(`${file} : echelle 4 / 12 / 40 spots`, /\b4\b/.test(scale) && /\b12\b/.test(scale) && /\b40\b/.test(scale), scale);
  check(`${file} : echelle avec les deux prix existants`, /9,00 €/.test(scale) && /29,00 €/.test(scale), scale);
  check(`${file} : echelle export et journal`, EXPORT.test(scale) && JOURNAL.test(scale), scale);

  /* 7. Skip link visible au focus clavier (WCAG 2.4.7). Le CSS partage place
     le lien hors ecran (top:-48px) : sans override local, le lien recoit le
     focus mais reste invisible (mesure Chromium 390x844 : rect y=-48,
     hauteur visible 0 px sur les 8 pages). */
  const sharedCss = read('assets/site.css');
  const skipHidden = /\.skip-link\s*\{[^}]*top\s*:\s*-\d/.test(sharedCss);
  const localStyle = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] || '';
  const skipFocus = localStyle.match(/\.skip-link:focus\s*\{([^}]*)\}/)?.[1] || '';
  check(`${file} : skip link visible au focus clavier`,
    !skipHidden || /\btop\s*:\s*0/.test(skipFocus), skipFocus.trim() || '(aucun override local)');

  /* 8. Ligne de reassurance sous chaque bouton de paiement : paiement unique
     via Stripe, sans abonnement, avec le prix exact de l'offre. */
  const trusts = [...html.matchAll(/data-cta-id="(planner|studio)-buy">[^<]*<\/a><p class="pay-trust center small">([^<]+)<\/p><ul class="price-includes">/g)];
  check(`${file} : ligne de reassurance sous chaque bouton`, trusts.length === 2, `(${trusts.length})`);
  const trustText = trusts.map((m) => m[2]).join(' | ');
  check(`${file} : reassurance paiement unique`,
    trusts.length === 2 && trusts.every((m) => /One-time|unique|Einmalzahlung|único|unico|Jednorazowa|Разовый/i.test(m[2])), trustText);
  check(`${file} : reassurance sans abonnement`,
    trusts.length === 2 && trusts.every((m) => /No subscription|Pas d.abonnement|Kein Abo|Sin suscripción|Nessun abbonamento|Bez abonamentu|Sem assinatura|Без подписки/i.test(m[2])), trustText);
  check(`${file} : reassurance nomme Stripe et le prix de l'offre`,
    trusts.length === 2 && trusts[0][1] === 'planner' && trusts[0][2].includes('9,00 €') && trusts[0][2].includes('Stripe') &&
    trusts[1][1] === 'studio' && trusts[1][2].includes('29,00 €') && trusts[1][2].includes('Stripe'), trustText);

  /* 9. Donnees structurees (decision 2026-12-13, tache 43) : PAS de
     Product/Offer sur les pages d'achat. release-availability.test.mjs
     l'interdit deja dans <head> pour EN/FR ; ce garde-fou l'etend aux
     8 langues et verifie que le bloc WebPage reste valide, canonique et
     sans prix, note, avis ni disponibilite inventee. Un prix ou une
     disponibilite en JSON-LD serait une promesse commerciale non verifiee. */
  const ldBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  check(`${file} : un seul bloc JSON-LD`, ldBlocks.length === 1, `(${ldBlocks.length})`);
  let ld = null;
  try { ld = JSON.parse(ldBlocks[0] || ''); } catch { /* JSON invalide : ld reste null */ }
  check(`${file} : JSON-LD valide de type WebPage`,
    Boolean(ld) && ld['@context'] === 'https://schema.org' && ld['@type'] === 'WebPage');
  const ldText = ldBlocks.join(' ');
  check(`${file} : aucun Product/Offer dans le JSON-LD`,
    !/"@type"\s*:\s*"(?:Product|Offer|AggregateOffer)"/.test(ldText) && !/"offers"\s*:/.test(ldText));
  check(`${file} : aucun prix, note, avis ni disponibilite en JSON-LD`,
    !/"(?:price|priceCurrency|availability|aggregateRating|review)"\s*:/.test(ldText));
  check(`${file} : aucune microdata d'offre`,
    !/itemtype="https?:\/\/schema\.org\/(?:Product|Offer)"/.test(html) && !/itemprop="(?:price|availability)"/.test(html));
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  check(`${file} : URL du JSON-LD = canonical`, Boolean(ld && canonical) && ld.url === canonical, `${ld && ld.url} / ${canonical}`);

  /* 10. Lisibilite desktop de la capture (mesure Chromium 1440x900, tache
     51) : affichee a 316 px, le texte source 13-14 px du Companion tombait
     a 10,5-11,3 px. Le bloc local garde 320 px sur mobile et elargit a
     480 px sur desktop ; aucun max-width en ligne ne doit contourner la
     regle. */
  check(`${file} : capture plafonnee a 320 px sur mobile`,
    /#buy figure\.pixel-shot\s*\{[^}]*max-width\s*:\s*320px/.test(localStyle));
  check(`${file} : capture elargie a 480 px sur desktop`,
    /@media\s*\(min-width\s*:\s*761px\)\s*\{\s*#buy figure\.pixel-shot\s*\{[^}]*max-width\s*:\s*480px/.test(localStyle));
  check(`${file} : aucun max-width en ligne sur la capture`,
    Boolean(figure) && !/style="[^"]*max-width/.test(figure));

  /* 11. Mise en scene du prix (tache 74) : le montant deja affiche est
     eclaire d'un degrade or, la mention « paiement unique » existante
     devient une pastille sur les tokens du site, et le halo sonar ne se
     joue que si l'utilisateur accepte le mouvement. Aucun texte, prix ni
     lien nouveau n'est requis par ces regles. */
  check(`${file} : montant mis en scene en degrade or`,
    /#buy \.price-card \.amt b\{[^}]*linear-gradient\(180deg,#fffdf5 0%,#ffe9a8 48%,var\(--gold\) 100%\)/.test(localStyle));
  check(`${file} : pastille de paiement unique sur les tokens existants`,
    /#buy \.price-card \.amt small\{[^}]*border-radius:999px/.test(localStyle) &&
    /#buy \.price-card \.amt small\{[^}]*background:var\(--gold-dim\)/.test(localStyle));
  check(`${file} : halo reserve aux utilisateurs sans mouvement reduit`,
    /@media\(prefers-reduced-motion:no-preference\)\{[^@]*buy-sonar/.test(localStyle));
}

console.log(failures === 0 ? '\nPAGES D ACHAT : OK' : `\nPAGES D ACHAT : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
