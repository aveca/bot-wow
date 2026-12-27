// Guard: compatibility EN/FR must turn the decision point ("does it work for
// me?") into the browser aha (no game version to match, margin formula,
// simulated demo + price-once CTAs) while keeping the honest matrix intact —
// information only, never a bot, no game connection/automation claim.
import { readFileSync } from 'node:fs';
let ok = 0, fail = 0;
const check = (name, cond) => { if (cond) ok++; else { fail++; console.error('FAIL', name); } };
for (const [lang, path, once, sim, info, honest] of [
  ['en', 'compatibility.html', 'once', 'simulated demo', 'Information only', 'Untested = unsupported'],
  ['fr', 'fr/compatibility.html', 'une fois', 'Démo simulée', 'Information seulement', 'Non testé = non pris en charge'],
]) {
  const html = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  check(lang + ' aha block once', (html.match(/data-compatibility-aha/g) || []).length === 1);
  for (const id of ['compatibility-demo', 'compatibility-planner', 'compatibility-studio']) {
    check(lang + ' ' + id + ' tracked once', (html.match(new RegExp('data-cta-id="' + id + '"', 'g')) || []).length === 1);
    check(lang + ' ' + id + ' inside aha block',
      html.indexOf('data-cta-id="' + id + '"') > html.indexOf('data-compatibility-aha'));
  }
  check(lang + ' demo CTA links demo', new RegExp('href="\\.\\/demo" data-track="cta_click" data-cta-id="compatibility-demo">[^<]*' + sim).test(html));
  check(lang + ' planner price once', html.includes('data-cta-id="compatibility-planner">Planner 9 € ' + once));
  check(lang + ' studio price once', html.includes('data-cta-id="compatibility-studio">Studio 29 € ' + once));
  check(lang + ' planner+studio link buy anchor',
    (html.match(/href="\.\/buy#buy" data-track="cta_click" data-cta-id="compatibility-(planner|studio)"/g) || []).length === 2);
  check(lang + ' margin formula shown', /\(sell − buy\) × count|\(vente − achat\) × quantité/.test(html));
  check(lang + ' information only kept', html.includes(info));
  check(lang + ' honest matrix kept', html.includes(honest) && html.includes('id="compatibility-rows"'));
  check(lang + ' no fishing-bot label', !/fishing bot|bot de pêche/i.test(html));
  check(lang + ' no stripe link added', !html.includes('buy.stripe.com'));
  check(lang + ' no 24h promise', !/24 ?h|24 hours|24 heures/i.test(html));
  check(lang + ' purchase status link kept', html.includes('href="./buy"'));
}
console.log(`compatibility-aha-cta: ${ok} ok / ${fail} fail`);
process.exit(fail ? 1 : 0);
