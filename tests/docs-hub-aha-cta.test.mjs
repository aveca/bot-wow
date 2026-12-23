// Guard: the docs hub EN/FR used to present only archived references —
// no price, no body CTA, and cards contradicting the child pages that
// already carry their aha (install / changelog / known-issues / license).
// It must state today's browser notebook (spots -> route, prices ->
// margin) with tracked demo + price-once CTAs, keep the archive honesty
// and the Blizzard warning. Information only, never a bot.
import { readFileSync } from 'node:fs';
let ok = 0, fail = 0;
const check = (name, cond) => { if (cond) ok++; else { fail++; console.error('FAIL', name); } };
for (const [lang, path, once, sim, info, demoHref, buyHref] of [
  ['en', 'docs/index.html', 'once', 'simulated demo', 'information only', '../demo', '../buy'],
  ['fr', 'docs/fr/index.html', 'une fois', 'Démo simulée', 'information seulement', '../../fr/demo', '../../fr/buy'],
]) {
  const html = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  check(lang + ' aha block once', (html.match(/data-docs-hub-aha/g) || []).length === 1);
  for (const id of ['docs-hub-demo', 'docs-hub-planner', 'docs-hub-studio']) {
    check(lang + ' ' + id + ' tracked once', (html.match(new RegExp('data-cta-id="' + id + '"', 'g')) || []).length === 1);
    check(lang + ' ' + id + ' inside aha block',
      html.indexOf('data-cta-id="' + id + '"') > html.indexOf('data-docs-hub-aha'));
  }
  check(lang + ' demo CTA links demo page',
    html.includes('href="' + demoHref + '" data-track="cta_click" data-cta-id="docs-hub-demo">') && html.includes(sim));
  check(lang + ' planner price once', html.includes('data-cta-id="docs-hub-planner">Planner 9 € ' + once));
  check(lang + ' studio price once', html.includes('data-cta-id="docs-hub-studio">Studio 29 € ' + once));
  check(lang + ' planner+studio link buy without anchor',
    (html.match(new RegExp('href="' + buyHref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
      '" data-track="cta_click" data-cta-id="docs-hub-(planner|studio)"', 'g')) || []).length === 2);
  check(lang + ' no buy/demo anchor anywhere', !/href="[^"]*#(?:offre|buy|demo)/i.test(html));
  check(lang + ' margin formula shown', /\(sell − buy\) × count|\(vente − achat\) × quantité/.test(html));
  check(lang + ' information only kept', html.includes(info));
  check(lang + ' archive + Blizzard warning kept', /archived|archivée/.test(html) && /Blizzard/.test(html));
  check(lang + ' no downloadable release claim kept',
    /No current downloadable release|Aucune release téléchargeable/.test(html));
  check(lang + ' meta carries prices', /<meta name="description" content="[^"]*Planner 9 €[^"]*Studio 29 €/.test(html));
  check(lang + ' cards link the four child pages',
    ['./install', './changelog', './known-issues', './license'].every((h) => html.includes('class="card" href="' + h + '"')));
  check(lang + ' no fishing-bot label', !/fishing bot|bot de pêche/i.test(html));
  check(lang + ' no stripe link added', !html.includes('buy.stripe.com'));
  check(lang + ' no 24h promise', !/24 ?h|24 hours|24 heures/i.test(html));
  check(lang + ' purchase status link kept', html.includes('data-cta-id="purchase-status"'));
}
console.log(`docs-hub-aha-cta: ${ok} ok / ${fail} fail`);
process.exit(fail ? 1 : 0);
