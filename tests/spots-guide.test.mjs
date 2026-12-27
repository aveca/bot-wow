#!/usr/bin/env node
/**
 * tests/spots-guide.test.mjs - garde du guide « choisir ses spots »
 * (guides/choose-wow-fishing-spots/ EN + fr/guides/choose-wow-fishing-spots/ FR).
 *
 * Intent visee : « best WoW fishing spots » / « meilleurs spots de peche WoW »,
 * repondue honnetement : aucun spot universel, aucun emplacement invente,
 * methode de test chronometre, demo dite simulee, information seulement.
 * Verifie aussi la coherence hub / llms.txt / feed.xml / sitemap-guides.xml.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log('  ok   ' + name);
  else { failures += 1; console.log('  FAIL ' + name + (detail ? ' ' + detail : '')); }
}

const PAGES = [
  { rel: 'guides/choose-wow-fishing-spots/index.html', lang: 'en',
    canonical: 'https://bot-wow.com/guides/choose-wow-fishing-spots/',
    buy: '../../buy#buy', demo: '../../demo', simulated: /simulated, and labelled simulated/i,
    notBot: /not a bot/i, noConnect: /does not connect to World of Warcraft/i },
  { rel: 'fr/guides/choose-wow-fishing-spots/index.html', lang: 'fr',
    canonical: 'https://bot-wow.com/fr/guides/choose-wow-fishing-spots/',
    buy: '../../../fr/buy#buy', demo: '../../../fr/demo', simulated: /simulée, et dite simulée/i,
    notBot: /pas un bot/i, noConnect: /ne se connecte pas à World of Warcraft/i },
];

console.log('=== Guide spots : intent honnete, CTA prix, coherence ===');
for (const p of PAGES) {
  const html = read(p.rel);
  check(`${p.rel} : lang ${p.lang}`, html.includes(`<html lang="${p.lang}">`));
  check(`${p.rel} : canonical + indexable`,
    html.includes(`<link rel="canonical" href="${p.canonical}">`) &&
    html.includes('<meta name="robots" content="index,follow">'));
  check(`${p.rel} : hreflang en/fr/x-default`,
    html.includes('hreflang="en" href="https://bot-wow.com/guides/choose-wow-fishing-spots/"') &&
    html.includes('hreflang="fr" href="https://bot-wow.com/fr/guides/choose-wow-fishing-spots/"') &&
    html.includes('hreflang="x-default"'));
  check(`${p.rel} : un seul H1`, (html.match(/<h1>/g) || []).length === 1);
  const title = (html.match(/<title>(.*?)<\/title>/s) || [])[1] || '';
  const desc = (html.match(/<meta name="description" content="(.*?)">/s) || [])[1] || '';
  check(`${p.rel} : title <= 65`, title.length > 0 && title.length <= 65, `(${title.length})`);
  check(`${p.rel} : description 70-160`, desc.length >= 70 && desc.length <= 160, `(${desc.length})`);
  check(`${p.rel} : JSON-LD Article + FAQPage`,
    html.includes('"@type":"Article"') && html.includes('"@type":"FAQPage"'));
  for (const block of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let ok = true;
    try { JSON.parse(block[1]); } catch { ok = false; }
    check(`${p.rel} : bloc JSON-LD valide`, ok);
  }
  check(`${p.rel} : pas un bot, aucune connexion au jeu`,
    p.notBot.test(html) && p.noConnect.test(html));
  check(`${p.rel} : demo dite simulee`, p.simulated.test(html));
  check(`${p.rel} : prix Planner 9 / Studio 29 affiches`,
    /Planner 9/.test(html) && /Studio 29/.test(html) && /9,00 €/.test(html) && /29,00 €/.test(html));
  check(`${p.rel} : cle e-mail automatique apres paiement`,
    /email after Stripe|e-mail après confirmation du paiement Stripe/.test(html));
  check(`${p.rel} : CTA achat tracke vers buy#buy`,
    html.includes(`href="${p.buy}" data-track="cta_click"`) ||
    html.includes(`data-track="cta_click" data-cta-id="spots`) && html.includes(`href="${p.buy}"`));
  check(`${p.rel} : CTA demo tracke`, html.includes(`href="${p.demo}"`) && /data-cta-id="spots[^"]*-demo"/.test(html));
  check(`${p.rel} : aucun lien de paiement direct (checkout intact)`,
    !html.includes('buy.stripe.com'));
  check(`${p.rel} : exemple etiquete illustratif`,
    /Illustrative values|Valeurs illustratives/.test(html));
}

const hub = read('guides/index.html');
check('hub : quatre guides annonces', /four guides|Four practical guides/i.test(hub) && !/three guides/i.test(hub));
check('hub : carte spots trackee', hub.includes('href="./choose-wow-fishing-spots/"') && hub.includes('data-cta-id="hub-guide-spots"'));

const llms = read('llms.txt');
check('llms.txt : guide spots EN + FR mentionnes',
  llms.includes('https://bot-wow.com/guides/choose-wow-fishing-spots/') &&
  llms.includes('https://bot-wow.com/fr/guides/choose-wow-fishing-spots/'));

const feed = read('feed.xml');
check('feed.xml : item spots present',
  feed.includes('<link>https://bot-wow.com/guides/choose-wow-fishing-spots/</link>'));

const sitemap = read('sitemap-guides.xml');
check('sitemap-guides.xml : loc EN + FR spots avec alternates',
  sitemap.includes('<loc>https://bot-wow.com/guides/choose-wow-fishing-spots/</loc>') &&
  sitemap.includes('<loc>https://bot-wow.com/fr/guides/choose-wow-fishing-spots/</loc>') &&
  sitemap.includes('hreflang="fr" href="https://bot-wow.com/fr/guides/choose-wow-fishing-spots/"'));

console.log('');
console.log(failures === 0 ? 'GUIDE SPOTS : OK' : 'GUIDE SPOTS : ' + failures + ' ECHEC(S)');
process.exit(failures === 0 ? 0 : 1);
