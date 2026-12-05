#!/usr/bin/env node
/**
 * legacy-locales-reconciliation.test.mjs — non-regression des 5 locales legacy
 * (de, it, pl, pt-br, ru), reconciliation 2026-12-01, mission #247.
 *
 * Contexte : les pages buy.html des 5 locales ont ete regenerees sur le gabarit
 * deja reconcilie de EN/ES (liens Stripe LIVE, meme structure, meme phrase de
 * divulgation), puis les pages index.html et faq.html des memes locales ont
 * ete debarrassees du cadrage « reservation beta » au profit de la realite
 * prouvee : paiement unique Stripe, acces non immediat, cle envoyee par
 * e-mail apres verification par BOT-WOW.
 *
 * Invariants verrouilles par locale (buy / index / faq / features) :
 *  1. buy.html : 2 liens Stripe LIVE, ancres de carte, CTA instrumentes,
 *     script payment-links.js versionne ;
 *  2. buy.html : formule Stripe -> verification BOT-WOW -> cle par e-mail,
 *     acces non immediat, avertissement de vente (pas de capture, pas de clic) ;
 *  3. aucune page ne porte le cadrage « reservation beta » — SAUF ecart
 *     connu trace en 2026-12-04 : origin/main le porte encore sur
 *     de/faq.html et de/features.html (voir §3) ;
 *  4. aucune page n'affiche le prix obsolete 20,00 € ;
 *  5. parite : prix reels 9,00 € / 29,00 € et lien de langue courant qui
 *     pointe vers la page courante (convention verifiee sur EN/ES/FR).
 *
 * Regle de non-vacuite : chaque motif utilise dans une assertion de presence
 * est d'abord confronte a un echantillon qui le contient (controle negatif).
 * Chaque motif utilise dans une assertion d'absence est confronte a un
 * echantillon qui porte l'ancienne affirmation. Sans ces controles, un motif
 * mort rendrait l'assertion tautologique.
 *
 * Ancres ASCII preferentiellement : `Z` avec le drapeau `i` ne matche PAS
 * `Z` (`U+017B`) en JavaScript, le case folding Unicode ne s'applique pas
 * hors ASCII. Ce piege a deja coute une assertion fausse ici.
 *
 * Aucune ecriture disque, aucun appel reseau.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let failures = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log('  ok   ' + name);
  else { failures += 1; console.log('  FAIL ' + name + ' ' + detail); }
};

console.log('=== LOCALES LEGACY : RECONCILIATION #247 (non-regression) ===');

const LOCALES = ['de', 'it', 'pl', 'pt-br', 'ru'];
const PAGES = ['buy.html', 'index.html', 'faq.html', 'features.html'];

const PLANNER_LINK = 'https://buy.stripe.com/4gM4gB62W4749MO78C63K01';
const STUDIO_LINK = 'https://buy.stripe.com/eVqdRb8b4dHE6AC50u63K02';

//---------------------------------------------------------------- bibliotheque de motifs
// PRESENTS : [motif, echantillon portant l'affirmation attendue].
// ABSENTS   : [motif, echantillon portant l'ancienne affirmation fausse].
const MOTIFS = {
  // Formule prouvee : Stripe prend le montant (ancre ASCII par locale).
  stripeCharge: {
    present: [
      ['de', /Stripe zieht den Betrag ein/i, 'Stripe zieht den Betrag ein; BOT-WOW prüft ihn.'],
      ['it', /Stripe riscuote l.importo/i, 'Stripe riscuote l\'importo; BOT-WOW lo verifica.'],
      ['pl', /Stripe pobiera kwot/i, 'Stripe pobiera kwotę; BOT-WOW ją weryfikuje.'],
      ['pt-br', /Stripe cobra o valor/i, 'a Stripe cobra o valor; a BOT-WOW revisa.'],
      ['ru', /Stripe списывает сумму/i, 'Stripe списывает сумму; BOT-WOW проверяет платёж.'],
    ],
  },
  // Acces non immediat.
  notImmediate: {
    present: [
      ['de', /Zugang ist nicht sofort/i, 'Der Zugang ist nicht sofort möglich.'],
      ['it', /accesso non . immediato/i, 'L\'accesso non è immediato.'],
      ['pl', /Dost.p nie jest natychmiasty/i, 'Dostęp nie jest natychmiasty.'],
      ['pt-br', /acesso n.o . imediato/i, 'O acesso não é imediato.'],
      ['ru', /доступ не мгновенный/i, 'Доступ не мгновенный.'],
    ],
  },
  // Avertissement de vente : pas de capture d'ecran.
  noCapture: {
    present: [
      ['de', /Keine Bildschirmaufnahme/i, 'Keine Bildschirmaufnahme.'],
      ['it', /Nessuna cattura dello schermo/i, 'Nessuna cattura dello schermo.'],
      // ancre ASCII : « przechwytywania ekranu » evite le piege Z/U+017B.
      ['pl', /przechwytywania ekranu/i, 'Żadnego przechwytywania ekranu.'],
      ['pt-br', /Nenhuma captura de tela/i, 'Nenhuma captura de tela.'],
      ['ru', /перехвата экрана/i, 'Никакого перехвата экрана.'],
    ],
  },
  // Avertissement de vente : pas de clic envoye au jeu.
  noClicks: {
    present: [
      ['de', /Klicks/i, 'Keine Klicks an das Spiel.'],
      ['it', /clic/i, 'Nessun clic inviato al gioco.'],
      ['pl', /klikni/i, 'Żadnych kliknięć wysyłanych do gry.'],
      ['pt-br', /clique enviado/i, 'Nenhum clique enviado ao jogo.'],
      ['ru', /клик/i, 'Никаких кликов, отправляемых в игру.'],
    ],
  },
  // Cadrage « reservation beta » : a faire disparaitre des pages.
  betaFraming: {
    absent: [
      ['de', /Beta-Stelle/, 'Sie koennen eine Beta-Stelle fuer Planner reservieren.'],
      ['de', /Beta reservieren/, 'Beta reservieren — Planner 9,00 € oder Studio 29,00 €'],
      ['de', /Das sind Reservierungsangebote/, 'Das sind Reservierungsangebote; der Zugang ist kein sofortiger Download.'],
      ['it', /posto beta/, 'Puoi prenotare un posto beta per Planner 9,00 €.'],
      ['it', /Sono offerte di prenotazione/, "Sono offerte di prenotazione; l'accesso non è un download immediato."],
      ['pl', /miejsce beta/, 'Możesz zarezerwować miejsce beta dla Plannera 9,00 €.'],
      ['pl', /To oferty rezerwacji/, 'To oferty rezerwacji; dostęp nie jest natychmiastowym pobraniem.'],
      ['pt-br', /vaga de beta/, 'Você pode reservar uma vaga de beta para o Planner 9,00 €.'],
      ['pt-br', /São ofertas de reserva/, 'São ofertas de reserva; o acesso não é um download imediato.'],
      ['ru', /предложения брони/, 'Это предложения брони; доступ не является мгновенным скачиванием.'],
      ['ru', /забронировать место беты/i, 'Забронировать место беты — Planner 9,00 € или Studio 29,00 €'],
    ],
  },
};

// Controles negatifs de non-vacuite, executes AVANT toute assertion sur les pages.
for (const [group, spec] of Object.entries(MOTIFS)) {
  for (const kind of ['present', 'absent']) {
    const list = spec[kind];
    if (!list) continue;
    for (const [lang, re, sample] of list) {
      const label = kind === 'present' ? 'est non vacant' : 'matche l\'ancienne affirmation';
      check(`contrôle négatif ${group}/${kind} ${lang} : le motif ${re} ${label}`, re.test(sample));
    }
  }
}

//---------------------------------------------------------------- 1. buy.html : liens Stripe LIVE
for (const L of LOCALES) {
  const html = read(`${L}/buy.html`);
  const stripeLinks = [...html.matchAll(/href="(https:\/\/buy\.stripe\.com\/[^"]+)"/g)].map((m) => m[1]);
  check(`${L}/buy.html : les 2 liens Stripe LIVE sont presents`,
    stripeLinks.length === 2 && stripeLinks.includes(PLANNER_LINK) && stripeLinks.includes(STUDIO_LINK),
    `(trouve ${stripeLinks.length})`);
  const payLinks = [...html.matchAll(/<a[^>]*class="[^"]*pay-link[^"]*"[^>]*>/g)].map((m) => m[0]);
  check(`${L}/buy.html : chaque lien Stripe est instrumente (data-track + data-cta-id)`,
    payLinks.length === 2 && payLinks.every((a) =>
      /data-track="cta_click"/.test(a) && /data-cta-id="(?:planner|studio)-buy"/.test(a)),
    `(trouve ${payLinks.length} lien(s) pay-link)`);
  check(`${L}/buy.html : les ancres de carte (planner / pay-note / offer-planner / studio) existent`,
    ['planner', 'pay-note', 'offer-planner', 'studio'].every((id) => html.includes(`id="${id}"`)));
  check(`${L}/buy.html : charge le script payment-links.js versionne`,
    /payment-links\.js\?v=[0-9a-f]{8}/.test(html));
}

//---------------------------------------------------------------- 2. buy.html : divulgation
for (const L of LOCALES) {
  const flat = read(`${L}/buy.html`).replace(/\s+/g, ' ');
  for (const group of ['stripeCharge', 'notImmediate', 'noCapture', 'noClicks']) {
    const entry = MOTIFS[group].present.find(([lang]) => lang === L);
    if (!entry) continue;
    check(`${L}/buy.html : ${group}`, entry[1].test(flat));
  }
}

//---------------------------------------------------------------- 3. plus de cadrage « reservation beta »
/* ECART CONNU — 2026-12-04, mission #291 (merge de origin/main dans la
 * branche de PR #249). La reconciliation #247 a retire le cadrage
 * « reservation beta » de TOUTES les pages SAUF deux, qu'origin/main porte
 * encore : de/faq.html (3 occurrences) et de/features.html (1 occurrence).
 * Preuve : `git grep -c "Beta reserv" origin/main -- de/faq.html
 * de/features.html` -> 3 et 1.
 *
 * Le supprimer serait une edition de contenu commercial (libelle de CTA +
 * prix) : hors du perimetre #291 (navigation mobile) et couvert par le
 * verrou actif `20261201-stripe-audit` cote branche. Ces deux pages sont
 * donc exclues de l'assertion d'absence ET verrouillees par une assertion
 * d'ecart : si le cadrage disparait un jour, l'ecart devient ROUGE et ce
 * test doit etre mis a jour. Le verrou ne doit jamais masquer en silence
 * une correction deja faite par ailleurs.
 */
