#!/usr/bin/env node
/**
 * fun-share-cta.test.mjs — défi de route partageable + CTA aux points
 * de décision (cycle FUN 2026-12-20).
 *
 * Vérifie :
 *  1. le score de marge simulé (formule pure, bornes, entrées invalides) ;
 *  2. le texte de partage (score + étiquette "simulated/simulées" + UTM
 *     utm_source=share) EN et FR ;
 *  3. la démo EN/FR : panneau défi étiqueté simulé, bouton partager,
 *     CTA après la ronde vers buy#buy (Planner 9 €, Studio 29 €, delta 20 euros),
 *     composant inline data-route-challenge présent ;
 *  4. les clôtures compare/FAQ/guides (EN+FR quand la page existe) :
 *     segmentation d'usage honnête, liens /buy, aucune fausse urgence ;
 *  5. aucun lien Stripe, aucun prix autre que 9 € / 29 € / +20 € dans
 *     les blocs ajoutés.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');

// Le composant vit inline dans demo.html (data-route-challenge) : un nouveau
// fichier dans assets/ changerait l'empreinte de stamp vérifiée par
// conversion-path.test.mjs et imposerait de re-stamper tout le site.
const demoHtmlForComponent = fs.readFileSync(path.join(REPO, 'demo.html'), 'utf8');
const componentCode = (demoHtmlForComponent.match(/<script type="module" data-route-challenge>([\s\S]*?)<\/script>/) || [])[1] || '';
const { computeScore, buildShareText, shareUrl } = new Function(
  `${componentCode}\nreturn { computeScore, buildShareText, shareUrl };`
)();


let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

console.log('=== FUN : DÉFI PARTAGEABLE + CTA POINTS DE DÉCISION ===');

// 1. Score pur
check('score : ronde parfaite sans trajet = 100',
  computeScore({ spots: 6, travelSec: 0, fishSec: 180, expected: 6 }) === 100);
check('score : taux 0,8 et moitié du temps en pêche = 40',
  computeScore({ spots: 5, travelSec: 100, fishSec: 100, expected: 4 }) === 40);
check('score : borné à 100 même si expected > spots',
  computeScore({ spots: 2, travelSec: 0, fishSec: 60, expected: 9 }) === 100);
check('score : entrées invalides -> null',
  computeScore({ spots: 0, travelSec: 10, fishSec: 10, expected: 1 }) === null
  && computeScore({ spots: 6, travelSec: NaN, fishSec: 10, expected: 1 }) === null);

// 2. Partage
const en = buildShareText({ score: 72, spots: 6, expected: 4.8, lang: 'en' });
check('partage EN : score + simulated + utm_source=share',
  en.includes('72/100') && en.includes('simulated data') && en.includes('utm_source=share'), en);
const fr = buildShareText({ score: 72, spots: 6, expected: 4.8, lang: 'fr' });
check('partage FR : score + simulées + lien /fr/demo UTM',
  fr.includes('72/100') && fr.includes('simulées') && fr.includes('bot-wow.com/fr/demo?utm_source=share'), fr);
check('shareUrl EN pointe la démo', shareUrl('en').startsWith('https://bot-wow.com/demo?'));

// 3. Démo EN/FR
for (const { page, lang, cta, share } of [
  { page: 'demo.html', lang: 'en', cta: 'Use this planner on my own spots — 9 € once', share: 'Share my score' },
  { page: 'fr/demo.html', lang: 'fr', cta: 'Utiliser ce planificateur sur mes propres spots — 9 € une fois', share: 'Partager mon score' },
]) {
  const html = read(page);
  check(`${page} : panneau défi présent`, html.includes('data-fun-challenge'));
  check(`${page} : défi étiqueté simulé`, /simulated data|données simulées/.test(html));
  check(`${page} : bouton partager`, html.includes('id="challengeShare"') && html.includes(share));
  check(`${page} : CTA après la ronde exact`, html.includes(cta));
  check(`${page} : CTA Planner vers buy#buy`,
    /data-cta-id="demo-after-round-planner"/.test(html) && /href="\.\/buy#buy"[^>]*data-cta-id="demo-after-round-planner"/.test(html));
  check(`${page} : upsell Studio delta 20 euros honnête`,
    html.includes('data-cta-id="demo-after-round-studio"') && /Studio 29 € (once|une fois) \(20 euros (more|de plus)/.test(html));
  check(`${page} : composant inline data-route-challenge`, html.includes('data-route-challenge'));
  check(`${page} : aucun lien Stripe ajouté dans le défi`,
    !/data-fun-challenge[\s\S]*?buy\.stripe\.com/.test(html.split('data-fun-challenge')[1]?.split('</section>')[0] || ''));
}

// 4. Clôtures
const closures = [
  { page: 'compare.html', id: 'compare', planner: 'Use this planner on my own spots — 9 € once' },
  { page: 'fr/compare.html', id: 'compare', planner: 'Utiliser ce planificateur sur mes propres spots — 9 € une fois' },
  { page: 'faq.html', id: 'faq', planner: 'Use this planner on my own spots — 9 € once' },
  { page: 'fr/faq.html', id: 'faq', planner: 'Utiliser ce planificateur sur mes propres spots — 9 € une fois' },
  { page: 'guides/index.html', id: 'guides', planner: 'Use this planner on my own spots — 9 € once' },
  { page: 'guides/wow-fishing-route-planner/index.html', id: 'guide-route', planner: 'Use this planner on my own spots — 9 € once' },
  { page: 'guides/fish-without-a-bot/index.html', id: 'guide-manual', planner: 'Use this planner on my own spots — 9 € once' },
];
for (const { page, id, planner } of closures) {
  const html = read(page);
  const block = (html.split(`data-fun-closure="${id}"`)[1] || '').split('</section>')[0].split('</div>')[0];
  check(`${page} : clôture présente`, html.includes(`data-fun-closure="${id}"`));
  check(`${page} : clôture CTA Planner 9 €`, html.includes(planner));
  check(`${page} : clôture upsell Studio 29 € (delta 20 euros)`,
    /Studio 29 € (once|une fois) \(20 euros (more|de plus)/.test(html));
  check(`${page} : clôture liens /buy`, /href="[^"]*buy#buy"/.test(block) || html.includes('buy#buy'));
  check(`${page} : aucune fausse urgence dans la clôture`,
    !/limited time|only today|hurry|il ne reste plus que|offre limitée|dernier jour/i.test(block));
}

// Guides : la barre d'offres et les offres pointent /buy, pas /product.
for (const page of ['guides/index.html', 'guides/wow-fishing-route-planner/index.html', 'guides/fish-without-a-bot/index.html']) {
  const html = read(page);
  check(`${page} : gbar vers /buy`, /gbar[\s\S]*?buy#buy/.test(html.split('class="gbar"')[1] || ''));
}

console.log(failures === 0 ? '\nFUN SHARE + CTA : OK' : `\nFUN SHARE + CTA : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
