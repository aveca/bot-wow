# Cycle d'amélioration — aperçus de partage localisés + navigation/mesures réelles (mission 8 h)

**Mission** : `BOTWOW-8H-GROWTH-OPENBROWSER-20261206` (amélioration autonome et continue, une seule amélioration vérifiable par cycle, navigateur réel obligatoire).
**Date** : 2026-12-06. **Règle tenue** : une seule amélioration vérifiable par cycle ; statuts CODE / COMMIT / PUSH / PR / CI / MERGE / DEPLOY / LIVE / REVENUE séparés en permanence.
**Avertissement de durée** : la session réelle de travail documentée ci-dessous couvre environ **1 h 50** (08:05 → ~10:00 heure locale, 2026-12-06), **pas 8 h**. Aucune durée n'est prétendue sans exécution continue réelle.

## 1. OBSERVE — navigation réelle + mesures AVANT (LIVE, vrai navigateur)

- **Navigateur in-app réel** : `https://bot-wow.com/` chargée (titre live conforme, **0 erreur console**, 32 requêtes, capture conservée).
- **Matrice viewports réelle** (Playwright Chromium, 8 pages × 320×720 / 375×812 / 390×844 / 1440×900 = **32 mesures**) : **0 overflow horizontal**, **0 erreur console cumulée**, barre `.mbar` fixe en bas sur mobile (h=67-85 px) et masquée en desktop (comportement attendu). Captures aux 5 états exigés (scroll 0 / 500 / 900 / milieu / footer) pour les 4 viewports sur l'accueil.
- **Inventaire OG/Twitter LIVE complet** (90 pages HTML du sitemap, toutes HTTP 200, base servie stamp `625a9dcd`, lecture seule) : **75 pages sans `og:image`**, **81 sans carte Twitter**, **7 accueils localisés annonçant `twitter:card=summary_large_image` sans `twitter:image`** (carte dégradée garantie).
- **Cycle A (défaut signalé « CTA du hero masqués par la barre sticky ») : NON reproduit** — `/` et `/features.html` à 320×720, scrolls 0/300/900 : 12-14 CTA visibles, **0 occlusion** par élément fixed/sticky, 0 overflow. Le correctif associé vit dans PR #299 (non mergée, non déployée) → **aucune action en double** (preuve de non-doublon consignée).

