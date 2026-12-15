#!/usr/bin/env node
/**
 * profit-calculator.test.mjs - regression du calculateur de rentabilite.
 *
 * Contexte : la page guides/wow-fishing-profit-calculator/ saisit des prix
 * observes par l'utilisateur. Un calculateur qui plante sur un champ vide,
 * une virgule decimale ou un texte non numerique transformerait une saisie
 * ordinaire en resultat faux ou en page morte. Ce test verrouille :
 *   1. la logique pure (parseAmount / computeMargin) executee telle qu'elle
 *      est embarquee dans la page, pas une copie ;
 *   2. les contrats de la page : 1 seul H1, canonical, hreflang en/fr/
 *      x-default, avertissement "la marge brute n'est pas un benefice net",
 *      exemple prerempli et coherence de ses sorties statiques ;
 *   3. le maillage : carte dans le hub + liens croises depuis les 2 guides.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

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

/* Logique pure : extraite de la page EN et executee en VM avec un DOM vide.
   On teste le code livre, pas une reimplementation. */
const html = read(PAGES[0][0]);
const script = (html.match(/<script id="profit-calculator-script">([\s\S]*?)<\/script>/) || [])[1] || '';
check('logique : script extractible', script.length > 0);
const context = vm.createContext({
  window: {},
  document: { getElementById: () => null, documentElement: { lang: 'en' } },
});
vm.runInContext(script, context, { filename: 'profit-calculator-inline.js' });
const calc = context.window.BOTWOW_PROFIT;
check('logique : API parseAmount/computeMargin exposee',
  !!calc && typeof calc.parseAmount === 'function' && typeof calc.computeMargin === 'function');

const CASES = [
  { name: 'champs vides', input: {}, gross: 0, net: 0, errors: [] },
  { name: 'decimales point', input: { buy: '0.60', sell: '0.90', qty: '40' }, gross: 12, net: 12, errors: [] },
  { name: 'decimales virgule', input: { buy: '0,60', sell: '0,90', qty: '40' }, gross: 12, net: 12, errors: [] },
  { name: 'frais optionnels', input: { buy: '0.60', sell: '0.90', qty: '40', fees: '1.20' }, gross: 12, net: 10.8, errors: [] },
  { name: 'frais negatifs', input: { sell: '10', qty: '1', fees: '-2.5' }, gross: 10, net: 12.5, errors: [] },
  { name: 'achat negatif', input: { buy: '-0.50', sell: '0.30', qty: '10' }, gross: 8, net: 8, errors: [] },
  { name: 'quantite negative', input: { buy: '0.10', sell: '0.20', qty: '-5' }, gross: -0.5, net: -0.5, errors: [] },
  { name: 'quantite vide = 1', input: { buy: '1', sell: '3' }, gross: 2, net: 2, errors: [] },
  { name: 'texte non numerique ignore', input: { buy: 'abc', sell: '2', qty: '3' }, gross: 6, net: 6, errors: ['buy'] },
  { name: 'virgule et point refuses', input: { buy: '1,234.5', sell: '2', qty: '1' }, gross: 2, net: 2, errors: ['buy'] },
  { name: 'espaces ignores', input: { buy: ' 1 000 ', sell: '1000', qty: '2' }, gross: 0, net: 0, errors: [] },
  { name: 'exposant non accepte', input: { buy: '1e3', sell: '1e3' }, gross: 0, net: 0, errors: ['buy', 'sell'] },
];

for (const c of CASES) {
  const r = calc.computeMargin(c.input);
  check(`cas "${c.name}" : brut ${c.gross}`,
    Math.abs(r.gross - c.gross) < 1e-9, `(mesure ${r.gross})`);
  check(`cas "${c.name}" : net ${c.net}`,
    Math.abs(r.net - c.net) < 1e-9, `(mesure ${r.net})`);
  check(`cas "${c.name}" : erreurs [${c.errors.join(',')}]`,
    r.errors.join(',') === c.errors.join(','), `(mesure [${r.errors.join(',')}])`);
}

check('parseAmount("") : vide, valide, 0', (() => {
  const p = calc.parseAmount('');
  return p.empty === true && p.valid === true && p.value === 0;
})());

console.log('');
console.log(failures === 0 ? 'CALCULATEUR DE RENTABILITE : OK' : `CALCULATEUR DE RENTABILITE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
