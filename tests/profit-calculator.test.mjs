#!/usr/bin/env node
/* Guide rentabilite (2026-12-21, reecriture minimale de #433) :
   valeur visiteur = decision chiffree honnete en 30 s (brute/nette/invendus),
   CTA prix+once trackes, demo simulee dite simulee, jamais un bot. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
let failures = 0;
const check = (name, ok) => { console.log((ok ? '  ok   ' : '  FAIL ') + name); if (!ok) failures++; };

const en = read('guides/wow-fishing-profit-calculator/index.html');
const fr = read('fr/guides/wow-fishing-profit-calculator/index.html');
for (const [name, html, prefix] of [['EN', en, 'profit'], ['FR', fr, 'profit-fr']]) {
  check(`${name} reponse chiffree immediate 12.00/10.80/8.80`,
    html.includes('12.00') && html.includes('10.80') && html.includes('8.80'));
  check(`${name} CTA hero prix+once tracke`,
    html.includes(`data-cta-id="${prefix}-hero-planner"`) && /Planner 9 € (once|une fois)/.test(html));
  check(`${name} CTA apres calcul tracke`, html.includes(`data-cta-id="${prefix}-after-calc-planner"`));
  check(`${name} CTA close planner+studio+demo trackes`,
    html.includes(`data-cta-id="${prefix}-close-planner"`) &&
    html.includes(`data-cta-id="${prefix}-close-studio"`) &&
    html.includes(`data-cta-id="${prefix}-close-demo"`));
  check(`${name} demo simulee dite simulee`, /simul/i.test(html));
  check(`${name} jamais un bot / aucune connexion jeu`,
    /not a bot|pas un bot/.test(html) && /No connection|pas au jeu|Aucune connexion/.test(html));
  check(`${name} aucun lien Stripe / checkout direct`, !html.includes('buy.stripe.com'));
  check(`${name} analytics present`, html.includes('assets/analytics.js'));
  check(`${name} canonical + hreflang fr`, html.includes('rel="canonical"') && html.includes('hreflang="fr"'));
}
/* Logique de marge extraite de la page EN (meme code que le navigateur). */
const m = en.match(/function computeMargin\(buy,sell,qty,fees\)\{.+?;\}/);
check('computeMargin present dans la page', !!m);
if (m) {
  const computeMargin = new Function(m[0] + '; return computeMargin;')();
  const cases = [
    [0.60, 0.90, 40, 1.20, 12.00, 10.80],
    [0, 0, 1, 0, 0, 0],
    [1, 0.5, 10, 0, -5, -5],
    [0.30, 0.50, 20, 0, 4.00, 4.00],
  ];
  for (const [b, s, q, f, g, n] of cases) {
    const r = computeMargin(b, s, q, f);
    check(`marge ${b}/${s}x${q}-${f} = ${g}/${n}`, r.gross === g && r.net === n);
  }
}
/* Maillage entrant tracke. */
check('hub guides -> profit tracke', read('guides/index.html').includes('data-cta-id="hub-guide-profit"'));
check('compare -> profit tracke', read('compare.html').includes('data-cta-id="compare-guide-profit"'));
check('demo -> profit tracke (levier demo->decision)', read('demo.html').includes('data-cta-id="demo-profit-guide"'));
check('guide route -> profit tracke', read('guides/wow-fishing-route-planner/index.html').includes('data-cta-id="guide-route-close-profit"'));
check('sitemap guides EN+FR profit',
  read('sitemap-guides.xml').includes('https://bot-wow.com/guides/wow-fishing-profit-calculator/') &&
  read('sitemap-guides.xml').includes('https://bot-wow.com/fr/guides/wow-fishing-profit-calculator/'));
console.log(failures === 0 ? 'PROFIT CALCULATOR : OK' : `PROFIT CALCULATOR : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
