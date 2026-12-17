#!/usr/bin/env node
/**
 * quests-offer-e2e.test.mjs - garde-fou du test e2e du CTA `quests-offer`.
 *
 * Contexte : le CTA contextuel du panneau de quetes de /demo ne doit
 * apparaitre qu'apres 3 quetes debloquees et son clic doit emettre
 * `cta_click`. La preuve navigateur reelle vit dans
 * tests/e2e/quests-offer.spec.mjs, executee par `npm run test:e2e` (job CI
 * ui-quality, apres le build de _site et l'installation de Chromium).
 *
 * Pourquoi ce garde-fou dans `npm test` plutot que l'e2e lui-meme : la
 * chaine npm test tourne dans trois workflows AVANT le build du site et
 * l'installation du navigateur ; y lancer Playwright rendrait la suite
 * dependante d'un environnement qu'elle n'a pas. Ce test verifie donc,
 * sans navigateur, que la preuve existe, qu'elle contient les assertions
 * qui comptent (jamais avant 3, visible a 3, evenement cta_click) et
 * qu'elle reste cablee a un lanceur Playwright : elle ne peut pas pourrir
 * en silence.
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

console.log('=== CTA QUETES (quests-offer) : PREUVE E2E CABLEE ===');

const SPEC = 'tests/e2e/quests-offer.spec.mjs';
check(`${SPEC} existe`, fs.existsSync(path.join(REPO, SPEC)));
const spec = fs.existsSync(path.join(REPO, SPEC)) ? read(SPEC) : '';

// 1. La preuve porte sur le vrai CTA et les vrais evenements.
check('la preuve cible data-cta-id="quests-offer"', spec.includes('data-cta-id="quests-offer"'));
check('la preuve intercepte /api/track', spec.includes("**/api/track"));
check('la preuve exige cta_click avec cta=quests-offer', /cta_click[\s\S]*quests-offer/.test(spec));
check('la preuve exige 3 quetes avant visibilite', spec.includes("toHaveText('3')"));

// 2. La preuve verifie l'invariant "jamais avant 3" : CTA cache a l'etat
//    initial ET apres 2 quetes, visible seulement ensuite.
const hiddenChecks = spec.match(/expect\(cta\)\.toBeHidden\(\)/g) || [];
check('la preuve verifie le CTA cache au moins deux fois (0 et 2 quetes)', hiddenChecks.length >= 2, `(${hiddenChecks.length})`);
check('la preuve verifie le CTA visible apres 3 quetes', spec.includes('expect(cta).toBeVisible()'));

// 3. La preuve reste cablee a un lanceur Playwright reel.
const pkg = JSON.parse(read('package.json'));
const scripts = pkg.scripts || {};
check('npm test execute ce garde-fou', String(scripts.test || '').includes('tests/quests-offer-e2e.test.mjs'));
check('un lanceur npm dedie execute la preuve e2e', String(scripts['test:e2e:quests'] || '').includes(SPEC),
  String(scripts['test:e2e:quests'] || '(absent)'));
check('la suite e2e generale reste cablee', scripts['test:e2e'] === 'playwright test', String(scripts['test:e2e'] || '(absent)'));

// 4. Le comportement garde-fou existe bien dans le produit : le CTA est cache
//    par defaut et n'est montre qu'a partir de 3 quetes.
for (const file of ['demo.html', 'fr/demo.html']) {
  const html = read(file);
  check(`${file} : CTA quests-offer cache par defaut`,
    /id="questCta" hidden/.test(html) && html.includes('data-cta-id="quests-offer"'));
  check(`${file} : CTA mesure par cta_click`, /data-track="cta_click"[^>]*data-cta-id="quests-offer"/.test(html));
}
const demoJs = read('assets/demo.js');
check('assets/demo.js : le CTA ne se montre qu\'a partir de 3 quetes', /cta\.hidden\s*=\s*count\s*<\s*3/.test(demoJs));

console.log(failures === 0 ? '\nCTA QUETES E2E : OK' : `\nCTA QUETES E2E : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
