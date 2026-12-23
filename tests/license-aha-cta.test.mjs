// Guard: the licence pages EN/FR used to open on "terms under
// verification" with prices in prose only — no body CTA, nav demo
// pointing at a home anchor, and no information-only statement.
// They must state the aha (one payment, one key by email, browser
// notebook: spots -> route, prices -> margin) with tracked demo +
// price-once CTAs, and keep the honest activation limits below.
// Information only, never a bot.
import { readFileSync } from 'node:fs';
let ok = 0, fail = 0;
const check = (name, cond) => { if (cond) ok++; else { fail++; console.error('FAIL', name); } };
for (const [lang, path, once, sim, info, never, demoHref, buyHref, limits] of [
  ['en', 'docs/license.html', 'once', 'simulated demo', 'information only', 'never a bot', '../demo', '../buy',
    /No machine limit, reactivation process, or key-recovery guarantee is currently confirmed/],
  ['fr', 'docs/fr/license.html', 'une fois', 'Démo simulée', 'information seulement', 'jamais un bot', '../../fr/demo', '../../fr/buy',
    /Aucune limite de machines, procédure de réactivation ou garantie de récupération de clé n'est actuellement confirmée/],
]) {
  const html = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  check(lang + ' aha block once', (html.match(/data-license-aha/g) || []).length === 1);
  for (const id of ['license-demo', 'license-planner', 'license-studio']) {
    check(lang + ' ' + id + ' tracked once', (html.match(new RegExp('data-cta-id="' + id + '"', 'g')) || []).length === 1);
    check(lang + ' ' + id + ' inside aha block',
      html.indexOf('data-cta-id="' + id + '"') > html.indexOf('data-license-aha'));
  }
  check(lang + ' demo CTA links demo page',
    html.includes('href="' + demoHref + '" data-track="cta_click" data-cta-id="license-demo">') && html.includes(sim));
  check(lang + ' planner price once', html.includes('data-cta-id="license-planner">Planner 9 € ' + once));
  check(lang + ' studio price once', html.includes('data-cta-id="license-studio">Studio 29 € ' + once));
  check(lang + ' planner+studio link buy without anchor',
    (html.match(new RegExp('href="' + buyHref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
      '" data-track="cta_click" data-cta-id="license-(planner|studio)"', 'g')) || []).length === 2);
  check(lang + ' no buy/demo anchor anywhere', !/href="[^"]*#(?:offre|buy|demo)/i.test(html));
  check(lang + ' margin formula shown', /\(sell − buy\) × count|\(vente − achat\) × quantité/.test(html));
  check(lang + ' free companion 4 spots', /Free companion: 4 spots|Compagnon gratuit : 4 spots/.test(html));
  check(lang + ' information only, never a bot', html.includes(info) && html.includes(never));
  check(lang + ' key by email after Stripe kept',
    /key is sent automatically by email after Stripe confirms|clé est envoyée automatiquement par e-mail après confirmation/.test(html));
  check(lang + ' no subscription stated', /no subscription|sans abonnement/.test(html));
  check(lang + ' honest activation limits kept', limits.test(html));
  check(lang + ' no delivery delay promise kept',
    /No delivery delay is guaranteed|Aucun délai de livraison n’est garanti/.test(html));
  check(lang + ' meta carries prices', /<meta name="description" content="[^"]*Planner 9 €[^"]*Studio 29 €/.test(html));
  check(lang + ' no fishing-bot label', !/fishing bot|bot de pêche/i.test(html));
  check(lang + ' no stripe link added', !html.includes('buy.stripe.com'));
  check(lang + ' no 24h promise', !/24 ?h|24 hours|24 heures/i.test(html));
  check(lang + ' purchase status link kept', html.includes('data-cta-id="purchase-status"'));
}
console.log(`license-aha-cta: ${ok} ok / ${fail} fail`);
process.exit(fail ? 1 : 0);
