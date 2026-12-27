import { readFileSync } from 'node:fs';
let ok = 0, fail = 0;
const check = (name, cond) => { if (cond) ok++; else { fail++; console.error('FAIL', name); } };
for (const [lang, path, once, sim] of [
  ['en', 'demo.html', 'once', 'simulated'],
  ['fr', 'fr/demo.html', 'une fois', 'simulée'],
]) {
  const html = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const strip = html.match(/<div data-demo-metrics-cta[\s\S]*?<\/div>/)?.[0] || '';
  check(lang + ' strip present', strip.length > 0);
  check(lang + ' strip after metrics table', html.indexOf('class="metrics"') < html.indexOf('data-demo-metrics-cta'));
  check(lang + ' strip before challenge', html.indexOf('data-demo-metrics-cta') < html.indexOf('data-fun-challenge'));
  check(lang + ' planner price once', strip.includes('Planner 9 € ' + once));
  check(lang + ' studio price once', strip.includes('Studio 29 € ' + once));
  check(lang + ' simulated said', strip.includes(sim));
  check(lang + ' planner tracked', strip.includes('data-cta-id="demo-metrics-planner"'));
  check(lang + ' studio tracked', strip.includes('data-cta-id="demo-metrics-studio"'));
  check(lang + ' links to buy anchor', (strip.match(/href="\.\/buy#buy"/g) || []).length === 2);
  check(lang + ' no stripe link added', !strip.includes('buy.stripe.com'));
  check(lang + ' mobile offer unique id', html.includes('data-cta-id="demo-mobile-offers"'));
  check(lang + ' purchase-status only nav', (html.match(/data-cta-id="purchase-status"/g) || []).length === 1);
  check(lang + ' mobile once wording', /demo-mobile-offer__price"><strong>Planner 9,00 € (once|une fois)<\/strong>/.test(html));
}
console.log(`demo-metrics-cta: ${ok} ok / ${fail} fail`);
process.exit(fail ? 1 : 0);