**Défaut retenu pour ce cycle** (le plus grand défaut d'acquisition mesuré) : aperçus de partage absents ou dégradés sur les pages vitrines localisées. Un lien partagé sans visuel est moins cliqué → trafic qualifié perdu avant l'arrivée sur le site.

## 2. IDENTIFY — hypothèse

Un aperçu de partage complet (Open Graph + carte Twitter) sur les pages vitrines locales augmente le taux de clic depuis les partages sociaux. Indicateur : présence effective des balises + chargement réel de l'image (vérifié dans un vrai Chromium).

## 3. VERIFY — cause et non-doublon

- Cause : 33 pages vitrines locales sans bloc OG (fr ×10, de/es/it/pl/pt-br/ru ×3, EN racine restant ×5) + 7 accueils localisés avec `twitter:card` annoncée mais sans `twitter:image`.
- Non-doublon prouvé : **PR #301** couvre 6 pages racine EN distinctes ; **PR #117** (OPEN, `CONFLICTING`/`DIRTY`) traite uniquement l'échange d'asset `og:image` des accueils `index.html` + `fr/index.html` et **ne touche pas `twitter:image`** ; #299/#292 = mobile/hero. Aucun chevauchement de fichier sur le périmètre corrigé.
- Asset : `https://bot-wow.com/assets/pixel/og-botwow.png` déjà servi (HTTP 200, image/png, 4724 o, 1200×630 lu dans les octets IHDR, `cf-cache-status: HIT`) — rien d'inventé.
- Frictions écartées avec preuve (pas de correction en double) : CTA prix écrasé à 320 px → #292 ; hero CTA fr/ → #292/#299 ; inputs 19 px simulateurs (exemption propriétaire datée 2026-12-02) ; aperçus OG accueils EN+FR → #117.

## 4. SPECIFY — contenu exact

`og:title` / `og:description` reprennent **à l'identique** le `<title>` et le `<meta name="description">` existants ; `og:url` est toujours égal au `<link rel="canonical">` existant ; `og:image` = asset déjà servi. Sur les 7 accueils : ajout du **seul** `twitter:image` manquant, sur l'asset **déjà utilisé par la page** (lu dans la page, pas deviné).
Hors périmètre tracé : `buy` / `legal` / `docs` / `guides` / `ab` / `success` / `cancel` / `404` ; balises `alt` absentes = patron préexistant du dépôt, **aucune copie inventée** dans ce cycle.

## 5. IMPLEMENT

- Script idempotent `scripts/storefront-og-locales-insert.js` (n'ajoute que les balises absentes ; réexécution = 0 changement).
- **40 fichiers HTML modifiés** : 33 pages vitrines (348 lignes ajoutées au total sur les 40 pages) + 7 accueils localisés (1 ligne chacun). 0 suppression.
- Test de non-régression `tests/storefront-og-locales.test.mjs` (40 pages cibles + non-régression 8 pages d'achat + accueil EN), câblé dans `npm test`.

## 6. TEST — commandes exactes et résultats réels (cwd prouvé)

Worktree `C:\factory\worktrees\bot-wow-og-locales-20261206` (branche `fix/storefront-og-preview-locales-20261206` depuis `origin/main` `c8aaa6d`), `Push-Location` + `node -e "process.cwd()"` avant chaque série.

| commande | résultat |
|---|---|
| `node tests/storefront-og-locales.test.mjs` (état corrigé) | **OK, exit 0** |
| idem après `git stash` des modifications (état de base `c8aaa6d`) | **454 échecs, exit 1** → preuve négative réelle |
| `npm ci` | 6 paquets, 0 vulnérabilité, **exit 0** |
| `npm test` (chaîne CI complète) | **exit 0** |
| `npm run validate` | **exit 0** |
| `node scripts/versionne-assets.mjs` | **exit 0**, 0 fichier reversionné, stamp `625a9dcd` inchangé |
| `npm run audit:css` | 0 token non défini, **exit 0** |
| `node scripts/build-site.mjs _site` | **exit 0**, stamp `625a9dcd` |
| `npx playwright test` | **743 passed / 205 skipped / 0 failed, exit 0** |
| `git diff --check` | **exit 0** |
| navigateur réel (Chromium, serveur local du worktree) sur 4 pages corrigées | `og:image` ×1 unique + `twitter:image` ×1 = même asset, `og:url` == canonical, **4/4 OK** ; erreurs console observées = artefacts du serveur statique local (POST 555) et vidéo LIVE préexistante — **aucune liée au correctif** |
| 12 gates ciblés (validate, storefront-og-locales, link-check, i18n-hreflang, commercial-consistency, locale-homepages-paid-offers, de-homepage-offers, site-artifact, lang-consistency-legacy-status, features-page-positioning, positioning-page, storefront-product-sheet) | **12/12 exit 0** |

**CI #303 — première série ROUGE puis correction** : sur le commit initial `1dc8c91`, `validate` et `ui-quality` ont échoué avec `CABLAGE DES TESTS : 1 ECHEC(S)` — le garde-fou `tests/test-wiring-coverage.test.mjs` (né de la PR #270) exige que tout `tests/*.test.mjs` soit référencé dans `scripts.test` ; mon nouveau test n'y était pas. Correctif : ajout dans la chaîne `npm test` de `package.json` (commit `e95f67f`). **Leçon anti-récurrence** : un test neuf sans câblage dans `npm test` = CI rouge garantie ; le garde-fou a parfaitement fonctionné.

## 7. Séparation des statuts

- **CODE** : 40 pages HTML + script + test + câblage `package.json` (566 + 2 lignes).
- **COMMIT** : `1dc8c917a42d8a7866f4d41d04df7709f4666b4e` puis `e95f67f` (câblage) sur `fix/storefront-og-preview-locales-20261206`.
- **PUSH** : oui (distant vérifié `e95f67f`).
- **PR** : **#303** (`fix/storefront-og-preview-locales-20261206` → `main`), OPEN, `mergeable=MERGEABLE`.
- **CI** : **SUCCESS sur le SHA `e95f67f`** (relevé direct `gh pr checks 303`) : `validate` 25s (run `47654032090`/job `146096246596`), `ui-quality` 3m12s (run `47654032160`/job `146096246826`), `package-candidate` 11s (run `47654032090`/job `146096246287`), GitGuardian `pass` 23s, Devin Review `pass` — **revue complète ignorée** (« trial expired and no credits remaining »), ce n'est donc PAS une validation de fond.
- **MERGE** : **non** (interdit à l'agent).
- **DEPLOY** : **non**.
- **LIVE** : **NOT_LIVE** — la production sert toujours le stamp `625a9dcd` ; les aperçus localisés ne sont pas actifs en production.
- **REVENUE** : aucune métrique inventée, aucun impact chiffré à ce stade.

## 8. Cycle C — mesure de performance réelle (décision : aucun changement)

Mesure LIVE (Chromium réel, mobile 390×844 + desktop 1440×900, 6 pages × 2 = 12 mesures, lecture seule) :

- **CLS = 0 sur les 12 mesures** ; aucune erreur console sur les pages clés.
- Requêtes 19-30/page ; transfert 117-326 Ko ; plus lourdes : `demo-film.mp4` (60-126 Ko), `fishing-real-capture.webp` (55 Ko), `premium.css` (13,5 Ko).
- **LCP non mesurable** dans cette configuration Chromium headless (aucune entrée `largest-contentful-paint` émise) → rapporté comme **NON MESURÉ**, pas comme 0.
- 10-11 ressources render-blocking par page (police Google + feuilles CSS métier) : patron architectural du site, fichiers petits → refonte non justifiée.
- Seule image surdimensionnée : `assets/evidence/fishing-real-capture.webp` (naturel 1200×515, rendu 315×135 mobile = 3,8×) — **hors chemin LCP** ; son remplacement imposerait de toucher la chaîne de stamp versionnée (`?v=`), blast radius disproportionné au bénéfice non démontré.

**Décision tracée : aucun changement de code au Cycle C** (règle « modification minimale » : pas d'amélioration sans bénéfice mesuré avant/après).

## 9. Anti-récurrence (à destination des agents responsables)

- **Symptôme** : aperçu de partage vide ou tronqué sur 40 pages vitrines publiques indexées ; carte Twitter dégradée sur 7 accueils localisés.
- **Cause prouvée** : blocs OG absents (inventaire 90 pages LIVE : 75 sans `og:image`) ; `twitter:card=summary_large_image` annoncé sans `twitter:image`.
- **Correctif exact** : bloc OG complet aligné sur les balises existantes (title/description/canonical), image = asset déjà servi ; `twitter:image` seul ajouté aux 7 accueils sur leur asset existant.
- **Test de non-régression** : `tests/storefront-og-locales.test.mjs` (unicité, URL absolue https, `og:url` == canonical, octets IHDR 1200×630, non-régression 8 buys + accueil EN) — **câblé dans `npm test`** (c'était le manque de la première série CI : le garde-fou de câblage doit être satisfait pour tout test neuf).
- **Gardien** : le test est dans `npm test` donc dans la CI `ui-quality` ; toute régression d'aperçu localisé échoue la CI.
- **Liens** : PR #303 ; preuves AVANT : `live-og-all-result.json`, `probe-homes` ; preuve négative : `git stash` + 454 échecs ; rapport du cycle B (EN racine) : `reports/operations/2026-12-06-storefront-og-preview-cycle.md` (PR #301).