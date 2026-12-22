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
}
process.exit(fail?1:0);
