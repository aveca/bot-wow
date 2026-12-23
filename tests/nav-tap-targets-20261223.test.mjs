import { readFileSync } from 'node:fs';
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok' : 'NOT OK') + ' - ' + m); if (!c) fail++; };
// Garde 2026-12-23 : selecteur de langue mesure 30-35x32 px / 12 px sur
// desktop (buy/demo/features/compare/faq EN+FR), sous le plancher tactile
// 44 px. Le bloc inline par page verrouille 44x44 / 14 px + focus visible,
// sans toucher aux assets (aucun re-stamp). Mesure navigateur : avant
// 30-35x32, apres 44x44, debordement horizontal 0 (desktop + 390 px).
const pages = ['buy.html', 'demo.html', 'features.html', 'compare.html', 'faq.html',
  'fr/buy.html', 'fr/demo.html', 'fr/features.html', 'fr/compare.html', 'fr/faq.html'];
for (const f of pages) {
  const t = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  ok(t.includes('body .langs a{min-width:44px;min-height:44px'), f + ' langues >= 44x44');
  ok(t.includes('justify-content:center;font-size:14px}'), f + ' langues 14 px');
  ok(t.includes('body .langs a:focus-visible{outline:3px'), f + ' focus langue visible');
  ok(t.includes('Planner 9') && t.includes('Studio 29'), f + ' prix 9/29 presents');
}
for (const f of ['demo.html', 'fr/demo.html']) {
  const t = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  ok(t.includes('body .ctl select{min-height:44px'), f + ' select demo >= 44 px');
  ok(t.includes('body .ctl input[type="range"]{min-height:44px}'), f + ' range demo >= 44 px');
  ok(t.includes('body .capture-consent input[type="checkbox"]{width:24px;height:24px'), f + ' checkbox consentement 24 px');
  ok(/simulat/i.test(t), f + ' demo dite simulee');
}
process.exit(fail ? 1 : 0);