const ECART_BETA = new Set(['de/faq.html', 'de/features.html']);
for (const L of LOCALES) {
  const betas = MOTIFS.betaFraming.absent.filter(([lang]) => lang === L);
  for (const f of PAGES) {
    const flat = read(`${L}/${f}`).replace(/\s+/g, ' ');
    if (ECART_BETA.has(`${L}/${f}`)) {
      const present = betas.some(([, re]) => re.test(flat));
      /* L'ecart doit rester FACTUEL : present = encore la, absent = deja
         corrige, le test doit alors repasser en assertion normale. */
      check(`${L}/${f} : ecart connu, cadrage beta encore present (verrou 20261201-stripe-audit)`, present);
      if (!present) console.log('    -> cadrage absent : retirer ' + L + '/' + f + ' de ECART_BETA et rétablir l assertion d absence');
      continue;
    }
    for (const [, re] of betas) {
      check(`${L}/${f} : ne porte plus le cadrage reservation beta (${re})`, !re.test(flat));
    }
  }
}

//---------------------------------------------------------------- 4. plus de prix obsolete 20,00 €
const OLD_PRICE = /20,00\s*€/;
check('contrôle négatif : le motif prix obsolète 20,00 € est non vacant',
  OLD_PRICE.test('Ancienne offre unique à 20,00 €.'));
