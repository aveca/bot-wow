#!/usr/bin/env node
/**
 * profit-calculator.test.mjs - regression du calculateur de rentabilite.
 *
 * Contexte : la page guides/wow-fishing-profit-calculator/ saisit des prix
 * observes par l'utilisateur. Un calculateur qui plante sur un champ vide,
 * une virgule decimale ou un texte non numerique transformerait une saisie
 * ordinaire en resultat faux ou en page morte. Ce test verrouille :
 *   1. la logique pure (parseAmount / computeMargin) executee telle qu'elle
 *      est embarquee dans les pages EN et FR, pas une copie ;
 *   2. les contrats de calcul : quantite negative refusee, quantite nulle
 *      explicite, valeurs bornees (jamais Infinity/NaN), et une saisie
 *      invalide qui ne devient JAMAIS un benefice positif ;
 *   3. l'accessibilite : erreurs liees aux champs (aria-describedby +
 *      aria-invalid), sorties et messages annonces (aria-live), verifies en
 *      executant le script sur un faux DOM minimal ;
 *   4. l'analytics : mesure d'utilisation `calculator_use` sans aucune valeur
 *      saisie, dedoublonnee, et exposition aux CTA distincte des clics ;
 *      les evenements emis sont acceptes par le schema ferme du Worker.
 *   5. les contrats de page : 1 seul H1, canonical, hreflang en/fr/
 *      x-default, avertissement "la marge brute n'est pas un benefice net",
 *      exemple prerempli et coherence de ses sorties statiques ;
 *   6. le maillage : carte dans le hub + liens croises depuis les 2 guides.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { validateEvent } from '../telemetry-worker/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log('  ok   ' + name);
  else { failures += 1; console.log('  FAIL ' + name + (detail ? ' ' + detail : '')); }
}

console.log('=== CALCULATEUR DE RENTABILITE (guides) ===');

const PAGES = [
  ['guides/wow-fishing-profit-calculator/index.html', 'en', 'https://bot-wow.com/guides/wow-fishing-profit-calculator/'],
  ['fr/guides/wow-fishing-profit-calculator/index.html', 'fr', 'https://bot-wow.com/fr/guides/wow-fishing-profit-calculator/'],
];
const EN_URL = PAGES[0][2];
const FR_URL = PAGES[1][2];
const CTA = ['demo.html', 'companion.html', 'buy.html#buy'];
const FIELD_IDS = ['buy', 'sell', 'qty', 'fees'];

for (const [file, lang, canonical] of PAGES) {
  const html = read(file);
  const h1 = html.match(/<h1\b/g) || [];
  const title = (html.match(/<title>(.*?)<\/title>/s) || [])[1] || '';
  const desc = (html.match(/<meta name="description" content="(.*?)">/s) || [])[1] || '';
  check(`${file} : lang="${lang}"`, html.includes(`<html lang="${lang}">`));
  check(`${file} : exactement 1 H1`, h1.length === 1, `(${h1.length})`);
  check(`${file} : canonical`, html.includes(`<link rel="canonical" href="${canonical}">`));
  check(`${file} : hreflang en/fr/x-default`,
    html.includes(`hreflang="en" href="${EN_URL}"`) &&
    html.includes(`hreflang="fr" href="${FR_URL}"`) &&
    html.includes(`hreflang="x-default" href="${EN_URL}"`));
  check(`${file} : title <= 65`, title.length > 0 && title.length <= 65, `(${title.length})`);
  check(`${file} : description 70-160`, desc.length >= 70 && desc.length <= 160, `(${desc.length})`);
  check(`${file} : indexable`, html.includes('<meta name="robots" content="index,follow">'));
  check(`${file} : avertissement marge brute != benefice net`,
    lang === 'en' ? /Gross margin is NOT net profit/i.test(html) : /n'est PAS un b[eé]n[eé]fice net/i.test(html));
  for (const target of CTA) {
    check(`${file} : CTA vers ${target}`, html.includes(target));
  }
  check(`${file} : aucune feuille CSS partagee assets/*.css`, !/assets\/[^"]*\.css/.test(html));
  check(`${file} : script du calculateur present`, /<script id="profit-calculator-script">/.test(html));

  /* Accessibilite statique : chaque champ pointe vers SON message d'erreur
     en plus de l'aide commune, et conserve aria-invalid. */
  for (const id of FIELD_IDS) {
    const input = (html.match(new RegExp(`<input id="${id}"[^>]*>`)) || [''])[0];
    check(`${file} : ${id} aria-describedby lie ${id}-error`,
      input.includes(`aria-describedby="calc-help ${id}-error"`), `(${input})`);
    check(`${file} : ${id} aria-invalid initial`, input.includes('aria-invalid="false"'));
    check(`${file} : message ${id}-error present`, html.includes(`id="${id}-error"`));
  }
  check(`${file} : resultats annonces (aria-live + aria-atomic)`,
    /class="calc-out" aria-live="polite" aria-atomic="true"/.test(html));
  check(`${file} : resume d'erreurs annonce`, /id="calc-errors" aria-live="polite"/.test(html));
  check(`${file} : note de quantite nulle annoncee`, /id="calc-note" aria-live="polite"/.test(html));

  /* Analytics : un evenement du schema existant, un identifiant fixe,
     aucune variable de saisie dans l'appel. */
  check(`${file} : utilisation mesuree par cta_click calculator_use`,
    /window\.botwowTrack\('cta_click', \{ cta: 'calculator_use', step: 'calculator' \}\)/.test(html));
  check(`${file} : exposition CTA mesuree separement du clic`,
    /window\.botwowTrack\('offer_view', \{ step: 'try' \}\)/.test(html));
  const trackCalls = html.match(/window\.botwowTrack\([^;]*\);/g) || [];
  check(`${file} : aucun champ de saisie dans un appel analytics`,
    trackCalls.every((call) => !/\b(buy|sell|qty|fees|fields|value)\b/.test(call)), `(${trackCalls.join(' | ')})`);
}

