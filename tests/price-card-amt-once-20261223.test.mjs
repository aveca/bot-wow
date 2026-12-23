// Garde 2026-12-23 : cartes prix index/buy (8 locales) — le libelle
// « EUR · once » etait un <small> inline colle au montant (« 9,00 €EUR »,
// retour a la ligne « once » seul, mesure navigateur reel 12:27 et 18:34 -04).
// Il doit rester une sous-ligne bloc 16px sous le prix, prix inchanges.
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0;
const check = (name, cond) => { cond ? ok++ : (ko++, console.log('not ok -', name)); };
const locales = ['', 'fr/', 'de/', 'es/', 'it/', 'pl/', 'pt-br/', 'ru/'];
for (const loc of locales) for (const page of ['index.html', 'buy.html']) {
  const f = loc + page;
  const s = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  check(f + ' aucun small EUR inline colle', !s.includes('</b> <small>EUR'));
  check(f + ' 2 sous-lignes amt-once bloc 16px',
    (s.match(/<small class="amt-once" style="display:block;font-size:16px;line-height:1\.4">EUR · [^<]+<\/small>/g) || []).length === 2);
  check(f + ' prix 9,00 et 29,00 inchanges', s.includes('<b>9,00 €</b>') && s.includes('<b>29,00 €</b>'));
}
console.log(`${ok} ok / ${ko} not ok`);
process.exit(ko ? 1 : 0);
