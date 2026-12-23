// Guard: docs/changelog EN/FR is an archived-history page visitors still land
// on; it must turn that dead end into the notebook aha (ordered route + margin
// formula, simulated demo + price-once CTAs) while keeping the archive honest
// — information only, never a bot, no automation claim, no game connection.
import { readFileSync } from 'node:fs';
let ok = 0, fail = 0;
const check = (name, cond) => { if (cond) ok++; else { fail++; console.error('FAIL', name); } };
for (const [lang, path, once, sim, info, archived, demoHref, buyHref] of [
  ['en', 'docs/changelog.html', 'once', 'simulated demo', 'Information only', 'Archived history', '../demo', '../buy#buy'],
  ['fr', 'docs/fr/changelog.html', 'une fois', 'Démo simulée', 'Information seulement', 'Historique archivé', '../../fr/demo', '../../fr/buy#buy'],
]) {
  const html = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  check(lang + ' aha block once', (html.match(/data-changelog-aha/g) || []).length === 1);
  for (const id of ['changelog-demo', 'changelog-planner', 'changelog-studio']) {
    check(lang + ' ' + id + ' tracked once', (html.match(new RegExp('data-cta-id="' + id + '"', 'g')) || []).length === 1);
    check(lang + ' ' + id + ' inside aha block',
      html.indexOf('data-cta-id="' + id + '"') > html.indexOf('data-changelog-aha'));
  }
  check(lang + ' demo CTA links demo page',
    html.includes('href="' + demoHref + '" data-track="cta_click" data-cta-id="changelog-demo">') && html.includes(sim));
  check(lang + ' planner price once', html.includes('data-cta-id="changelog-planner">Planner 9 € ' + once));
  check(lang + ' studio price once', html.includes('data-cta-id="changelog-studio">Studio 29 € ' + once));
  check(lang + ' planner+studio link buy anchor',
    (html.match(new RegExp('href="' + buyHref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
      '" data-track="cta_click" data-cta-id="changelog-(planner|studio)"', 'g')) || []).length === 2);
  check(lang + ' margin formula shown', /\(sell − buy\) × count|\(vente − achat\) × quantité/.test(html));
  check(lang + ' information only kept', html.includes(info));
  check(lang + ' archive kept honest', html.includes(archived) && /Blizzard/.test(html));
  check(lang + ' meta carries prices', /<meta name="description" content="[^"]*Planner 9 €[^"]*Studio 29 €/.test(html));
  check(lang + ' no fishing-bot label', !/fishing bot|bot de pêche/i.test(html));
  check(lang + ' no stripe link added', !html.includes('buy.stripe.com'));
  check(lang + ' no 24h promise', !/24 ?h|24 hours|24 heures/i.test(html));
  check(lang + ' checkout prices kept', html.includes('9,00 €') && html.includes('29,00 €'));
  check(lang + ' nav demo not anchor', !html.includes('#demo"'));
}
console.log(`changelog-aha-cta: ${ok} ok / ${fail} fail`);
process.exit(fail ? 1 : 0);
