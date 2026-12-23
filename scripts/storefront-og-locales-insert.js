// Cycle B — aperçus de partage social complets sur les pages vitrines restantes (périmètre figé).
// Idempotent : n'ajoute que les balises absentes. og:title/og:description = copie exacte des balises
// existantes ; og:url = canonical existant ; image = asset déjà servi par le dépôt (assets/pixel/og-botwow.png).
// AUCUNE invention de copie, aucune traduction, aucun fichier financier (buy/legal/docs/guides/ab/success/cancel/404 exclus).
const fs = require('fs');

const SCOPE = [
  // racine EN — pages vitrines restantes de #301
  'compatibility.html', 'fishing.html', 'getting-started.html', 'modules.html', 'roadmap.html',
  // FR (page vitrines complètes de la locale)
  'fr/compare.html', 'fr/compatibility.html', 'fr/demo.html', 'fr/faq.html', 'fr/features.html',
  'fr/fishing.html', 'fr/getting-started.html', 'fr/modules.html', 'fr/product.html', 'fr/roadmap.html',
  // autres locales : les 3 pages vitrines publiées par locale
  'de/features.html', 'de/product.html', 'de/faq.html',
  'es/features.html', 'es/product.html', 'es/faq.html',
  'it/features.html', 'it/product.html', 'it/faq.html',
  'pl/features.html', 'pl/product.html', 'pl/faq.html',
  'pt-br/features.html', 'pt-br/product.html', 'pt-br/faq.html',
  'ru/features.html', 'ru/product.html', 'ru/faq.html',
];

// Accueils localisés mesurés dégradés : twitter:card = summary_large_image annoncé SANS
// twitter:image (7 pages). #117 (OPEN, CONFLICTING) n'ajoute pas ce tag → hors chevauchement.
// Correctif minimal : UNE balise par page, asset = celui déjà utilisé par la page (lu dedans).
const HOMES = [
  'fr/index.html', 'de/index.html', 'es/index.html', 'it/index.html',
  'pl/index.html', 'pt-br/index.html', 'ru/index.html',
];
const IMG = 'https://bot-wow.com/assets/pixel/og-botwow.png';

function tag(kind, name, content) {
  return kind === 'p'
    ? `<meta property="${name}" content="${content}">`
    : `<meta name="${name}" content="${content}">`;
}

(async () => {
  const results = [];
  for (const f of SCOPE) {
    if (!fs.existsSync(f)) throw new Error('fichier du périmètre absent : ' + f);
    let h = fs.readFileSync(f, 'utf8');
    const before = h;
    const title = (h.match(/<title>([^<]*)<\/title>/i) || [])[1];
    const desc = (h.match(/<meta[^>]+name="description"[^>]*content="([^"]*)"/i) || [])[1];
    const canonical = (h.match(/<link[^>]+rel="canonical"[^>]*href="([^"]*)"/i) || [])[1];
    if (!title || !desc || !canonical) throw new Error('balise source manquante dans ' + f + ' (title/desc/canonical)');

    const lines = [];
    if (!/<meta[^>]+property="og:type"/i.test(h)) lines.push(tag('p', 'og:type', 'website'));
    if (!/<meta[^>]+property="og:site_name"/i.test(h)) lines.push(tag('p', 'og:site_name', 'BOT-WOW'));
    if (!/<meta[^>]+property="og:title"/i.test(h)) lines.push(tag('p', 'og:title', title));
    if (!/<meta[^>]+property="og:description"/i.test(h)) lines.push(tag('p', 'og:description', desc));
    if (!/<meta[^>]+property="og:url"/i.test(h)) lines.push(tag('p', 'og:url', canonical));
    if (!/<meta[^>]+property="og:image"/i.test(h)) {
      lines.push(tag('p', 'og:image', IMG));
      lines.push(tag('p', 'og:image:secure_url', IMG));
      lines.push(tag('p', 'og:image:type', 'image/png'));
      lines.push(tag('p', 'og:image:width', '1200'));
      lines.push(tag('p', 'og:image:height', '630'));
    }
    if (!/<meta[^>]+name="twitter:card"/i.test(h)) lines.push(tag('n', 'twitter:card', 'summary_large_image'));
    if (!/<meta[^>]+name="twitter:image"/i.test(h)) lines.push(tag('n', 'twitter:image', IMG));

    if (lines.length) {
      const block = lines.join('\n') + '\n';
      // insertion : après le canonical si présent, sinon après le dernier link alternate, sinon avant </head>
      const m = h.match(/<link[^>]+rel="canonical"[^>]*>\s*\n/i);
      if (m) {
        h = h.replace(m[0], m[0] + block);
      } else {
        const alts = [...h.matchAll(/<link[^>]+rel="alternate"[^>]*>\s*\n/gi)];
        if (alts.length) {
          const last = alts[alts.length - 1];
          h = h.slice(0, last.index + last[0].length) + block + h.slice(last.index + last[0].length);
        } else {
          if (!h.includes('</head>')) throw new Error('pas de </head> dans ' + f);
          h = h.replace('</head>', block + '</head>');
        }
      }
    }
    const changed = h !== before;
    if (changed) fs.writeFileSync(f, h);
    results.push({ f, added: lines.length, changed });
  }
  for (const f of HOMES) {
    if (!fs.existsSync(f)) throw new Error('fichier du périmètre absent : ' + f);
    let h = fs.readFileSync(f, 'utf8');
    const before = h;
    if (!/<meta[^>]+name="twitter:card"/i.test(h)) throw new Error('twitter:card absent dans ' + f + ' — attente non conforme');
    if (!/<meta[^>]+name="twitter:image"/i.test(h)) {
      const ownImage = (h.match(/<meta[^>]+property="og:image"[^>]*content="([^"]*)"/i) || [])[1];
      if (!ownImage) throw new Error('og:image absent dans ' + f + ' — impossible de viser le même asset');
      h = h.replace(/(<meta[^>]+name="twitter:card"[^>]*>\s*\n)/i, '$1' + tag('n', 'twitter:image', ownImage) + '\n');
    }
    const changed = h !== before;
    if (changed) fs.writeFileSync(f, h);
    results.push({ f, added: changed ? 1 : 0, changed });
  }
  const total = results.reduce((a, r) => a + r.added, 0);
  console.log('pages du périmètre :', results.length, '| balises ajoutées :', total);
  results.forEach(r => console.log('  ' + (r.changed ? 'MAJ ' : 'ok  ') + r.f + ' (+' + r.added + ')'));
  process.exit(0);
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });