// Lot navigation mobile isole (issue #291) : instrumente d'un <link> nav-menu.css
// (derniere feuille du <head>) et d'un <script nav-menu.js defer> (fin de <body>)
// chaque page portant deja `class="nav-links"`.
//
// Idempotent : n'ajoute que les references absentes. Aucun lien de navigation
// n'est cree, retire ni reoriente : nav-menu.js ajoute seulement un bouton qui
// ouvre le panneau des liens DEJA presents. Aucun fichier d'achat, de paiement,
// de prix ou d'offre n'est modifie par ce script (seules les 2 references sont
// ajoutees aux pages deja comptees par `git ls-files`).
const fs = require('fs');
const { execSync } = require('child_process');

const PAGES = execSync('git ls-files "*.html"', { encoding: 'utf8' })
  .trim().split('\n').filter(Boolean);

function prefix(rel) {
  const depth = rel.split('/').length - 1;
  return depth === 0 ? './' : '../'.repeat(depth);
}

const results = [];
for (const rel of PAGES) {
  let html = fs.readFileSync(rel, 'utf8');
  if (!/class="[^"]*nav-links/.test(html)) continue;
  const up = prefix(rel);
  const before = html;

  const cssTag = `<link rel="stylesheet" href="${up}assets/nav-menu.css">`;
  const jsTag = `<script src="${up}assets/nav-menu.js" defer></script>`;

  if (!html.includes('nav-menu.css')) {
    const headEnd = html.search(/<\/head>/i);
    if (headEnd < 0) throw new Error('pas de </head> : ' + rel);
    html = html.slice(0, headEnd) + cssTag + '\n' + html.slice(headEnd);
  }

  if (!html.includes('nav-menu.js')) {
    const bodyEnd = html.search(/<\/body>/i);
    if (bodyEnd < 0) throw new Error('pas de </body> : ' + rel);
    html = html.slice(0, bodyEnd) + jsTag + '\n' + html.slice(bodyEnd);
  }

  if (html !== before) {
    fs.writeFileSync(rel, html, 'utf8');
    results.push(rel);
  }
}

console.log(`nav-menu : ${results.length} page(s) instrumentee(s)`);
for (const rel of results) console.log('  ' + rel);