/* Exemple prerempli : les sorties statiques doivent deja etre justes sans JS
   (0.60 achat, 0.90 vente, 40 objets, 1.00 de frais -> 12.00 brut, 11.00 net). */
{
  const en = read(PAGES[0][0]);
  for (const value of ['id="buy"', 'value="0.60"', 'value="0.90"', 'value="40"', 'value="1.00"', 'id="out-gross">12.00<', 'id="out-net">11.00<']) {
    check(`exemple prerempli EN : ${value}`, en.includes(value));
  }
  const fr = read(PAGES[1][0]);
  for (const value of ['id="out-gross">12,00<', 'id="out-net">11,00<']) {
    check(`exemple prerempli FR : ${value}`, fr.includes(value));
  }
}

/* Maillage : une carte dans le hub et un lien croise depuis chaque guide. */
{
  const hub = read('guides/index.html');
  check('hub : carte du calculateur', hub.includes('href="./wow-fishing-profit-calculator/"'));
  for (const g of ['guides/wow-fishing-route-planner/index.html', 'guides/fish-without-a-bot/index.html']) {
    check(`${g} : lien croise vers le calculateur`, read(g).includes('href="../wow-fishing-profit-calculator/"'));
  }
}

/* Extraction du script inline : le code teste est celui livre. */
const CALC_SCRIPT = /<script id="profit-calculator-script">([\s\S]*?)<\/script>/;
const scriptOf = (html) => (html.match(CALC_SCRIPT) || [])[1] || '';

/* Logique pure : script execute en VM avec un DOM vide, pour chaque page.
   Les deux langues doivent se comporter identiquement sur les memes cas. */
