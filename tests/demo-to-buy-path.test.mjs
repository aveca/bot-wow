#!/usr/bin/env node
/**
 * demo-to-buy-path.test.mjs — garde-fou du passage demo -> offre.
 *
 * Friction mesuree le 2026-12-10 sur le build local, viewport 390x844 :
 * les liens secondaires de /demo qui annoncent les offres menaient a la
 * racine de la page d'achat. Le premier bouton Stripe s'y trouvait a
 * ~1000 px, sous le pli de 844 px (barre de navigation d'offre masquee
 * sous 520 px, barre collante masquee au repos), alors que la section
 * #buy l'amene a ~640 px. Les deux liens secondaires pointent desormais
 * vers buy#buy (URL sans extension, celle reellement servie).
 *
 * Le CTA principal suivi (data-demo-cta, bande du milieu) n'est PAS
 * modifie : il est verrouille ici tant que demo_cta_view n'a pas atteint
 * 100 affichages reels.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}

console.log('=== PARCOURS DEMO -> OFFRE (liens et ancres) ===');

for (const { demo, buy } of [
  { demo: 'demo.html', buy: 'buy.html' },
  { demo: 'fr/demo.html', buy: 'fr/buy.html' },
]) {
  const html = read(demo);

  // 1. CTA principal : verrouille, destination inchangee.
  const mainTags = [...html.matchAll(/<a\b[^>]*data-demo-cta="[^"]*"[^>]*>/g)].map((m) => m[0]);
  check(`${demo} : un seul CTA principal suivi`, mainTags.length === 1, `(${mainTags.length})`);
  const main = mainTags[0] || '';
  check(`${demo} : CTA principal vers buy#buy`, /href="\.\/buy#buy"/.test(main), main);
  check(`${demo} : CTA principal toujours demo-mid-offers`, /data-cta-id="demo-mid-offers"/.test(main), main);

  // 2. Liens secondaires d'offre : ils doivent atteindre la section des offres.
  const bottom = (html.match(/<a\b[^>]*data-cta-id="demo-offers"[^>]*>/) || [''])[0];
  check(`${demo} : lien secondaire demo-offers vers buy#buy`,
    /href="\.\/buy#buy"/.test(bottom), bottom);
  const mobile = (html.match(/<aside class="demo-mobile-offer"[\s\S]*?<\/aside>/) || [''])[0];
  check(`${demo} : barre mobile d'offres vers buy#buy`,
    /href="\.\/buy#buy"/.test(mobile), mobile.replace(/\s+/g, ' ').slice(0, 160));

  // 3. La cible d'ancre existe dans la page d'achat.
  const buyHtml = read(buy);
  check(`${buy} : la section id="buy" existe`, /id="buy"/.test(buyHtml));
}

console.log(failures === 0 ? '\nPARCOURS DEMO -> OFFRE : OK' : `\nPARCOURS DEMO -> OFFRE : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
