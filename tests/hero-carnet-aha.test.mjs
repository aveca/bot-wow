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
 ok(!t.includes('href="#studio"')&&!t.includes('buy-choice-studio'),f+' aucun mini-CTA interne redondant');
 ok(t.includes('class="skip-link" href="#main"'),f+' skip-link vers main');
 ok(!t.includes('class="lang-menu" open'),f+' menu langue ferme');
 ok(t.includes('9,00 €')&&t.includes('29,00 €'),f+' prix inchanges');
}
for(const [f,h1] of [['index.html','data-p0-hero-lisible'],['fr/index.html','data-p0-hero-lisible']]){
 const t=readFileSync(new URL('../'+f,import.meta.url),'utf8');
 ok(t.includes(h1)&&t.includes('.hero__title .word{animation:none;opacity:1;color:#ffffff'),f+' H1 visible sans animation opacite');
 ok(t.includes('brightness(1.28)'),f+' image hero eclaircie');
}
for(const [f,h1] of [['demo.html','Not a spreadsheet'],['fr/demo.html','Pas un tableur']]){
 const t=readFileSync(new URL('../'+f,import.meta.url),'utf8');
 ok(t.includes('data-p0-demo-resultat')&&t.includes(h1),f+' demo resultat pas tableur');
 ok(t.includes('table.metrics tbody{display:grid'),f+' metriques en cartes');
 ok(!t.includes('class="lang-menu" open'),f+' menu langue ferme');
}

{ // Premier paint + companion FR (2026-12-28) : motion.css ne doit plus
  // masquer le H1, la preuve hero remplit sa colonne, le FR reste en FR.
 const motion=readFileSync(new URL('../assets/motion.css',import.meta.url),'utf8');
 ok(!/\.js \.hero h1\{animation-delay/.test(motion),'motion.css: aucun delai animation H1');
 ok(!/\.js \.hero \.badge,\s*\.js \.hero h1/.test(motion),'motion.css: H1 hors entree opacity 0');
 const skin=readFileSync(new URL('../assets/pixel-skin.css',import.meta.url),'utf8');
 ok(skin.includes('.pixel-film img,'),'pixel-skin: image preuve hero pleine colonne');
 const frc=readFileSync(new URL('../fr/companion.html',import.meta.url),'utf8');
 ok(frc.includes('<html lang="fr">')&&frc.includes('rel="canonical" href="https://bot-wow.com/fr/companion"'),'fr/companion lang+canonical FR');
 ok(frc.includes('Ajouter le spot')&&frc.includes('9,00 €')&&frc.includes('29,00 €'),'fr/companion UI FR, prix inchanges');
 ok(!frc.includes('href="./assets/'),'fr/companion assets en ../');
 for(const f of ['fr/index.html','fr/demo.html','fr/buy.html']){
  const t=readFileSync(new URL('../'+f,import.meta.url),'utf8');
  ok(!t.includes('href="../companion"')&&t.includes('href="./companion"'),f+' companion FR (pas EN)');
 }
}
process.exit(fail?1:0);
