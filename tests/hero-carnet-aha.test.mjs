import { readFileSync } from 'node:fs';
let fail=0; const ok=(c,m)=>{console.log((c?'ok':'NOT OK')+' - '+m); if(!c)fail++;};
for(const [f,margin,illus] of [['index.html','Margin per spot = (sell − buy) × count','illustrative example'],['fr/index.html','Marge par spot = (vente − achat) × nombre','exemple illustratif']]){
 const t=readFileSync(new URL('../'+f,import.meta.url),'utf8');
 ok(t.includes('class="hero-carnet"'),f+' carnet present');
 ok(t.includes('data-cta-id="hero-carnet-demo"')&&t.includes('data-track="cta_click"'),f+' tracked demo link');
 ok(t.includes(margin),f+' margin formula');
 ok(t.includes(illus),f+' illustrative label');
 ok((t.match(/hero-carnet__n">\d/g)||[]).length===3,f+' ordered 1-2-3');
 ok(t.includes('.hero-carnet:focus-visible'),f+' focus visible');
 ok(t.includes('Planner 9')&&t.includes('Studio 29'),f+' prices unchanged present');
 ok(!/hero-carnet[^>]*>[\s\S]{0,600}24\s?h/.test(t),f+' no 24h promise in carnet');
 ok(t.includes('@keyframes carnet-spot')&&t.includes('@keyframes carnet-arrow')&&t.includes('@keyframes carnet-margin'),f+' route 1-2-3 + marge animes (boucle CSS)');
 ok(t.includes('animation:carnet-spot 9s')&&t.includes('animation-delay:1.1s')&&t.includes('animation-delay:2.2s'),f+' spots en sequence 1 puis 2 puis 3');
 ok(t.includes('@media (prefers-reduced-motion:reduce)')&&t.includes('.hero-carnet__spot,.hero-carnet__n'),f+' reduced-motion neutralise le carnet');
 ok(!/carnet-(spot|margin|gold)[^}]*width:/.test(t),f+' animation compositeur seulement (pas de width)');
 ok(t.includes('data-before-after="simulated"')&&t.includes('364')&&t.includes('322')&&t.includes('42'),f+' avant/apres simule etiquete 364->322 (-42)');
 ok(!t.includes('hero__price-value">9,00'),f+' prix hero non repete en bloc');
 ok(!t.includes('class="lang-menu" open'),f+' menu langue ferme par defaut');
 ok(t.includes('fetchpriority="high"'),f+' image hero prioritaire');
 ok(!t.includes('./buy#studio"')&&t.includes('./buy#offer-studio'),f+' ancre studio harmonisee offer-studio');
}
for(const f of ['buy.html','fr/buy.html']){
 const t=readFileSync(new URL('../'+f,import.meta.url),'utf8');
 ok(t.includes('id="offer-studio"')&&t.includes('id="studio"'),f+' offer-studio + alias studio conserve');
 ok(t.includes('href="#offer-studio"')&&!t.includes('href="#studio"'),f+' liens internes offer-studio');
 ok(t.includes('class="skip-link" href="#main"'),f+' skip-link vers main');
 ok(!t.includes('class="lang-menu" open'),f+' menu langue ferme');
 ok(t.includes('9,00 €')&&t.includes('29,00 €'),f+' prix inchanges');
}
process.exit(fail?1:0);