const LOGIC = PAGES.map(([file, lang]) => {
  const script = scriptOf(read(file));
  const context = vm.createContext({
    window: {},
    document: { getElementById: () => null, documentElement: { lang } },
  });
  vm.runInContext(script, context, { filename: `profit-calculator-inline-${lang}.js` });
  return { file, calc: context.window.BOTWOW_PROFIT };
});
for (const { file, calc } of LOGIC) {
  check(`${file} : script extractible et API exposee`,
    !!calc && typeof calc.parseAmount === 'function' && typeof calc.computeMargin === 'function');
}

const CASES = [
  { name: 'champs vides', input: {}, gross: 0, net: 0, errors: [], valid: true },
  { name: 'decimales point', input: { buy: '0.60', sell: '0.90', qty: '40' }, gross: 12, net: 12, errors: [], valid: true },
  { name: 'decimales virgule', input: { buy: '0,60', sell: '0,90', qty: '40' }, gross: 12, net: 12, errors: [], valid: true },
  { name: 'frais optionnels', input: { buy: '0.60', sell: '0.90', qty: '40', fees: '1.20' }, gross: 12, net: 10.8, errors: [], valid: true },
  { name: 'frais negatifs', input: { sell: '10', qty: '1', fees: '-2.5' }, gross: 10, net: 12.5, errors: [], valid: true },
  { name: 'achat negatif', input: { buy: '-0.50', sell: '0.30', qty: '10' }, gross: 8, net: 8, errors: [], valid: true },
  { name: 'quantite negative refusee', input: { buy: '0.10', sell: '0.20', qty: '-5' }, gross: 0, net: 0, errors: ['qty'], valid: false, codes: ['qty-negative'] },
  { name: 'quantite nulle explicite', input: { buy: '0.10', sell: '0.20', qty: '0', fees: '1' }, gross: 0, net: -1, errors: [], valid: true, zeroQuantity: true },
  { name: 'quantite vide = 1', input: { buy: '1', sell: '3' }, gross: 2, net: 2, errors: [], valid: true },
  { name: 'texte non numerique ne devient pas un gain', input: { buy: 'abc', sell: '2', qty: '3' }, gross: 0, net: 0, errors: ['buy'], valid: false },
  { name: 'virgule et point refuses', input: { buy: '1,234.5', sell: '2', qty: '1' }, gross: 0, net: 0, errors: ['buy'], valid: false },
  { name: 'espaces ignores', input: { buy: ' 1 000 ', sell: '1000', qty: '2' }, gross: 0, net: 0, errors: [], valid: true },
  { name: 'exposant non accepte', input: { buy: '1e3', sell: '1e3' }, gross: 0, net: 0, errors: ['buy', 'sell'], valid: false },
  { name: 'valeur hors borne refusee', input: { buy: '1000000001', sell: '2', qty: '1' }, gross: 0, net: 0, errors: ['buy'], valid: false, codes: ['buy-range'] },
  { name: 'nombre immense (Infinity) refuse', input: { buy: '9'.repeat(400), sell: '2' }, gross: 0, net: 0, errors: ['buy'], valid: false },
  { name: 'Infinity textuel refuse', input: { buy: 'Infinity', sell: '2' }, gross: 0, net: 0, errors: ['buy'], valid: false },
  { name: 'NaN textuel refuse', input: { buy: 'NaN', sell: '2' }, gross: 0, net: 0, errors: ['buy'], valid: false },
];

