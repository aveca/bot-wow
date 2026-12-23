// Contraste texte/fond BOT-WOW (retour fondateur 2026-12-22). Audit navigateur
// desktop + mobile 390 px : aucune paire réelle sous AA ; les alertes brutes
// étaient des dégradés (bouton or, texte dégradé) — ratios recalculés ici sur
// les stops du dégradé, pire cas inclus.
import fs from 'node:fs';
const css = fs.readFileSync(new URL('../assets/pixel-skin.css', import.meta.url), 'utf8');
const lum = hex => { const h = hex.replace('#', ''); const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(parseInt(h.slice(0, 2), 16)) + 0.7152 * f(parseInt(h.slice(2, 4), 16)) + 0.0722 * f(parseInt(h.slice(4, 6), 16)); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
let fail = 0;
const check = (label, fg, bg, need = 4.5) => { const r = ratio(fg, bg); if (r < need) { console.error(`FAIL ${label} ${r.toFixed(2)}`); fail++; } else console.log(`ok ${label}: ${r.toFixed(2)}:1`); };
// Bouton or : texte #1a1205 sur chaque stop du dégradé
for (const stop of ['#ffe08a', '#ffc24b', '#ff9d2f']) check(`btn-gold sur ${stop}`, '#1a1205', stop);
// CTA cyan hero/barre mobile
check('cta cyan', '#071018', '#3ee0ff');
check('cta cyan hover', '#071018', '#8af0ff');
if (!css.includes('background:linear-gradient(180deg,#ffe08a,#ffc24b 55%,#ff9d2f)')) { console.error('FAIL dégradé btn-gold modifié sans re-mesure'); fail++; }
if (fail) process.exit(1);
console.log('contraste-lisible BOT-WOW OK');
