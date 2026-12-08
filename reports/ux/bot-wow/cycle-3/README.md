# BOT-WOW — cycle UX 3 (2026-12-05) — build de PUBLICATION

Rapport de la branche `fix/mobile-hero-cta-20261205`, branche de publication creee
depuis `origin/main` (`22d02fc`, PR #289 mergee le 2026-12-04). Objectif commercial unique :
augmenter les ventes BOT-WOW (mobile en priorite, aucune regression desktop).

Methode : mesures runtime reelles sur le build LIVRE, comparaison directe avec le build de BASE
mesure dans les memes conditions, corrections a la cause racine prouvée, nouvelle mesure, captures.

Aucun prix, lien Stripe/Mollie, checkout, webhook, paiement, licence, secret, binding, Worker, D1,
R2 ou DNS n'a ete modifie. Aucun deploiement n'a ete effectue. Aucun Worker.

## Les trois builds mesures (meme harnais, meme onglet in-app)

| build | serveur | racine | stamp assets | role |
|---|---|---|---|---|
| base `22d02fc` | `http://127.0.0.1:4176` | worktree detache `bot-wow-base-22d02fc`, artefact `node scripts/build-site.mjs _site` | `625a9dcd` | reference AVANT |
| mission (travail) | `http://127.0.0.1:4174` | worktree de mission `mobile-ux-recovery-20261204` | `ebc75b8a` | comparaison (porte aussi la refonte CRO de PR #249 non mergee) |
| **PUBLICATION (cette branche)** | `http://127.0.0.1:4175` | `C:\factory\worktrees\bot-wow-mobile-hero\_site` | `f09e7327` | build LIVRE, mesure ci-dessous |

Harnais : iframes de dimensions CSS exactes (320x568 … 1920x1080) servies same-origin, onglet
in-app `tab_697a116d-4bc7-4d85-9206-509ee1afba52`, `elementFromPoint` pour les tests de touche,
defilement reel par `scrollBy({behavior:'instant'})` (seule methode qui deplace reellement la page
dans ce navigateur). Le port 4173 (`vite preview`) sert un instantane fige : non utilise.

## Perimetre exact du changement

Cinq fichiers de mise en page, plus le resynchronisation des stamps et deux fichiers de test :

| fichier | correction |
|---|---|
| `assets/app.js` | `wireActionBar()` observe desormais `.hero__cta` : plus de `bar.classList.add('is-on'); return;` force sous 760 px. Repli sans `IntersectionObserver` conserve (mesure au scroll + resize). |
| `assets/site.css` | `@media (max-width:760px)` : `.mbar.is-on{display:flex}` (etait `.mbar{display:flex}`, ce qui rendait la classe inoperante). |
| `assets/pixel-skin.css` | meme regle sous 760 px (`.mbar.is-on`), sinon double defaut de meme cause. |
| `assets/premium.css` | les regles mobiles visaient `.hero-copy`, classe ABSENTE de `index.html` (le hero reel est `.pixel-hero-copy`, ligne 73). Transposees au markup reel : ordre visuel CTA avant le chapo et l'encadre legal, DOM inchange. |
| `assets/variant-c.css` | plancher du titre `clamp(28px, 8.6vw, 64px)` (etait 36 px / 10 vw) et chapo 14,5 px sous 480 px, la ou la regle gagne (la regle de `premium.css` etait inerte). |
| `assets/style.css`, `assets/demo.js`, 104 fichiers `*.html` | uniquement le stamp `?v=625a9dcd` -> `?v=f09e7327` (verifie : 0 ligne modifiee hors `?v=`) |
| `tests/action-bar.test.mjs` | 3 assertions encodaient le defaut (barre forcee) : reecrites sur la regle corrigee |
| `tests/e2e/checkout-flow.spec.mjs` | le e2e assertait l'ancienne regle mobile permanente : reecrit sur les 2 etats (repos / defile) |

Hors perimetre, volontairement :

- **`assets/lang-suggest.js` (bandeau de langue)** : exclu de cette branche. Il touche la meme zone
  que la PR #295 ouverte et en conflit de fusion garanti ; la partie bandeau est livree sur #295.
  Consequence assume et mesuree : sur CE build le bandeau mesure encore 115 px a 320 px
  (96 px a 360/390, 64 px a 768), la variante compacte de 82 px arrivera avec #295.
- Les ecarts entre `index.html` et ses declinaisons localisees (`de/`, `es/`, …) : hors perimetre.
- `.price-wrap` (mise en page des prix) : porte par PR #292, non embarque ici.

## Causes racines prouvies sur le build de base `22d02fc`

### 1. Le CTA principal est sous la ligne de flottaison sur tous les mobiles

Mesure au repos, build de base (port 4176, stamp `625a9dcd`) :

| viewport | titre (police / hauteur) | CTA haut-bas | CTA au-dessus du pli | ecart au pli |
|---|---|---|---|---|
| 320x568 | 36 px / 184 px | 1034-1102 | non | 534 px sous le pli |
| 320x640 | 36 px / 184 px | 1034-1102 | non | 462 px sous le pli |
| 360x640 | 36 px / 147 px | 951-1018 | non | 378 px sous le pli |
| 390x844 | 39 px / 159 px | 910-978 | non | 134 px sous le pli |
| 414x896 | 41,4 px / 169 px | 920-988 | non | 92 px sous le pli |
| 768x1024 | 64 px / 196 px | 679-746 | oui | — |
| 1280x800 | 75,52 px / 231 px | 780-848 | non | 48 px sous le pli (preexistant, desktop) |
| 1440x900 | 76 px / 233 px | 782-849 | oui | — |

`docScrollWidth` <= viewport sur les 8 largeurs (aucun debordement horizontal, avant comme apres).

Deux causes prouvees et corrigees ensemble : la regle d'ordre visuel mobile de `premium.css` visait
`.hero-copy` (classe de `compare.html`), donc inerte sur `index.html` ; et le plancher de 36 px de
`variant-c.css` (charge apres `premium.css`, specificite egale) ajoutait 98 px de titre a 320 px.

### 2. La barre d'achat etait visible en permanence sur mobile

Build de base, 320x640, au repos : `.mbar` `display:flex`, `is-on=true`, 85 px (top 555, bottom 640),
posee sans condition par `wireActionBar()` et affichee par le CSS quel que soit `is-on`.
Au meme moment le hero porte deja le prix (`.hero__price`) et les tarifs (`.topbar`) : la barre
etait redondante au repos et recouvrait le CTA des qu'il remontait (mesure intermediaire du cycle 2 :
62 px sur 68 px du bouton, appui sur le bord inferieur du bouton atteignant `div.mbar.is-on`).

Regle retenue, identique mobile et desktop : la barre n'apparait que lorsque le CTA du hero a
quitte l'ecran. Aucune information n'est perdue au repos.

## Apres correction — mesures du build LIVRE (port 4175, stamp `f09e7327`)

### Au repos

| viewport | titre (police / hauteur) | CTA haut-bas | CTA au-dessus du pli | mbar | touche sur le CTA (centre / bord bas) | overflowX |
|---|---|---|---|---|---|---|
| 320x568 | 28 px / 86 px | 482-550 | oui | `display:none`, `isOn=false` | `a.btn.btn-gold` / `a.btn.btn-gold` | 0 |
| 320x640 | 28 px / 86 px | 482-550 | oui | none / false | `a.btn` / `a.btn` | 0 |
| 360x640 | 30,96 px / 95 px | 472-539 | oui | none / false | `a.btn` / `a.btn` | 0 |
| 390x844 | 33,54 px / 103 px | 480-547 | oui | none / false | `a.btn` / `a.btn` | 0 |
| 414x896 | 35,60 px / 109 px | 486-554 | oui | none / false | `a.btn` / `a.btn` | 0 |
| 768x1024 | 64 px / 196 px | 679-746 | oui | none / false | `a.btn` / `a.btn` | 0 |
| 1280x800 | 75,52 px / 231 px | 780-848 | non (preexistant) | none / false | hors ecran | 0 |
| 1440x900 | 76 px / 233 px | 782-849 | oui | none / false | `a.btn` / `a.btn` | 0 |
| 1920x1080 | 76 px / 233 px | 782-849 | oui | none / false | `a.btn` / `a.btn` | 0 |

Le CTA est desormais au-dessus du pli sur les cinq largeurs mobiles (320, 360, 390, 414), y compris
sur un 320x568. La barre d'achat est masquee au repos partout, et le bouton est atteignable sur
toute sa surface (centre et bord inferieur).

### Apres defilement reel (`scrollBy({top:1400, behavior:'instant'})`)

| viewport | mbar | hauteur | lien de la barre : touche au centre |
|---|---|---|---|
| 320x568 | `flex`, `isOn=true`, top 483 | 85 px | `a.btn.btn-gold` |
| 320x640 | `flex`, `isOn=true`, top 555 | 85 px | `a.btn.btn-gold` |
| 360x640 | `flex`, `isOn=true`, top 555 | 85 px | `a.btn.btn-gold` |
| 390x844 | `flex`, `isOn=true`, top 777 | 67 px | `a.btn.btn-gold` |
| 414x896 | `flex`, `isOn=true`, top 829 | 67 px | `a.btn.btn-gold` |
| 768x1024 | `flex`, `isOn=true`, top 932 | 68 px | `a.btn.btn-gold` |
| 1280x800 | `flex`, `isOn=true`, top 708 | 68 px | `a.btn.btn-gold` |
| 1440x900 | `flex`, `isOn=true`, top 808 | 68 px | `a.btn.btn-gold` |
| 1920x1080 | `flex`, `isOn=true`, top 988 | 68 px | `a.btn.btn-gold` |

Le CTA persistant reapparait donc cliquable des que le hero quitte l'ecran, sur mobile comme sur
desktop. (Note de mesure : dans le navigateur in-app, le callback `IntersectionObserver` peut
mettre jusqu'a ~1,2 s a se declencher apres un saut de defilement unique ; le test e2e, qui attend
l'etat, verrouille ce comportement de facon deterministe.)

### Desktop : aucune difference

A 768x1024, 1280x800 et 1440x900, les mesures du build LIVRE sont identiques au build de base
(titre 64/75,52/76 px, CTA 679-746 / 780-848 / 782-849, mbar masque au repos). Les regles
corrigees sont toutes sous 760 px (et 480/768 px pour la typographie, sans changement au-dela de
480 px : 8,6 vw donne 64 px a 768 px, identique a 10 vw). Le depassement de 48 px du CTA a
1280x800 existe sur la base ET apres correction : preexistant, signale, non masque.

### Comparaison avec le build de mission (4174)

Le build de mission porte aussi la refonte responsive non mergee de PR #249, d'ou un CTA 52 px
plus bas a 768x1024 sur ce build (731 vs 679) et 33 px plus bas a 320x640 (449 vs 482, ecart egal
a la difference de bandeau de langue 82 px compacte vs 115 px non compacte). Cette branche ne
reprend volontairement que les corrections hero/barre, pour rester une suite nette de #292 sans
doublonner #249.

## Reste ouvert, mesure et NON corrige (assume, signale)

- **1280x800** : CTA a 848 px pour un pli de 800 px (48 px). Preexistant sur la base, desktop,
  cause differente (titre desktop 76 px, contenu desktop plus long). A traiter separement.
- **Cibles tactiles des liens de FAQ** (`.qa .ans a`) : 24 px mesures a 360/390 (`refund policy`,
  `support@bot-wow.com`). Conforme WCAG 2.2 SC 2.5.8 (24x24), sous la barre de confort des 44 px.
  Decision documentee dans `components.css` : laissee en l'etat, signalee. Ne pas « corriger ».
- **Police minimale mesuree** : 11,5 px (`.topbar` sous 900 px).
- **Bandeau de langue** : 115 px a 320 px sur ce build (variante compacte 82 px livree par #295).

## Commandes exactes et resultats reellement obtenus

| commande (worktree `bot-wow-mobile-hero`) | resultat |
|---|---|
| `node scripts/validate.mjs` | exit 0 |
| `node scripts/versionne-assets.mjs` | 107 fichiers, stamp `f09e7327`, `style.css`/`demo.js`: 0 changement hors `?v=` |
| `npm ci` | ok (devDependencies installees) |
| `npm test` | exit 0 — 2844 lignes `ok`, 0 echec (dont `tests/action-bar.test.mjs` 33/33 et la verification de stamp) |
| `npm run audit:css` | exit 0 |
| `node scripts/build-site.mjs _site` | artefact construit, stamp `f09e7327`, aucun fichier interdit |
| `npx playwright test` | **743 passed, 205 skipped, 0 failed, exit 0** (1,8 min) |
| `git diff --check` | exit 0,aucun probleme d'espaces |

Mesures : navigateur in-app OpenCode, onglet `tab_697a116d-4bc7-4d85-9206-509ee1afba52`, serveurs
statiques dedies 4175 (build publie) et 4176 (build de base), journalises dans
`ux-server-4175.log` / `ux-server-4176.log`.

## Captures

Cycle 3, build de publication (port 4175), rendus fideles en largeur CSS :
`local-320x568.png`, `local-320x640.png`, `local-360x640.png`, `local-390x844.png`,
`local-414x896.png`, `local-768x1024.png`, `local-1280x800.png`, `local-1440x900.png`,
`local-1920x1080.png` — dans ce dossier.

References : cycle 1 (reference avant correction) et cycle 2 (build de mission) dans
`../cycle-1/` et `../cycle-2/` du worktree de mission.

## Statuts (separes, sans invention)

- CODE : modifications dans `C:\factory\worktrees\bot-wow-mobile-hero`, artefact `_site/` reconstruit, tests locaux verts.
- COMMIT / PUSH / PR : branch `fix/mobile-hero-cta-20261205` poussee, PR ouverte vers `main` apres validation de ce rapport.
- CI : workflow `ui-quality.yml` / `validate.yml` sur la PR.
- DEPLOY : aucun. LIVE : **NOT LIVE** — aucun correctif observe en production.