for (const { file, calc } of LOGIC) {
  for (const c of CASES) {
    const r = calc.computeMargin(c.input);
    const label = `${file} cas "${c.name}"`;
    check(`${label} : brut ${c.gross}`, Math.abs(r.gross - c.gross) < 1e-9, `(mesure ${r.gross})`);
    check(`${label} : net ${c.net}`, Math.abs(r.net - c.net) < 1e-9, `(mesure ${r.net})`);
    check(`${label} : erreurs [${c.errors.join(',')}]`,
      r.errors.join(',') === c.errors.join(','), `(mesure [${r.errors.join(',')}])`);
    check(`${label} : valide ${c.valid}`, r.valid === c.valid, `(mesure ${r.valid})`);
    if (c.codes) check(`${label} : codes [${c.codes.join(',')}]`, r.codes.join(',') === c.codes.join(','));
    if (c.zeroQuantity) check(`${label} : quantite nulle signalee`, r.zeroQuantity === true);
    check(`${label} : resultats finis`, Number.isFinite(r.gross) && Number.isFinite(r.net));
    if (!r.valid) check(`${label} : une saisie invalide ne donne jamais un gain positif`, r.gross === 0 && r.net === 0);
  }

  /* Bornes : la valeur maximale acceptee reste finie ; au-dela, refus. */
  check(`${file} : 1e9 accepte`, calc.parseAmount('1000000000').valid === true);
  check(`${file} : -1e9 accepte`, calc.parseAmount('-1000000000').valid === true);
  check(`${file} : 1e9 + 0.01 refuse`, calc.parseAmount('1000000000.01').valid === false && calc.parseAmount('1000000000.01').code === 'range');
  const extreme = calc.computeMargin({ buy: '-1000000000', sell: '1000000000', qty: '1000000000', fees: '-1000000000' });
  check(`${file} : bornes maximales -> resultat fini, jamais Infinity`,
    extreme.valid === true && Number.isFinite(extreme.gross) && Number.isFinite(extreme.net) && extreme.gross > 0);
  check(`${file} : MAX_AMOUNT expose`, calc.MAX_AMOUNT === 1e9);
}

check('parseAmount("") : vide, valide, 0', (() => {
  const p = LOGIC[0].calc.parseAmount('');
  return p.empty === true && p.valid === true && p.value === 0;
})());
check('parseAmount(null) : vide, valide, 0', (() => {
  const p = LOGIC[0].calc.parseAmount(null);
  return p.empty === true && p.valid === true && p.value === 0;
})());

/* ------------------------------------------------------------------
   Execution du script de page sur un faux DOM minimal : verifie ce que
   l'utilisateur voit et entend, pas seulement la fonction de calcul.
   ------------------------------------------------------------------ */
function loadPage(html, { lang = 'en', hasCtaBlock = false, hasObserver = true } = {}) {
  const ids = ['profit-form', ...FIELD_IDS, 'out-gross', 'out-net', 'calc-errors', 'calc-note', 'calc-example',
    ...FIELD_IDS.map((id) => `${id}-error`)];
  const elements = new Map();
  for (const id of ids) {
    elements.set(id, {
      id,
      value: '',
      textContent: '',
      attrs: {},
      listeners: {},
      setAttribute(name, value) { this.attrs[name] = String(value); },
      getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null; },
      addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); },
      fire(type, event) { for (const handler of this.listeners[type] || []) handler(event || {}); },
    });
  }
  for (const [id, value] of Object.entries({ buy: '0.60', sell: '0.90', qty: '40', fees: '1.00' })) {
    elements.get(id).value = value;
  }

  const calls = [];
  const observers = [];
  function FakeIntersectionObserver(callback, options) {
    this.callback = callback;
    this.options = options;
    this.target = null;
    this.disconnected = false;
    observers.push(this);
  }
  FakeIntersectionObserver.prototype.observe = function (target) { this.target = target; };
  FakeIntersectionObserver.prototype.disconnect = function () { this.disconnected = true; };

  const window = {
    botwowTrack(event, props) { calls.push({ event, props }); },
  };
  if (hasObserver) window.IntersectionObserver = FakeIntersectionObserver;
  const document = {
    documentElement: { lang },
    getElementById(id) { return elements.get(id) || null; },
    querySelector(selector) { return hasCtaBlock && selector === '#try .cta' ? { id: 'try-cta' } : null; },
  };
  vm.runInContext(scriptOf(html), vm.createContext({ window, document }), { filename: 'profit-calculator-inline.js' });

  return {
    elements,
    calls,
    observers,
    api: window.BOTWOW_PROFIT,
    fire(id, value) {
      const input = elements.get(id);
      if (value !== undefined) input.value = value;
      input.fire('input');
    },
    submit() { elements.get('profit-form').fire('submit', { preventDefault() {} }); },
    eventNames() { return calls.map((call) => call.event); },
  };
}

