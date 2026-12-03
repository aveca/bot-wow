#!/usr/bin/env node
/**
 * lang-consistency-legacy-status.test.mjs — verrous de langue et de statut
 * commercial hérité (branche p3/lang-consistency-legacy-status-20261203).
 *
 * Défauts corrigés par cette branche et verrouillés ici :
 *   1. fuite de conjonction française « € ou Studio » dans les pages hors
 *      FR / PT-BR (en, de, es, it, pl, ru) → chaque locale garde SA conjonction ;
 *   2. statuts hérités « pas d'offre payante / pas de paiement sur ce site »
 *      qui contredisaient le modèle vendu (Planner 9,00 € et Studio 29,00 €
 *      réservables via Stripe sur la page d'achat) : blocs FAQ, descriptions
 *      features, pages legal/terms EN + FR, description de legal/de/terms ;
 *   3. descriptions > 160 caractères et descriptions d'FAQ restées anglophones
 *      dans les locales de / it / pl / pt-br / ru ;
 *   4. mentions du prix fantôme 20 € hors cadrage « ancienne réservation ».
 *
 * Ne modifie aucun prix, aucun checkout, aucun paiement, aucun secret.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const SKIP = new Set(['node_modules', '.git', '_site', 'artifacts', 'test-results', 'playwright-report']);

const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
};
const HTML = walk(REPO);
const rel = (f) => path.relative(REPO, f).replace(/\\/g, '/');

let failures = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

/* --- 1. conjonction française ------------------------------------------- */
// « ou » est correct en français et en portugais : ces pages sont exclues.
const frPtOk = (f) => /(^|\/)(fr\/|pt-br\/)/.test(rel(f));
const ouOffenders = HTML
  .map((f) => ({ f, n: (fs.readFileSync(f, 'utf8').split('€ ou Studio').length - 1) }))
  .filter((x) => x.n > 0 && !frPtOk(x.f))
  .map((x) => `${rel(x.f)} (${x.n})`);
check('aucune page hors FR/PT-BR ne contient « € ou Studio »', ouOffenders.length === 0, ouOffenders.join(' '));

const ouKept = HTML
  .filter((f) => frPtOk(f))
  .reduce((n, f) => n + (fs.readFileSync(f, 'utf8').split('€ ou Studio').length - 1), 0);
check('les pages FR et PT-BR conservent leur conjonction « ou »', ouKept > 0, `${ouKept} occurrence(s)`);

/* --- 2. statuts hérités faux (contredisent le modèle vendu) --------------- */
const LEGACY_FALSE = [
  /no current paid offer/i,
  /no paid offer/i,
  /no checkout on this website/i,
  /no package is offered for sale/i,
  /no longer offers the beta reservation/i,
  /pas d.offre payante/i,
  /pas de paiement sur ce site/i,
  /aucun paquet n.est propos\w+ . la vente/i,
  /ne propose plus la r[ée]servation/i,
  /kein(e)? (kostenpflichtiges|bezahltes) angebot/i,
  /keine zahlung auf dieser seite/i,
  /no hay oferta de paga/i,
  /nessuna offerta a pagamento/i,
  /nessun pagamento su questo sito/i,
  /brak oferty p(at|ł)atnej/i,
  /brak p(at|ł)atno/i,
  /nenhuma oferta paga/i,
  /nenhum pagamento neste site/i,
  /Платного предложения нет/i,
  /нет платного предложения/i,
];
const legacyHits = [];
for (const f of HTML) {
  fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach((l, i) => {
    for (const re of LEGACY_FALSE) {
      if (re.test(l)) { legacyHits.push(`${rel(f)} L${i + 1}`); break; }
    }
  });
}
check('aucun statut hérité « pas d\'offre payante / pas de paiement »', legacyHits.length === 0, legacyHits.join(' '));

