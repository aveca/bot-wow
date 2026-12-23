// Lisibilité absolue BOT-WOW (retour fondateur 2026-12-23 « c'est toujours
// illisible »). Mesure navigateur avant : 47–76 % des caractères < 15 px
// (home/buy/demo/features, desktop + 390 px) ; après la couche
// assets/style.css : 11–17 % hors démo (labels 14,5 px), < 13 px ≤ 2,8 %
// partout. Cette garde verrouille le plancher et les contrastes recalculés.
import fs from 'node:fs';
const css = fs.readFileSync(new URL('../assets/style.css', import.meta.url), 'utf8');
let fail = 0;
const need = (label, re) => { if (!re.test(css)) { console.error('FAIL ' + label); fail++; } else console.log('ok ' + label); };
need('corps 18px/1.65', /body\{font-size:18px;line-height:1\.65\}/);
need('plancher paragraphes 17px', /main p,section p[^{]*\{[^}]*font-size:max\(17px,1em\)/);
need('lead 18-21px', /\.lead,\.section-head p\{font-size:clamp\(18px,2\.2vw,21px\)/);
need('mesure 68ch', /main p,section p\{max-width:68ch\}/);
need('h1 grand', /h1\{font-size:clamp\(40px,6\.4vw,68px\)/);
need('CTA 56px', /\.btn\{font-size:17px;min-height:56px/);
need('inputs 17px anti-zoom iOS', /input,select,textarea\{font-size:17px\}/);
need('démo dc-sub 16px spécificité renforcée', /body \.panel \.sub,body \.demo-close \.dc-sub,body \.dim\{font-size:16px/);
// Fond plein derrière le texte : aucun flou d'arrière-plan, --glass opaque
// (était rgba(26,38,54,.55) dans theme.css, contraste non mesurable), nav
// sticky opaque (était rgba(6,7,13,.78) dans site.css).
need('backdrop-filter coupé partout', /\*\{backdrop-filter:none!important;-webkit-backdrop-filter:none!important\}/);
need('--glass opaque #131a25', /:root\{--glass:#131a25\}/);
need('nav sticky opaque', /nav\{background:#06070d\}/);
// Contrastes des tokens de la couche, recalculés (fond #06070d, panneau #121634)
const lum = hex => { const h = hex.replace('#', ''); const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(parseInt(h.slice(0, 2), 16)) + 0.7152 * f(parseInt(h.slice(2, 4), 16)) + 0.0722 * f(parseInt(h.slice(4, 6), 16)); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
for (const [label, fg, min] of [['--txt', '#f5f7ff', 12], ['--mut', '#d3dbf4', 10], ['--mut2', '#aeb8d6', 7]]) {
  if (!css.includes(fg)) { console.error(`FAIL token ${label} ${fg} absent`); fail++; continue; }
  for (const bg of ['#06070d', '#121634', '#131a25']) {
    const r = ratio(fg, bg);
    if (r < min) { console.error(`FAIL ${label} sur ${bg} ${r.toFixed(2)} < ${min}`); fail++; }
    else console.log(`ok ${label} sur ${bg}: ${r.toFixed(2)}:1`);
  }
}
if (fail) process.exit(1);
console.log('lisibilite-20261223 BOT-WOW OK');
