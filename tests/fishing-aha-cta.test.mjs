// Guard: fishing EN/FR is a withdrawn page visitors still land on; it must
// turn that dead end into the notebook aha (ordered route + margin formula,
// simulated demo + price-once CTAs) while keeping the withdrawal honest —
// information only, never a bot, no automation claim, no game connection.
import { readFileSync } from 'node:fs';
let ok = 0, fail = 0;
const check = (name, cond) => { if (cond) ok++; else { fail++; console.error('FAIL', name); } };
for (const [lang, path, once, sim, info, withdrawn] of [
  ['en', 'fishing.html', 'once', 'simulated demo', 'Information only', 'This page is withdrawn'],
  ['fr', 'fr/fishing.html', 'une fois', 'Démo simulée', 'Information seulement', 'Cette page est retirée'],
]) {
  const html = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  check(lang + ' aha block once', (html.match(/data-fishing-aha/g) || []).length === 1);
  for (const id of ['fishing-demo', 'fishing-planner', 'fishing-studio']) {
    check(lang + ' ' + id + ' tracked once', (html.match(new RegExp('data-cta-id="' + id + '"', 'g')) || []).length === 1);
    check(lang + ' ' + id + ' inside aha block',
      html.indexOf('data-cta-id="' + id + '"') > html.indexOf('data-fishing-aha'));
  }
  check(lang + ' demo CTA links demo', new RegExp('href="\\.\\/demo" data-track="cta_click" data-cta-id="fishing-demo">[^<]*' + sim).test(html));
  check(lang + ' planner price once', html.includes('data-cta-id="fishing-planner">Planner 9 € ' + once));
  check(lang + ' studio price once', html.includes('data-cta-id="fishing-studio">Studio 29 € ' + once));
  check(lang + ' planner+studio link buy anchor',
    (html.match(/href="\.\/buy#buy" data-track="cta_click" data-cta-id="fishing-(planner|studio)"/g) || []).length === 2);
  check(lang + ' margin formula shown', /\(sell − buy\) × count|\(vente − achat\) × quantité/.test(html));
  check(lang + ' information only kept', html.includes(info));
  check(lang + ' withdrawal kept honest', html.includes(withdrawn) && /EULA/.test(html));
  check(lang + ' meta carries prices', /<meta name="description" content="[^"]*Planner 9 €[^"]*Studio 29 €/.test(html));
  check(lang + ' no fishing-bot label', !/fishing bot|bot de pêche/i.test(html));
  check(lang + ' no stripe link added', !html.includes('buy.stripe.com'));
  check(lang + ' no 24h promise', !/24 ?h|24 hours|24 heures/i.test(html));
  check(lang + ' purchase status link kept', html.includes('href="./buy"'));
}
console.log(`fishing-aha-cta: ${ok} ok / ${fail} fail`);
process.exit(fail ? 1 : 0);