/* --- 3. descriptions FAQ + features (localisation + <= 160) --------------- */
const DESC_PAGE = [
  'faq.html', 'features.html',
  ...['fr', 'de', 'es', 'it', 'pl', 'pt-br', 'ru'].flatMap((loc) => [`${loc}/faq.html`, `${loc}/features.html`]),
];
const EN_LEGACY_DESC = /not for sale|Key by email after confirmation/i;
for (const p of DESC_PAGE) {
  const s = fs.readFileSync(path.join(REPO, p), 'utf8');
  const m = s.match(/<meta name="description" content="([^"]*)">/i);
  check(`${p} : description presente`, Boolean(m));
  if (!m) continue;
  check(`${p} : description <= 160 caracteres (${m[1].length})`, m[1].length <= 160, `${m[1].length} caracteres`);
  check(`${p} : description sans phrase heritee anglophone`, !EN_LEGACY_DESC.test(m[1]), m[1].slice(0, 60));
}

/* --- 4. chaque FAQ annonce les deux prix reels ---------------------------- */
for (const p of ['faq.html', 'fr/faq.html', 'de/faq.html', 'es/faq.html', 'it/faq.html', 'pl/faq.html', 'pt-br/faq.html', 'ru/faq.html']) {
  const s = fs.readFileSync(path.join(REPO, p), 'utf8');
  check(`${p} : annonce Planner 9,00 € et Studio 29,00 €`,
    s.includes('9,00 €') && s.includes('29,00 €'));
}

/* --- 5. famille legal/terms : prix reels + conjonction locale ------------- */
const TERMS_CONJ = {
  'legal/terms.html': 'or',
  'legal/fr/terms.html': 'ou',
  'legal/de/terms.html': 'oder',
  'legal/es/terms.html': 'o',
  'legal/it/terms.html': 'o',
  'legal/pl/terms.html': 'lub',
  'legal/pt-br/terms.html': 'ou',
  'legal/ru/terms.html': 'или',
};
for (const [p, conj] of Object.entries(TERMS_CONJ)) {
  const full = path.join(REPO, p);
  if (!fs.existsSync(full)) { check(`${p} : presente`, false); continue; }
  const s = fs.readFileSync(full, 'utf8');
  check(`${p} : decrit l'offre payante Planner 9,00 € ${conj} Studio 29,00 €`,
    s.includes(`Planner 9,00 € ${conj} Studio 29,00 €`));
}

/* --- 6. prix fantome 20 EUR hors cadrage « ancienne reservation » ---------- */
// Les seules mentions licites rappellent l'ANCIENNE reservation (former /
// ancienne / n'est plus vendue) pour les payeurs passes.
const FORMER = /former|ancienne|n.est plus vendue|not sold on this site|ehemal|antigua|ex-r[ée]servation/i;
const phantom = [];
for (const f of HTML) {
  fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach((l, i) => {
    if (/20[.,]00\s*(€|EUR)|€\s?20(?:[,. ]|$)|20-€/.test(l) && !FORMER.test(l)) {
      phantom.push(`${rel(f)} L${i + 1}`);
    }
  });
}
check('aucune mention du prix fantome 20 € hors cadrage « ancienne »', phantom.length === 0, phantom.join(' '));

/* --- 7. pieds de page localises restes en anglais ------------------------ */
// Une page de locale (fr/de/es/it/pl/pt-br/ru) ne doit pas porter de phrase
// commerciale anglaise : defect corrige sur de/faq.html (footer).
const LOCALE_DIRS = ['fr', 'de', 'es', 'it', 'pl', 'pt-br', 'ru'];
const EN_COMMERCIAL = /(A|An) Planner 9,00 € (?:or|ou) Studio 29,00 € beta reservation is open\.? No immediate game-integrated/i;
const enFooter = [];
for (const f of HTML) {
  const dir = rel(f).split('/')[0];
  if (!LOCALE_DIRS.includes(dir)) continue;
  fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach((l, i) => {
    if (EN_COMMERCIAL.test(l)) enFooter.push(`${rel(f)} L${i + 1}`);
  });
}
check('aucune page de locale ne porte la phrase commerciale anglaise', enFooter.length === 0, enFooter.join(' '));

console.log(failures === 0 ? '\nLANG CONSISTENCY : OK' : `\nLANG CONSISTENCY : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);