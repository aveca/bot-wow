#!/usr/bin/env node
/**
 * site-artifact.test.mjs — l'artefact publie ne doit contenir ni code
 * source, ni dependances, ni donnees de deploiement.
 *
 * Contexte : le domaine public a ete expose (worker/index.js,
 * package.json) parce que le projet Cloudflare Pages publiait la racine
 * du depot. Ce test verrouille l'invariant : l'artefact construit par
 * scripts/build-site.mjs ne contient que le site statique, et le build
 * ECHOUE si un fichier interdit y reapparait.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { denied, build, scanForbidden, FILES } from '../scripts/build-site.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
function dirname(p) { return path.dirname(p); }

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

console.log('=== ARTEFACT DU SITE (aucune fuite de source) ===');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'botwow-artifact-'));
const { out } = build(tmp);

// 1. Aucun fichier interdit dans l'artefact
const found = [];
(function walk(dir, rel = '') {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (denied(r)) { found.push(r); continue; }
    if (e.isDirectory()) walk(path.join(dir, e.name), r);
  }
})(out);
check('aucun fichier interdit dans l\'artefact', found.length === 0, `(trouve : ${found.join(', ')})`);

// 2. Les fichiers sensibles ne sont pas distribues
for (const f of ['worker/index.js', 'package.json', 'package-lock.json', 'wrangler.toml',
  'scripts/build-site.mjs', 'tests/payment-flow.test.mjs']) {
  check(`absent de l'artefact : ${f}`, !fs.existsSync(path.join(out, f)));
}

// 2b. La chaine @import de style.css est depliee dans l'artefact publie.
// Pourquoi : assets/style.css n'est qu'un shim de 7 @import. Le navigateur
// doit d'abord telecharger et parser style.css AVANT de decouvrir les
// feuilles importees : un aller-retour serialise de plus sur le chemin
// critique du rendu. Mesure Chromium mobile 390x844, 4G simulee, CPU x4 :
// LCP 2812 -> 2168 ms sur index.html avec des liens directs (-644 ms).
{
  const style = fs.readFileSync(path.join(out, 'assets', 'style.css'), 'utf8');
  check('artefact : style.css ne contient plus de @import', !/@import/.test(style));
  const order = ['theme.css', 'hero.css', 'compare.css', 'components.css', 'motion.css', 'premium.css', 'pixel-skin.css'];
  const pages = [];
  (function walk(dir, rel = '') {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), r);
      else if (e.name.endsWith('.html')) pages.push(r);
    }
  })(out);
  const bad = [];
  for (const p of pages) {
    const html = fs.readFileSync(path.join(out, p), 'utf8');
    const link = html.match(/<link\b[^>]*href="([^"]*?)assets\/style\.css\?v=[^"]*"[^>]*>/);
    if (!link) continue; // page sans <link> vers style.css : rien a deplier
    const stylePos = link.index;
    const pos = order.map((f) => html.indexOf(`assets/${f}?v=`));
    if (pos.some((x) => x === -1)) { bad.push(`${p} (lien manquant)`); continue; }
    if (!pos.every((x, i) => i === 0 || x > pos[i - 1])) { bad.push(`${p} (ordre)`); continue; }
    if (!pos.every((x) => x < stylePos)) bad.push(`${p} (style.css avant les feuilles)`);
  }
  check('artefact : toutes les pages deplient les 7 feuilles dans l\'ordre avant style.css', bad.length === 0, `(pages fautives : ${bad.slice(0, 5).join(', ')})`);
  check('artefact : index.html charge les 7 feuilles en liens directs', order.every((f) => fs.readFileSync(path.join(out, 'index.html'), 'utf8').includes(`assets/${f}?v=`)));
}

// 2c. Skip link (WCAG 2.4.7) : le CSS partage doit le rendre VISIBLE au focus
// clavier. Regression prouvee en Chromium 1440x900 : top:-48px +
// translateY(-100%) sans top:0 au focus => hauteur visible 0 px sur les
// pages qui n'ont pas d'override local (accueil, Companion, produit...).
{
  const shared = fs.readFileSync(path.join(out, 'assets', 'site.css'), 'utf8');
  const base = (shared.match(/\.skip-link\s*\{[^}]*\}/) || [''])[0];
  const focus = (shared.match(/\.skip-link:focus\s*\{[^}]*\}/) || [''])[0];
  check('skip link : cache hors ecran par defaut', /top\s*:\s*-\d/.test(base), base.trim());
  check('skip link : visible au focus clavier (top:0)', /\btop\s*:\s*0/.test(focus), focus.trim() || '(regle absente)');
}

// 3. Les pages publiques sont bien presentes
for (const f of ['index.html', 'compare.html', 'modules.html', 'demo.html', 'features.html',
  'fishing.html', 'faq.html', 'success.html', 'cancel.html', '404.html',
  'robots.txt', 'sitemap.xml', 'sitemap-commercial.xml', 'sitemap-guides.xml', 'version.txt',
  'fr/index.html', 'fr/compare.html', 'fr/modules.html',
  'guides/wow-fishing-profit-calculator/index.html', 'fr/guides/wow-fishing-profit-calculator/index.html']) {
  check(`present dans l'artefact : ${f}`, fs.existsSync(path.join(out, f)));
}

// 3a. La page commerciale indexable doit etre decouverte via robots.txt.
const commercialSitemap = fs.readFileSync(path.join(out, 'sitemap-commercial.xml'), 'utf8');
const commercialRobots = fs.readFileSync(path.join(out, 'robots.txt'), 'utf8');
const commercialPage = fs.readFileSync(path.join(out, 'docs/commercial-reset/index.html'), 'utf8');
const commercialLocs = commercialSitemap.split('<loc>').slice(1).map((part) => part.split('</loc>')[0]);
check('robots référence le sitemap commercial',
  commercialRobots.includes('Sitemap: https://bot-wow.com/sitemap-commercial.xml'));
check('sitemap commercial contient uniquement le canonical de la page commerciale',
  commercialLocs.length === 1 && commercialLocs[0] === 'https://bot-wow.com/docs/commercial-reset/');
check('page commercial-reset indexable et canonical',
  commercialPage.includes('<meta name="robots" content="index,follow">') &&
  commercialPage.includes('<link rel="canonical" href="https://bot-wow.com/docs/commercial-reset/">'));

// 3a-2. Le guide de planification est indexable et découvert via son sitemap dédié.
const guideSitemap = fs.readFileSync(path.join(out, 'sitemap-guides.xml'), 'utf8');
const guideRobots = fs.readFileSync(path.join(out, 'robots.txt'), 'utf8');
const guidePage = fs.readFileSync(path.join(out, 'guides/wow-fishing-route-planner/index.html'), 'utf8');
const guideLocs = guideSitemap.split('<loc>').slice(1).map((part) => part.split('</loc>')[0]);
const guideCanonical = 'https://bot-wow.com/guides/wow-fishing-route-planner/';
const profitCanonicals = [
  'https://bot-wow.com/guides/wow-fishing-profit-calculator/',
  'https://bot-wow.com/fr/guides/wow-fishing-profit-calculator/',
];
check('robots référence le sitemap guides',
  guideRobots.includes('Sitemap: https://bot-wow.com/sitemap-guides.xml'));
check('sitemap guides contient le guide planificateur et le calculateur de rentabilité',
  guideLocs.length === 3 && [guideCanonical, ...profitCanonicals].every((c) => guideLocs.includes(c)));
check('sitemap guides déclare les alternates hreflang en/fr/x-default du calculateur',
  guideSitemap.includes('hreflang="en" href="https://bot-wow.com/guides/wow-fishing-profit-calculator/"') &&
  guideSitemap.includes('hreflang="fr" href="https://bot-wow.com/fr/guides/wow-fishing-profit-calculator/"') &&
  guideSitemap.includes('hreflang="x-default" href="https://bot-wow.com/guides/wow-fishing-profit-calculator/"'));
check('guide indexable et canonical',
  guidePage.includes('<meta name="robots" content="index,follow">') &&
  guidePage.includes('<link rel="canonical" href="' + guideCanonical + '">'));
check('guide cible la requête et décrit un planificateur manuel',
  /WoW Fishing Route Planner/.test(guidePage) && /coordinates you enter yourself/i.test(guidePage));
check('guide exclut la connexion au jeu et l’automatisation',
  /does not connect to World of Warcraft/i.test(guidePage) &&
  /does not send clicks/i.test(guidePage) &&
  /simulated data/i.test(guidePage));
check('guide relie la démo, le compagnon et la fiche produit',
  guidePage.includes('href="../../demo.html"') &&
  guidePage.includes('href="../../companion.html"') &&
  guidePage.includes('href="../../product.html"'));

// 3a-3. Cibles tactiles du guide. Mesure navigateur du 2026-12-09
//   (viewport mobile 430x932) : la hauteur etait deja a 44px, mais les
//   liens de navigation et de pied de page mesuraient 28 a 43px de LARGE.
//   Un doigt ne peut pas viser 39px de fiable : chaque lien interactif
//   porte min-width ET min-height 44px.
const guideNavLinkRule = /min-width:\s*44px/;
const guideFooterLinkRule = /min-width:\s*44px/;
const guideNavBlock = (guidePage.match(/\.navlinks\s+a\s*\{[^}]*\}/) || [''])[0];
const guideFooterBlock = (guidePage.match(/footer\s+p\s+a\s*\{[^}]*\}/) || [''])[0];
check('guide planificateur : liens de navigation a 44px minimum en largeur ET hauteur',
  guideNavLinkRule.test(guideNavBlock) && /min-height:\s*44px/.test(guideNavBlock),
  `(bloc : ${guideNavBlock})`);
check('guide planificateur : liens du pied de page a 44px minimum en largeur ET hauteur',
  guideFooterLinkRule.test(guideFooterBlock) && /min-height:\s*44px/.test(guideFooterBlock),
  `(bloc : ${guideFooterBlock})`);

// 3b. La disponibilité du paquet doit être annoncée honnêtement avant l'achat.
const enHome = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
const frHome = fs.readFileSync(path.join(out, 'fr/index.html'), 'utf8');
check('EN : offres 9 € et 29 €, pas de Payment Link sur l’accueil',
  /9,00 €/.test(enHome) && /29,00 €/.test(enHome) && /mailto:botwow@outlook.com/.test(enHome) &&
  !/buy\.stripe\.com/.test(enHome));
check('FR : offres 9 € et 29 €, pas de Payment Link sur l’accueil',
  /9,00 €/.test(frHome) && /29,00 €/.test(frHome) && /mailto:botwow@outlook.com/.test(frHome) &&
  !/buy\.stripe\.com/.test(frHome));
check('EN : aucune promesse de livraison immédiate par e-mail',
  !/Immediately by email:\s*download link/i.test(enHome));
check('FR : aucune promesse de livraison immédiate par e-mail',
  !/Immédiatement par e-mail\s*:\s*lien de téléchargement et clé de licence/i.test(frHome));
check('EN : le badge ne présente plus v1.2.0 comme une version disponible',
  !/<b>v1\.2\.0<\/b>\s*current release/i.test(enHome));
check('EN : OG title no longer calls the active reservation a historical project', !/Historical project/.test(enHome));
check('FR : OG title no longer calls the active reservation a historical project', !/Projet historique/.test(frHome));
check('EN : homepage FAQ schema describes the two offers', /Can I buy it/.test(enHome) && /9,00 EUR once/.test(enHome));
check('FR : homepage FAQ schema describes the two offers', /Puis-je l’acheter/.test(frHome) && /9,00 EUR une fois/.test(frHome));
check('EN : homepage refuses automation under the EULA', /EULA prohibits bots/i.test(enHome));
check('FR : homepage refuses automation under the EULA', /EULA de Blizzard interdit/i.test(frHome));
check('FR : homepage has no obsolete closed-sale answer', !/Aucune offre, aucun paiement/.test(frHome));
check('FR : serveurs privés dans le bandeau ou le corps',
  /serveurs privés/i.test(frHome));

// 3c. Les pages d'achat FR/EN décrivent correctement l'absence de paquet client.
const enBuy = fs.readFileSync(path.join(out, 'buy.html'), 'utf8');
const frBuy = fs.readFileSync(path.join(out, 'fr/buy.html'), 'utf8');
check('EN buy : liens LIVE Planner et Studio',
  /mailto:botwow@outlook.com/.test(enBuy) && enBuy.includes('https://buy.stripe.com/4gM4gB62W4749MO78C63K01') && enBuy.includes('https://buy.stripe.com/eVqdRb8b4dHE6AC50u63K02'));
check('FR buy : liens LIVE Planner et Studio',
  /mailto:botwow@outlook.com/.test(frBuy) && frBuy.includes('https://buy.stripe.com/4gM4gB62W4749MO78C63K01') && frBuy.includes('https://buy.stripe.com/eVqdRb8b4dHE6AC50u63K02'));
check('FR buy : pas d’ancien avertissement de fermeture',
  !/n'achetez pas tant que la livraison n'est pas confirmée/i.test(frBuy));


// 3d. FAQ et comparaison doivent refléter l'offre bêta réellement payable.
const enFaq = fs.readFileSync(path.join(out, 'faq.html'), 'utf8');
const frFaq = fs.readFileSync(path.join(out, 'fr/faq.html'), 'utf8');
const enCompare = fs.readFileSync(path.join(out, 'compare.html'), 'utf8');
const frCompare = fs.readFileSync(path.join(out, 'fr/compare.html'), 'utf8');
check('EN FAQ : les deux offres sont nommées', /9,00 €/.test(enFaq) && /29,00 €/.test(enFaq) && !/buy\.stripe\.com/.test(enFaq));
check('FR FAQ : les deux offres sont nommées', /9,00 €/.test(frFaq) && /29,00 €/.test(frFaq) && !/buy\.stripe\.com/.test(frFaq));
check('EN FAQ : aucun message de fermeture du checkout', !/No current sale is offered|checkout is closed|do not send payment/i.test(enFaq));
check('FR FAQ : aucun message de fermeture du checkout', !/Aucune vente actuelle n'est proposée|checkout est fermé|N'envoyez aucun paiement/i.test(frFaq));
check('EN comparaison : les deux offres, sans Payment Link', /9,00 €/.test(enCompare) && /See the offers/.test(enCompare) && !/buy\.stripe\.com/.test(enCompare));
check('FR comparaison : les deux offres, sans Payment Link', /9,00 €/.test(frCompare) && /Voir les offres/.test(frCompare) && !/buy\.stripe\.com/.test(frCompare));
check('EN comparaison : aucun checkout fermé ou ancien prix cible', !/Checkout closed|No payment form is available|historical target only|No current sale/i.test(enCompare));
check('FR comparaison : aucun paiement fermé ou ancien prix cible', !/Paiement fermé|Aucun formulaire de paiement n'est disponible|ancien prix cible|Aucune vente actuelle/i.test(frCompare));

// 4. Les protections sont conservees
for (const f of ['_headers', '_redirects']) {
  check(`protection conservee : ${f}`, fs.existsSync(path.join(out, f)));
}
const redirects = fs.readFileSync(path.join(out, '_redirects'), 'utf8');
for (const p of ['/worker/*', '/package.json', '/scripts/*', '/tests/*', '/migrations/*']) {
  check(`_redirects couvre ${p}`, redirects.includes(p));
}
const headers = fs.readFileSync(path.join(out, '_headers'), 'utf8');
check('_headers impose no-store sur /worker/*', /\/worker\/\*[\s\S]{0,120}no-store/.test(headers));

// 5. Le garde-fou : (a) un fichier interdit place dans un repertoire publie
//    est filtre a la copie ; (b) le scan final detecte une fuite.
{
  const probe = path.join(REPO, 'assets', '__leak-probe__.mjs');
  fs.writeFileSync(probe, '// probe de securite\n');
  try {
    const probeOut = fs.mkdtempSync(path.join(os.tmpdir(), 'botwow-probe-'));
    const { out: probeSite } = build(probeOut);
    check('un fichier interdit place dans assets/ est filtre a la copie',
      !fs.existsSync(path.join(probeSite, 'assets', '__leak-probe__.mjs')));
    fs.rmSync(probeOut, { recursive: true, force: true });
  } finally {
    fs.rmSync(probe, { force: true });
  }

  // Le scan final doit detecter une fuite introduite apres la copie.
  const leakDir = fs.mkdtempSync(path.join(os.tmpdir(), 'botwow-leak-'));
  fs.mkdirSync(path.join(leakDir, 'worker'), { recursive: true });
  fs.writeFileSync(path.join(leakDir, 'worker', 'index.js'), '// fuite\n');
  fs.writeFileSync(path.join(leakDir, 'package.json'), '{}');
  const detected = scanForbidden(leakDir);
  check('le scan final detecte une fuite sous worker/',
    detected.some((d) => d === 'worker' || d.startsWith('worker/')), `(detecte : ${detected.join(', ')})`);
  check('le scan final detecte un package.json qui aurait fuite',
    detected.some((d) => d === 'package.json'), `(detecte : ${detected.join(', ')})`);
  fs.rmSync(leakDir, { recursive: true, force: true });
}

// 6. Le build est idempotent et reproductible
{
  const out2 = fs.mkdtempSync(path.join(os.tmpdir(), 'botwow-artifact2-'));
  build(out2);
  const a = fs.readdirSync(out).sort().join(',');
  const b = fs.readdirSync(out2).sort().join(',');
  check('deux builds produisent la meme racine', a === b);
  fs.rmSync(out2, { recursive: true, force: true });
}

fs.rmSync(tmp, { recursive: true, force: true });

console.log(failures === 0 ? '\nARTEFACT DU SITE : OK' : `\nARTEFACT DU SITE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
