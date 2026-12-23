import { readFileSync } from 'node:fs';
let ok = 0, fail = 0;
const check = (name, cond) => { if (cond) ok++; else { fail++; console.error('FAIL', name); } };
for (const [lang, path, once, sim] of [
  ['en', 'faq.html', 'once', 'simulated demo'],
  ['fr', 'fr/faq.html', 'une fois', 'démo simulée'],
]) {
  const html = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  for (const id of ['faq-answer-demo', 'faq-answer-prices', 'faq-answer-access']) {
    check(lang + ' ' + id + ' tracked once', (html.match(new RegExp('data-cta-id="' + id + '"', 'g')) || []).length === 1);
    check(lang + ' ' + id + ' inside an answer', html.indexOf('data-cta-id="' + id + '"') > html.indexOf('class="faq"') && html.indexOf('data-cta-id="' + id + '"') < html.indexOf('data-fun-closure="faq"'));
  }
  check(lang + ' demo answer links demo', new RegExp('href="\\./demo" data-track="cta_click" data-cta-id="faq-answer-demo">[^<]*' + sim).test(html));
  check(lang + ' prices answer price once', html.includes('data-cta-id="faq-answer-prices">Planner 9 € ' + once + ' · Studio 29 € ' + once));
  check(lang + ' prices+access link buy anchor', (html.match(/href="\.\/buy#buy" data-track="cta_click" data-cta-id="faq-answer-(prices|access)"/g) || []).length === 2);
  check(lang + ' no stripe link added', !html.includes('buy.stripe.com'));
  check(lang + ' information only kept', /information only|information seulement/.test(html));
  check(lang + ' close CTA kept', html.includes('data-cta-id="faq-close-planner"'));
}
console.log(`faq-answer-cta: ${ok} ok / ${fail} fail`);
process.exit(fail ? 1 : 0);
