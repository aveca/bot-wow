// Garde refonte buy+demo 2026-12-23 : couche design inline sur buy/demo
// EN+FR, planchers de lisibilite, contraste AA recalcule, prix/liens et
// honnetete inchanges. Non cablee dans package.json (front #495/#500) :
// a cabler quand ce fichier se libere.
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0;
const check = (name, cond) => { cond ? ok++ : (ko++, console.log('not ok -', name)); };
const lum = (h) => { const c = [1,3,5].map(i => parseInt(h.slice(i,i+2),16)/255)
  .map(v => v <= 0.03928 ? v/12.92 : ((v+0.055)/1.055)**2.4);
  return 0.2126*c[0] + 0.7152*c[1] + 0.0722*c[2]; };
const ratio = (a,b) => { const x=lum(a), y=lum(b);
  return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05); };
// Contraste AA (seuil 4.5 texte courant, cible interne >= 7 secondaire)
check('encre/carte >= 12', ratio('#f7f9ff','#1b2133') >= 12);
check('secondaire/carte >= 9', ratio('#d7def2','#1b2133') >= 9);
check('tertiaire/carte >= 7', ratio('#aeb8d6','#1b2133') >= 7);
check('or/carte >= 7', ratio('#ffc24b','#1b2133') >= 7);
check('texte bouton/or >= 7', ratio('#1a1205','#ffc24b') >= 7);
for (const f of ['buy.html','fr/buy.html','demo.html','fr/demo.html']) {
  const s = readFileSync(new URL('../'+f, import.meta.url), 'utf8');
  check(f+' couche presente', s.includes('data-refonte-buy-demo'));
  check(f+' une seule couche', s.split('data-refonte-buy-demo').length === 2);
  check(f+' cibles langues 44px (#501 inclus)', /body \.langs a\{min-width:44px;min-height:44px/.test(s));
  check(f+' CTA 56px', /body \.btn\{min-height:56px/.test(s));
  // Anti-recurrence e2e 2026-12-23 : sans repli, le nowrap de site.css
  // ecrasait la colonne texte du bandeau CTA demo desktop (bandeau FR
  // mesure a 1764px, CTA hors viewport).
  check(f+' boutons qui se replient', /body \.btn\{[^}]*white-space:normal/.test(s));
  check(f+' focus visible 3px', s.includes('outline:3px solid var(--bd-gold)'));
  check(f+' reduced-motion', s.includes('prefers-reduced-motion:reduce'));
  check(f+' prix 9 et 29 presents', /9[,.]00|9 €/.test(s) && /29/.test(s));
  check(f+' jamais legal bot', !/legal bot/i.test(s));
}
for (const f of ['buy.html','fr/buy.html']) {
  const s = readFileSync(new URL('../'+f, import.meta.url), 'utf8');
  check(f+' 2 liens Stripe inchanges', s.split('buy.stripe.com').length - 1 === 2);
  check(f+' CTA prix 60px pleine largeur', /body #buy \.pay-link\{width:100%;min-height:60px/.test(s));
  check(f+' inclusions 17px', s.includes('body #buy .price-card li'));
}
for (const f of ['demo.html','fr/demo.html']) {
  const s = readFileSync(new URL('../'+f, import.meta.url), 'utf8');
  check(f+' simule dit simule', /simulat/i.test(s));
  check(f+' metriques 16px', /body \.metrics\{font-size:16px\}/.test(s));
  check(f+' controles 48px', s.includes('body .ctl select{min-height:48px'));
  check(f+' legende 15px', /body \.legend\{font-size:15px/.test(s));
  check(f+' CTA demo borne 440px', s.includes('max-width:440px'));
  check(f+' bandeau demo une colonne', s.includes('body .demo-cta-band{grid-template-columns:minmax(0,1fr)}'));
  if(f.includes('demo')) check(f+' demo-close une colonne (texte companion non ecrase)', s.includes('body .demo-close{grid-template-columns:minmax(0,1fr);') && s.includes('body .demo-close-cta{justify-content:flex-start}'));
  // Anti-recurrence : sans resserrement mobile, la carte sortait du
  // premier ecran 390x844 (FR mesuree a 874px).
  check(f+' intro mobile resserree', s.includes('body .sim-banner{padding:10px 12px'));
}
console.log(`${ok} ok / ${ko} not ok`);
process.exit(ko ? 1 : 0);