const EN_HTML = read(PAGES[0][0]);
const FR_HTML = read(PAGES[1][0]);

console.log('--- calculateur : etats du formulaire ---');
{
  const h = loadPage(EN_HTML);
  check('chargement : aucun evenement analytics emis', h.calls.length === 0);
  check('chargement : exemple prerempli calcule', h.elements.get('out-gross').textContent === '12.00' && h.elements.get('out-net').textContent === '11.00');
  check('chargement : aria-invalid=false sur les 4 champs', FIELD_IDS.every((id) => h.elements.get(id).attrs['aria-invalid'] === 'false'));
}
{
  const h = loadPage(EN_HTML);
  h.fire('buy', '0.70');
  const uses = h.calls.filter((call) => call.event === 'cta_click');
  check('utilisation : cta_click emis au premier resultat valide', uses.length === 1);
  check('utilisation : cta=calculator_use, step=calculator',
    uses[0]?.props.cta === 'calculator_use' && uses[0]?.props.step === 'calculator');
  check('utilisation : proprietes fermees (cta, step)',
    Object.keys(uses[0]?.props || {}).sort().join(',') === 'cta,step', `(${Object.keys(uses[0]?.props || {}).join(',')})`);
  h.fire('sell', '0.80');
  h.submit();
  h.fire('fees', '2');
  check('utilisation : dedoublonnee (1 seul cta_click)', h.calls.filter((call) => call.event === 'cta_click').length === 1);
}
{
  const h = loadPage(EN_HTML);
  h.fire('buy', '123456.78');
  h.fire('sell', '876543.21');
  h.fire('qty', '987');
  h.fire('fees', '654.32');
  const serialized = JSON.stringify(h.calls);
  check('analytics : aucune valeur saisie transmise',
    !/123456|876543|987|654/.test(serialized), `(${serialized})`);
}
{
  const h = loadPage(EN_HTML);
  h.fire('buy', 'abc');
  check('saisie invalide : aucun calculator_use', h.calls.length === 0);
  check('saisie invalide : sortie a 0.00, jamais un gain', h.elements.get('out-gross').textContent === '0.00' && h.elements.get('out-net').textContent === '0.00');
  check('saisie invalide : aria-invalid=true sur buy', h.elements.get('buy').attrs['aria-invalid'] === 'true');
  check('saisie invalide : message lie au champ', /Buy price/.test(h.elements.get('buy-error').textContent));
  check('saisie invalide : resume annonce', /Buy price/.test(h.elements.get('calc-errors').textContent));
  h.fire('buy', '0.10');
  check('correction : calculator_use emis une fois', h.calls.filter((call) => call.event === 'cta_click').length === 1);
}
{
  const h = loadPage(EN_HTML);
  h.fire('qty', '-5');
  check('quantite negative : erreur sur qty', h.elements.get('qty').attrs['aria-invalid'] === 'true' && /cannot be negative/.test(h.elements.get('qty-error').textContent));
  check('quantite negative : resultats a 0.00', h.elements.get('out-gross').textContent === '0.00' && h.elements.get('out-net').textContent === '0.00');
  check('quantite negative : aucun calculator_use', h.calls.length === 0);
}
{
  const h = loadPage(EN_HTML);
  h.fire('qty', '0');
  check('quantite nulle : marge brute 0.00', h.elements.get('out-gross').textContent === '0.00');
  check('quantite nulle : marge nette -1.00 (frais restants)', h.elements.get('out-net').textContent === '-1.00');
  check('quantite nulle : message clair', /Quantity is zero/.test(h.elements.get('calc-note').textContent));
  check('quantite nulle : pas une erreur', h.elements.get('calc-errors').textContent === '' && h.elements.get('qty').attrs['aria-invalid'] === 'false');
}
{
  const h = loadPage(EN_HTML);
  h.fire('buy', '1000000001');
  check('valeur hors borne : erreur sur buy', h.elements.get('buy').attrs['aria-invalid'] === 'true');
  check('valeur hors borne : resultats a 0.00', h.elements.get('out-gross').textContent === '0.00' && h.elements.get('out-net').textContent === '0.00');
}
{
  const h = loadPage(EN_HTML);
  h.fire('buy', '0,70');
  check('virgule décimale saisie : brut 8.00', h.elements.get('out-gross').textContent === '8.00', `(${h.elements.get('out-gross').textContent})`);
}
{
  const h = loadPage(FR_HTML, { lang: 'fr' });
  h.fire('buy', 'abc');
  check('FR : message en francais lie au champ', /Prix d'achat/.test(h.elements.get('buy-error').textContent));
  check('FR : sortie formatee avec virgule', h.elements.get('out-gross').textContent === '0,00', `(${h.elements.get('out-gross').textContent})`);
}

console.log('--- exposition aux CTA (distincte du clic) ---');
{
  const h = loadPage(EN_HTML, { hasCtaBlock: true });
  check('exposition : un observateur sur le bloc CTA', h.observers.length === 1 && h.observers[0].options.threshold === 0.5);
  h.observers[0].callback([{ isIntersecting: true }]);
  h.observers[0].callback([{ isIntersecting: true }]);
  const views = h.calls.filter((call) => call.event === 'offer_view');
  check('exposition : offer_view step=try emis une seule fois', views.length === 1 && views[0].props.step === 'try');
  check('exposition : aucun cta_click confondu', h.calls.filter((call) => call.event === 'cta_click').length === 0);
  check('exposition : observateur deconnecte apres mesure', h.observers[0].disconnected === true);
}
{
  const h = loadPage(EN_HTML, { hasCtaBlock: true, hasObserver: false });
  check('exposition : sans IntersectionObserver, aucune erreur', h.observers.length === 0 && h.calls.length === 0);
}

console.log('--- conformite au schema ferme du Worker ---');
{
  const ctaRow = validateEvent({
    v: 1, event: 'cta_click', page: '/guides/wow-fishing-profit-calculator/', lang: 'en',
    props: { cta: 'calculator_use', step: 'calculator', journey_id: 'j_test', source: 'direct' },
  });
  check('schema : cta_click calculator_use accepte', !!ctaRow && ctaRow.cta === 'calculator_use' && ctaRow.step === 'calculator');
  check('schema : aucune valeur financiere stockee', !!ctaRow && !('buy' in ctaRow) && !('sell' in ctaRow) && !('qty' in ctaRow) && !('fees' in ctaRow));
  const offerRow = validateEvent({
    v: 1, event: 'offer_view', page: '/guides/wow-fishing-profit-calculator/', lang: 'fr',
    props: { step: 'try', journey_id: 'j_test', source: 'direct' },
  });
  check('schema : offer_view step=try accepte', !!offerRow && offerRow.step === 'try');
  check('schema : cta_click sans cta refuse',
    validateEvent({ v: 1, event: 'cta_click', page: '/', lang: 'en', props: { step: 'calculator' } }) === null);
  check('schema : cta invalide refuse',
    validateEvent({ v: 1, event: 'cta_click', page: '/', lang: 'en', props: { cta: 'Calculator Use' } }) === null);
}

console.log('');
console.log(failures === 0 ? 'CALCULATEUR DE RENTABILITE : OK' : `CALCULATEUR DE RENTABILITE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
