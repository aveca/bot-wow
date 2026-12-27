// Guard: getting-started EN/FR must show the aha (3 steps the player controls,
// margin formula, simulated demo + price-once CTAs) while staying information
// only — never a bot, no game connection/automation, no download/install claim.
import { readFileSync } from 'node:fs';
let ok = 0, fail = 0;
const check = (name, cond) => { if (cond) ok++; else { fail++; console.error('FAIL', name); } };
for (const [lang, path, once, sim, info] of [
  ['en', 'getting-started.html', 'once', 'simulated demo', 'Information only'],
  ['fr', 'fr/getting-started.html', 'une fois', 'démo simulée', 'Information seulement'],
]) {
  const html = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  check(lang + ' aha block once', (html.match(/data-getting-started-aha/g) || []).length === 1);
  for (const id of ['getting-started-demo', 'getting-started-planner', 'getting-started-studio']) {
    check(lang + ' ' + id + ' tracked once', (html.match(new RegExp('data-cta-id="' + id + '"', 'g')) || []).length === 1);
    check(lang + ' ' + id + ' inside aha block',
      html.indexOf('data-cta-id="' + id + '"') > html.indexOf('data-getting-started-aha'));
  }
  check(lang + ' demo CTA links demo', new RegExp('href="\\.\\/demo" data-track="cta_click" data-cta-id="getting-started-demo">[^<]*' + sim).test(html));
  check(lang + ' planner price once', html.includes('data-cta-id="getting-started-planner">Planner 9 € ' + once));
  check(lang + ' studio price once', html.includes('data-cta-id="getting-started-studio">Studio 29 € ' + once));
  check(lang + ' planner+studio link buy anchor',
    (html.match(/href="\.\/buy#buy" data-track="cta_click" data-cta-id="getting-started-(planner|studio)"/g) || []).length === 2);
  check(lang + ' margin formula shown', /\(sell − buy\) × count|\(vente − achat\) × quantité/.test(html));
  check(lang + ' information only kept', html.includes(info));
  check(lang + ' no automation-software label', !/gameplay-automation software|logiciel d’automatisation du gameplay/i.test(html));
  check(lang + ' no fishing-bot label', !/fishing bot|bot de pêche/i.test(html));
  check(lang + ' no stripe link added', !html.includes('buy.stripe.com'));
  check(lang + ' honest limits kept', /no instant download|aucun téléchargement immédiat/i.test(html));
  check(lang + ' purchase status link kept', html.includes('href="./buy"'));
}
console.log(`getting-started-aha: ${ok} ok / ${fail} fail`);
process.exit(fail ? 1 : 0);
