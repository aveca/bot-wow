/* self-hosted-fonts.test.mjs — polices auto-hebergees, zero Google Fonts.
 *
 * Baseline 2026-12-21 : chaque page chargeait Sora 400/600/700/800/900 +
 * JetBrains Mono 400/700 depuis fonts.googleapis.com / fonts.gstatic.com
 * (2 origines tierces, CSS render-blocking + swap).
 * Ce test verrouille le remplacement par assets/fonts.css +
 * assets/fonts/*.woff2 (stockes en .b64 dans le depot, materialises
 * par scripts/build-site.mjs dans l'artefact publie).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIN_PAGES = Number(process.env.FONTS_MIN_PAGES || 50);
let checks = 0;
const failures = [];
function ok(cond, label) {
  checks++;
  if (!cond) failures.push(label);
}

function walkHtml(dir, rel = '', out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', '_site', '.wrangler', 'tests', 'scripts'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walkHtml(p, r, out);
    else if (e.name.endsWith('.html')) out.push([r, p]);
  }
  return out;
}

const pages = walkHtml(ROOT);
let withFontsCss = 0;
let withPreload = 0;
for (const [rel, p] of pages) {
  const html = fs.readFileSync(p, 'utf8');
  ok(!/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(html),
    `${rel} : reference Google Fonts residuelle`);
  const hasCss = /assets\/fonts\.css\?v=/.test(html);
  const hasPreload = /rel="preload"[^>]*assets\/fonts\/sora-latin-v17\.woff2"[^>]*as="font"/.test(html)
    || /rel="preload"[^>]*as="font"[^>]*assets\/fonts\/sora-latin-v17\.woff2"/.test(html);
  if (hasCss) withFontsCss++;
  if (hasPreload) withPreload++;
  ok(hasCss === hasPreload, `${rel} : fonts.css et preload Sora doivent aller ensemble`);
}
ok(withFontsCss >= MIN_PAGES,
  `au moins ${MIN_PAGES} pages avec fonts.css (vu : ${withFontsCss})`);

/* fonts.css : memes familles/poids que l'ancien lien Google, swap, local. */
const css = fs.readFileSync(path.join(ROOT, 'assets', 'fonts.css'), 'utf8');
ok(!/https?:\/\//.test(css), 'fonts.css : aucune URL externe');
for (const [family, weights] of [['Sora', [400, 600, 700, 800, 900]], ['JetBrains Mono', [400, 700]]]) {
  for (const w of weights) {
    ok(new RegExp(`font-family:\\s*'${family}';[^}]*font-weight:\\s*${w};`).test(css),
      `fonts.css : @font-face ${family} ${w}`);
  }
}
ok((css.match(/font-display:\s*swap;/g) || []).length >= 10,
  'fonts.css : font-display swap sur chaque @font-face');
ok(css.includes('unicode-range:'), 'fonts.css : unicode-range present (sous-ensembles paresseux)');

/* Fichiers woff2 (.b64 dans le depot) : decodage = vrai woff2. */
const expected = [
  'sora-latin-v17.woff2', 'sora-latin-ext-v17.woff2',
  'jetbrains-mono-latin-v24.woff2', 'jetbrains-mono-latin-ext-v24.woff2',
  'jetbrains-mono-cyrillic-v24.woff2',
];
let total = 0;
for (const name of expected) {
  ok(css.includes(`url(fonts/${name})`), `fonts.css reference ${name}`);
  const b64Path = path.join(ROOT, 'assets', 'fonts', `${name}.b64`);
  ok(fs.existsSync(b64Path), `assets/fonts/${name}.b64 present`);
  if (!fs.existsSync(b64Path)) continue;
  const data = Buffer.from(fs.readFileSync(b64Path, 'utf8'), 'base64');
  total += data.length;
  ok(data.subarray(0, 4).toString('latin1') === 'wOF2', `${name} : magic wOF2 apres decodage`);
  ok(data.length > 5000 && data.length < 60000, `${name} : poids raisonnable (${data.length} o)`);
}
ok(total < 120000, `poids total des polices < 120 Ko (vu : ${total} o)`);

/* Licences OFL livrees avec les polices. */
for (const lic of ['OFL-Sora.txt', 'OFL-JetBrainsMono.txt']) {
  const p = path.join(ROOT, 'assets', 'fonts', lic);
  ok(fs.existsSync(p) && fs.readFileSync(p, 'utf8').includes('SIL Open Font License'),
    `assets/fonts/${lic} : licence OFL presente`);
}

/* Build + stamp : materialisation et cache-busting branches. */
const build = fs.readFileSync(path.join(ROOT, 'scripts', 'build-site.mjs'), 'utf8');
ok(build.includes('materializeFonts'), 'build-site.mjs materialise les woff2');
ok(/\\.b64\$/.test(build), 'build-site.mjs ne publie jamais les .b64');
const versionne = fs.readFileSync(path.join(ROOT, 'scripts', 'versionne-assets.mjs'), 'utf8');
ok(versionne.includes("'fonts.css'"), 'versionne-assets.mjs stampe fonts.css');

if (failures.length) {
  console.error(`ECHEC self-hosted-fonts : ${failures.length}/${checks} checks`);
  for (const f of failures.slice(0, 30)) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`OK self-hosted-fonts : ${checks} checks, ${withFontsCss} pages auto-hebergees, `
  + `${total} o de woff2, 0 requete Google Fonts`);
