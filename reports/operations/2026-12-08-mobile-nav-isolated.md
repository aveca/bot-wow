# 2026-12-08 — Navigation mobile isolée (issue #291, PR #316)

**MISSION_ID :** `BOTWOW-GROWTH-CONTINUOUS-20261208`
**REPOSITORY :** `aveca/bot-wow`
**BRANCH :** `fix/mobile-nav-isolated-20261208`
**BASE_SHA :** `a99e852ea47c1459d82524cd68b0c9e329c459a1` (`origin/main`, 2026-12-08)
**PR :** https://github.com/aveca/bot-wow/pull/316

## Problème observé (prouvé sur `main`)

`assets/site.css` : `@media(max-width:900px){.nav-links{display:none}}` et
`@media(max-width:520px){.nav-right .btn{display:none}}`. Sous 900 px, les 5
destinations de la barre (Features, How it works, Demo, FAQ, Planner & Studio)
sont inaccessibles au doigt et **aucun déclencheur** n'existe. Mesure d'origine
publiée sur #291 : `navLinksVisible: 0/5`. Aucune feuille de l'arbre `main`
ne contient `nav-menu` (`git ls-tree origin/main`).

## Amélioration unique

Isolation du lot navigation de PR #249 (déjà écrit et testé) **sans** les
Payment Links Stripe LIVE qui bloquent #249 sous human gate :

- `assets/nav-menu.css` + `assets/nav-menu.js` (repris de #249, inchangés) :
  bouton `<button>` accessible injecté (`aria-expanded`/`aria-controls`,
  libellé localisé), panneau reprenant les mêmes liens dans le même ordre vers
  les mêmes destinations ; fermeture Échap (focus rendu), clic extérieur, clic
  sur un lien ; panneau borné à la place réelle du viewport ; mouvement réduit
  respecté ; sans JS, comportement d'avant préservé.
- `scripts/mobile-nav-insert.js` : instrumentation idempotente des **66 pages**
  portant `class="nav-links"` (8 locales), `<link>` en dernière feuille du
  `<head>`, `<script defer>` en fin de `<body>`.
- `scripts/versionne-assets.mjs` : les 2 fichiers inscrits dans la liste des
  assets versionnés ; stamp appliqué `68759a32`.
- `tests/mobile-nav.test.mjs` câblé dans `npm test` + `tests/e2e/mobile-nav.spec.mjs`.

## Fichiers modifiés

115 fichiers : 2 assets neufs, 1 script d'instrumentation, 1 test node, 1 spec
e2e, `package.json`, `scripts/versionne-assets.mjs`, et 99 fichiers HTML dont le
seul écart est le stamp `?v=` (+ les 2 balises nav-menu sur les 66 pages à
barre de nav).

## Preuve de périmètre commercial

Contrôle outillé page par page : normalisation des `?v=` puis retrait des 2
balises nav-menu → **toutes les pages HTML sont identiques à `origin/main`**
(0 écart ; 66 pages instrumentées). Les 8 `buy.html` gardent leurs 2 liens
Stripe et leur avertissement de vente honnête.

## Tests réellement exécutés (Windows local, cwd = worktree de la branche)

| Commande | Résultat |
|---|---|
| `npm test` | exit 0 (suite complète, `mobile-nav.test.mjs` inclus) |
| `npm run validate` | exit 0 (`BOT-WOW validation PASS`) |
| `npm run audit:css` | exit 0, 0 token non défini |
| `node scripts/build-site.mjs _site` | exit 0, stamp `68759a32`, aucun fichier interdit |
| `node tests/mobile-nav.test.mjs` | `MENU MOBILE : OK` |
| `npx playwright test tests/e2e/mobile-nav.spec.mjs` | 16/16 passed, 3 exécutions consécutives |
| `git diff --check` | exit 0 |

## Statuts séparés

- CORRIGÉ : oui (branche).
- TESTÉ : oui (ci-dessus).
- CI : **VALIDÉE sur `1e8b64f0`** — `validate` SUCCESS, `ui-quality` SUCCESS (3m48s), `package-candidate` SUCCESS, GitGuardian SUCCESS.
- MERGE : non (agent) — le propriétaire fusionne.
- DEPLOY : non.
- LIVE : non vérifié (le correctif n'est pas en production).

## Non vérifié / limites

- Appareils physiques iOS/Android non testés (émulation Chromium).
- La vérification live n'est possible qu'après fusion + déploiement Cloudflare Pages.
- **Défaut préexistant mesuré, hors périmètre de ce lot** : à 320 px, la table de compatibilité `.cmptable` (section reveal) atteint `right=341` pour un viewport de 320 (largeur 309 px décalée), par intermittence selon le moment du reveal. Indépendant du menu (mesuré avant/après ouverture) ; non corrigé ici (une seule amélioration par cycle) ; le test e2e vérifie donc l'absence de débordement du document à partir de 360 px et, à 320 px, la containment du déclencheur et du panneau du menu.

## Risques et rollback

Risque limité au menu de navigation (CSS/JS). Rollback = revert du commit
unique ; aucune donnée ni service externe en jeu.

## Prochaine action unique

Fusion propriétaire de #316 après CI verte, puis vérification du menu mobile sur
`https://bot-wow.com/` (stamp attendu `68759a32` ou ultérieur).
