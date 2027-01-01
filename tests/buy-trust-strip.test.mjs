// Guard: trust strip at the payment decision point on /buy EN+FR.
// Checkouts were opened then expired with 0 charges: the refund terms lived
// only in a collapsed FAQ and the Studio card never mentioned the emailed
// key. One visible strip under the price cards must state, in both
// languages: price+once, no subscription, key sent automatically by email,
// exactly what each tier unlocks, and the displayed refund condition
// (full refund if the key cannot be delivered) with its policy link.
// No price, Payment Link or checkout change is allowed by this guard.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let failures = 0;
function check(label, ok, detail = '') {
  if (!ok) { console.error(`FAIL ${label} ${detail}`); failures += 1; }
  else console.log(`ok ${label}`);
}

const PAGES = [
  {
    file: 'buy.html',
    refundHref: './legal/refund',
    needles: ['9,00 € once', '29,00 € once', 'no subscription',
      'sent automatically by email', '12 spots + export',
      '40 spots, named lists + journal', 'full refund',
      'information only'],
  },
  {
    file: 'fr/buy.html',
    refundHref: '../legal/fr/refund',
    needles: ['9,00 € une fois', '29,00 € une fois', 'sans abonnement',
      'envoyée automatiquement par e-mail', '12 spots + export',
      '40 spots, listes nommées + journal', 'remboursement intégral',
      'information seulement'],
  },
];

for (const { file, refundHref, needles } of PAGES) {
  const html = readFileSync(join(root, file), 'utf8');
  const strips = [...html.matchAll(/<div class="buy-trust" data-buy-trust[^>]*>([\s\S]*?)<\/div>/g)];
  check(`${file}: exactly one trust strip`, strips.length === 1, `(${strips.length})`);
  const strip = strips[0]?.[1] || '';
  for (const needle of needles) {
    check(`${file}: strip states "${needle}"`, strip.includes(needle));
  }
  check(`${file}: strip links refund policy tracked`,
    strip.includes(`href="${refundHref}"`) && strip.includes('data-cta-id="buy-trust-refund"'));
  // Placement: after both price cards, before the after-payment block.
  const stripAt = html.indexOf('data-buy-trust');
  check(`${file}: strip after price cards`,
    stripAt > html.indexOf('id="studio"') && stripAt > html.indexOf('data-cta-id="studio-buy"'));
  check(`${file}: strip before after-payment block`,
    stripAt < html.indexOf('id="after-pay"'));
  // Honesty guards: no 24h promise, never labelled a fishing bot.
  check(`${file}: no 24h delivery promise in strip`, !/24\s?h/.test(strip));
  check(`${file}: no fishing-bot label`, !/fishing bot|bot de pêche/i.test(html));
  // Payment links untouched (exact current Stripe links).
  check(`${file}: planner payment link present`,
    html.includes('https://buy.stripe.com/4gM4gB62W4749MO78C63K01'));
  check(`${file}: studio payment link present`,
    html.includes('https://buy.stripe.com/eVqdRb8b4dHE6AC50u63K02'));
}

if (failures > 0) {
  console.error(`buy-trust-strip: ${failures} failure(s)`);
  process.exit(1);
}
console.log('buy-trust-strip: OK');
