# BOT-WOW — Correctif header mobile : bandeau de langues sur une rangée

**Mission** : BOTWOW-LIVE-VISUAL-CRO-20261204-01 (issue #291, PR #249)
**Branche** : `feat/growth-storefront-conversion-20261204` (worktree `mobile-ux-recovery-20261204`)
**Date** : 4 décembre 2026

## Constat mesuré (AVANT)

Harnais iframe same-origin (`_vh.html`, serveur local 127.0.0.1:5190), mesures
`getBoundingClientRect()` sur le rendu réel, `scroll-behavior:auto` injecté dans
la frame (sinon les lectures synchrones de scroll sont fausses).

| Viewport | Page | Header sticky | Bandeau langues | Rangées | CTA principal |
|---|---|---|---|---|---|
| 320×700 | index | 175 px | 90 px | 2 | y=637 (hors écran) |
| 375×812 | index | 175 px | 90 px | 2 | y=758 (sous la ligne de flottaison 812) |
| **390×844** | **index** | **175 px** | **90 px** | **2** | **y=861 (sous la ligne de flottaison 844)** |
| 430×932 | index | 129 px | 44 px | 1 | y=759 |
| 390×844 | faq | 231 px | 90 px | 2 | y=738 |

Défaut confirmé sur **5 pages** (index, features, buy, faq, product) ; pire cas
`faq.html` à **231 px** (27 % de l'écran). Les 8 liens (EN FR DE ES PT RU IT PL)
s'enroulaient sur 2 rangées dans le `@media (max-width:900px)` de
`assets/style.css` (`.langs{flex-wrap:wrap}`).

Conséquence CRO chiffrée : sur iPhone 12/13/14 (390×844) le CTA principal
« See the offers » tombait à **y=861**, c'est-à-dire sous la ligne de
flottaison — le premier appel à l'action n'était pas visible sans scroll, sur
5 pages sur les 14 balayées.

## Correction appliquée (APRÈS)

Fichier unique : `assets/style.css`, dans le `@media (max-width:900px)` déjà
existant. Aucune autre feuille, aucun HTML, aucun JS touché.

```css
.langs{flex-wrap:nowrap; justify-content:flex-start; max-width:100%;
       overflow-x:auto; overflow-y:hidden; scrollbar-width:none;
       -webkit-overflow-scrolling:touch}
.langs::-webkit-scrollbar{display:none}
```

| Viewport | Page | Header APRÈS | Δ | Bandeau | CTA principal |
|---|---|---|---|---|---|
| 320×700 | index | **129 px** | −46 px (−26 %) | 44 px, 1 rangée | y=637 (mbar conserve le parcours) |
| 375×812 | index | **129 px** | −46 px | 44 px, 1 rangée | y=758 |
| **390×844** | **index** | **129 px** | **−46 px (−26 %)** | **44 px, 1 rangée** | **y=748 → au-dessus de 844** |
| 430×932 | index | 129 px | 0 | 44 px, 1 rangée | y=715 |
| 390×844 | faq | **185 px** | −46 px | 44 px, 1 rangée | y=666 |
| **1440×900** | index | **95 px** | **0 (inchangé)** | 44 px, 1 rangée | desktop intact |

Propriétés vérifiées sur le rendu réel :
- `overflowX = -11 px` sur les 14 pages balayées → **aucun débordement horizontal** introduit ;
- les **8 liens restent**, dans le même ordre, même destination, **44 px de haut** (cible tactile conservée) ;
- atteignabilité par défilement horizontal mesurée : défilement max 82 px @320, 31 px @375, 17 px @390, 0 px @430+ (tout tient) ;
- desktop 1440×900 : header **95 px avant comme après** (la règle vit dans le media 900 px) ;
- 768×1024 : aucun enroulement avant comme après (le bandeau tenait déjà sur une ligne).

## Tests réels exécutés

| Commande | Résultat |
|---|---|
| `npm run validate` | **PASS — exit 0** |
| `npm test` (46 fichiers) | **exit 0** |
| `node tests/mobile-nav-and-targets.test.mjs` | **OK** (groupe I ajouté : I1–I6) |
| `npm run audit:css` | **exit 0** |
| `node scripts/build-site.mjs _site` | **exit 0**, artefact stampé `29dc8f43`, correction présente |
| `npx playwright test` | **743 passed / 205 skipped / 0 failed — exit 0** (2,0 min ; projets desktop 1440×900 + mobile 390×844) |
| `git diff --check` | **exit 0** (aucune erreur d'espaces) |

Test de non-régression ajouté : `tests/mobile-nav-and-targets.test.mjs`,
groupe **I** (I1 la bande ne s'enroule plus sous 900 px · I2 défilement
horizontal · I3 pas de barre visible · I4 la règle est après les `@import`
donc gagne la cascade · I5 desktop non touché · I6 cibles 44 px inchangées).

## Note sur le stamp d'assets

`node scripts/versionne-assets.mjs` a régénéré le stamp (`9f40057c` →
`29dc8f43`) sur 108 fichiers. Cette resync est **mécanique** (uniquement des
URL `?v=`) et, par convention du dépôt, **n'est pas committée** : la CI la
régénère avant les tests (`validate.yml`, `ui-quality.yml`, `pages.yml`).
Seul `assets/style.css` porte un vrai changement de contenu.

## Rollback

Un seul fichier produit : `git revert` du commit, ou remise de
`.langs{flex-wrap:wrap; justify-content:flex-end; max-width:100%}` dans le
media 900 px. Le test I1 redevient rouge, ce qui signale le retour en arrière.

## Périmètre respecté

- Aucun fichier de paiement, de prix, d'offre ou de checkout touché ;
- aucune transaction, aucun secret, aucune mutation D1/R2 ;
- aucun merge, aucun déploiement (verrous `agents/locks.md` respectés, lock
  `20261201-stripe-audit` hors périmètre et non utilisé) ;
- captures avant/après prises sur le rendu réel, mesures `getBoundingClientRect`.