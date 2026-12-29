import fs from 'node:fs';
const read=(p)=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
let fail=0; const ok=(n,c)=>{console.log((c?'ok ':'FAIL ')+n); if(!c)fail++;};
const css=read('assets/pixel-skin.css');
ok('badge prix statique, jamais coupé sous header',css.includes('.price-tag{\n  position:static;')&&css.includes('margin:0 auto 18px'));
ok('cartes prix égales',css.includes('.price-card{display:flex;flex-direction:column}')&&css.includes('.price-card .price-includes{flex:1}'));
for(const p of ['buy.html','fr/buy.html']){const h=read(p);ok(p+' mini-CTA redondants absents',!h.includes('buy-choice-planner')&&!h.includes('buy-choice-studio'));ok(p+' Studio rempli comme Planner',(h.match(/price-includes/g)||[]).length>=2&&h.split('id="offer-studio"')[1].split('</article>')[0].split('<li>').length===3);ok(p+' prix/Stripe présents',h.includes('9,00 €')&&h.includes('29,00 €')&&h.includes('buy.stripe.com/'));}
const fr=read('fr/companion.html');
ok('companion FR accès gratuit en français',fr.includes('state.tier === "free" ? "Gratuit"')&&!fr.includes('Accès actuel : ${state.tier}'));
ok('companion FR dates françaises',fr.includes('toLocaleDateString("fr-FR"')&&fr.includes('fmtDateFr(stats.last.date)'));
ok('companion FR décimales virgule',fr.includes('toLocaleString("fr-FR"')&&fr.includes('fmtFr(dist)')&&fr.includes('avant frais et trajets'));
ok('companion FR bouton plafond désactivé',fr.includes('id="spot-add"')&&fr.includes('$("spot-add").disabled = atCap')&&fr.includes('Plafond atteint (${cap()})'));
for(const p of ['index.html','fr/index.html']){const h=read(p);ok(p+' hero sans placeholder vide',h.includes('<b data-tour-spots>4</b>')&&h.includes('<b data-tour-distance>104</b>')&&h.includes('<polyline'));ok(p+' gain expliqué sans promesse',/before fees and travel|avant frais et trajets/.test(h)&&/not a guaranteed profit|pas un gain garanti/.test(h));}
process.exit(fail?1:0);
