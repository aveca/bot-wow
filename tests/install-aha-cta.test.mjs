// Guard: docs/install EN/FR is an archived page high-intent visitors still
// land on ("how do I install it?"); it must answer with the aha — nothing to
// install, browser notebook, ordered route + margin, key emailed
// automatically — with tracked demo + price-once CTAs, while keeping the
// archive and the Blizzard warning honest. Information only, never a bot.
import { readFileSync } from 'node:fs';
let ok = 0, fail = 0;
const check = (name, cond) => { if (cond) ok++; else { fail++; console.error('FAIL', name); } };
for (const [lang, path, once, sim, info, archive, demoHref, buyHref] of [
  ['en', 'docs/install.html', 'once', 'simulated demo', 'Information only', 'archived', '../demo', '../buy#buy'],
  ['fr', 'docs/fr/install.html', 'une fois', 'Démo simulée', 'Information seulement', 'archivé', '../../fr/demo', '../../fr/buy#buy'],
]) {
  const html = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  check(lang + ' aha block once', (html.match(/data-install-aha/g) || []).length === 1);
  for (const id of ['install-demo', 'install-planner', 'install-studio']) {
    check(lang + ' ' + id + ' tracked once', (html.match(new RegExp('data-cta-id="' + id + '"', 'g')) || []).length === 1);
    check(lang + ' ' + id + ' inside aha block',
      html.indexOf('data-cta-id="' + id + '"') > html.indexOf('data-install-aha'));
  }
  check(lang + ' demo CTA links demo page',
    html.includes('href="' + demoHref + '" data-track="cta_click" data-cta-id="install-demo">') && html.includes(sim));
  check(lang + ' planner price once', html.includes('data-cta-id="install-planner">Planner 9 € ' + once));
  check(lang + ' studio price once', html.includes('data-cta-id="install-studio">Studio 29 € ' + once));
  check(lang + ' planner+studio link buy anchor',
    (html.match(new RegExp('href="' + buyHref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
      '" data-track="cta_click" data-cta-id="install-(planner|studio)"', 'g')) || []).length === 2);
  check(lang + ' margin formula shown', /\(sell − buy\) × count|\(vente − achat\) × quantité/.test(html));
  check(lang + ' nothing-to-install aha', /Nothing to install|Rien à installer/.test(html));
  check(lang + ' key emailed automatically', /key is emailed automatically|clé est envoyée automatiquement par e-mail/.test(html));
  check(lang + ' information only kept', html.includes(info));
  check(lang + ' archive kept honest', html.includes(archive) && /Blizzard/.test(html));
  check(lang + ' meta carries prices', /<meta name="description" content="[^"]*Planner 9 €[^"]*Studio 29 €/.test(html));
  check(lang + ' no licence-issuance contradiction', !/licence issuance or installation procedure is available|émission de licence ou procédure d’installation vérifiés ne sont disponibles/.test(html));
  check(lang + ' no fishing-bot label', !/fishing bot|bot de pêche/i.test(html));
  check(lang + ' no stripe link added', !html.includes('buy.stripe.com'));
  check(lang + ' no 24h promise', !/24 ?h|24 hours|24 heures/i.test(html));
  check(lang + ' purchase status link kept', html.includes('data-cta-id="purchase-status"'));
}
console.log(`install-aha-cta: ${ok} ok / ${fail} fail`);
process.exit(fail ? 1 : 0);