for (const L of LOCALES) {
  for (const f of PAGES) {
    check(`${L}/${f} : prix obsolete 20,00 € absent`, !OLD_PRICE.test(read(`${L}/${f}`)));
  }
}

//---------------------------------------------------------------- 5. parite : prix reels + lien de langue courant
// Convention verifiee sur EN/ES/FR : `class="on"` pointe toujours vers la page
// courante elle-meme (index -> ./, faq -> ./faq.html, buy -> ./buy.html),
// jamais vers une autre page. C'est cette invariance qui est verrouillee.
const SELF_HREF = {
  'buy.html': './buy.html',
  'index.html': './',
  'faq.html': './faq.html',
  'features.html': './features.html',
};
check('contrôle négatif : le motif lien de langue courant est non vacant',
  /<a class="on" href="\.\/faq\.html"/.test(read('faq.html')));
for (const L of LOCALES) {
  for (const f of PAGES) {
    const html = read(`${L}/${f}`);
    check(`${L}/${f} : prix reels 9,00 € et 29,00 € presents`,
      /9,00\s*€/.test(html) && /29,00\s*€/.test(html));
    check(`${L}/${f} : lien de langue courant pointe vers la page courante (class="on")`,
      html.includes(`<a class="on" href="${SELF_HREF[f]}"`));
  }
}

console.log(failures === 0 ? '\nLOCALES LEGACY : OK' : `\nLOCALES LEGACY : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);