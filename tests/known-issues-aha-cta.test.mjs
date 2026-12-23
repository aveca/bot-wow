// Guard: docs/known-issues EN/FR used to describe an old client that
// clicks, detects water and moves on its own — the opposite of the current
// offer and a ban-risk scare for high-intent visitors. It must state the
// honest current limits (your prices, simulated demo, nothing automated)
// with tracked demo + price-once CTAs. Information only, never a bot.
import { readFileSync } from 'node:fs';
let ok = 0, fail = 0;
const check = (name, cond) => { if (cond) ok++; else { fail++; console.error('FAIL', name); } };
for (const [lang, path, once, sim, info, demoHref, buyHref] of [
  ['en', 'docs/known-issues.html', 'once', 'simulated demo', 'information only', '../demo', '../buy'],
  ['fr', 'docs/fr/known-issues.html', 'une fois', 'Démo simulée', 'information seulement', '../../fr/demo', '../../fr/buy'],
]) {
  const html = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  check(lang + ' aha block once', (html.match(/data-known-issues-aha/g) || []).length === 1);
  for (const id of ['known-issues-demo', 'known-issues-planner', 'known-issues-studio']) {
    check(lang + ' ' + id + ' tracked once', (html.match(new RegExp('data-cta-id="' + id + '"', 'g')) || []).length === 1);
    check(lang + ' ' + id + ' inside aha block',
      html.indexOf('data-cta-id="' + id + '"') > html.indexOf('data-known-issues-aha'));
  }
  check(lang + ' demo CTA links demo page',
    html.includes('href="' + demoHref + '" data-track="cta_click" data-cta-id="known-issues-demo">') && html.includes(sim));
  check(lang + ' planner price once', html.includes('data-cta-id="known-issues-planner">Planner 9 € ' + once));
  check(lang + ' studio price once', html.includes('data-cta-id="known-issues-studio">Studio 29 € ' + once));
  check(lang + ' planner+studio link buy without anchor',
    (html.match(new RegExp('href="' + buyHref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
      '" data-track="cta_click" data-cta-id="known-issues-(planner|studio)"', 'g')) || []).length === 2);
  check(lang + ' no buy anchor anywhere', !/href="[^"]*#(?:offre|buy)/i.test(html));
  check(lang + ' margin formula shown', /\(sell − buy\) × count|\(vente − achat\) × quantité/.test(html));
  check(lang + ' information only kept', html.includes(info));
  check(lang + ' archive + Blizzard warning kept', /archived|archivées/.test(html) && /Blizzard/.test(html));
  check(lang + ' meta carries prices', /<meta name="description" content="[^"]*Planner 9 €[^"]*Studio 29 €/.test(html));
  check(lang + ' no fishing-bot label', !/fishing bot|bot de pêche/i.test(html));
  check(lang + ' no old-client automation claims',
    !/does not click|does not detect water|Automatic movement|ne clique pas|ne détecte pas l'eau|déplacement automatique|fishing-bot-log|MANUAL_SUSPEND|BOT_CRASH/i.test(html));
  check(lang + ' no stripe link added', !html.includes('buy.stripe.com'));
  check(lang + ' no 24h promise', !/24 ?h|24 hours|24 heures/i.test(html));
  check(lang + ' purchase status link kept', html.includes('data-cta-id="purchase-status"'));
}
console.log(`known-issues-aha-cta: ${ok} ok / ${fail} fail`);
process.exit(fail ? 1 : 0);
