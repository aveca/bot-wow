# QA de régression du sprint BOT-WOW — 2026-12-10 (tâche 7)

**Mission :** BOTWOW-QA-REGRESSION
**Dépôt :** aveca/bot-wow
**Branche :** `feat/qa-regression-20261210`, créée depuis `origin/main` = `0f1e18fe` (merge de la PR #349)
**Périmètre examiné :** PR #344 (product 8 langues), #345 (offer_view), #346 (demo→buy), #347 (SEO localisé), #348 (onboarding companion), #349 (table 320 px)
**Interdits respectés :** aucun prix, Payment Link, checkout, webhook, secret, binding, Worker, D1, R2 ou transaction touché.

## 1. Diffs réellement examinés

`git log --oneline -12` et `git diff <merge>^1 <merge>` pour chaque merge :

| PR | merge | contenu réel examiné |
|---|---|---|
| #344 | `ab441df4` | Bloc `#why-botwow` (6 faits + CTA `product-why-buy` vers `buy.html#buy`) sur les 8 pages produit + garde-fou `tests/storefront-product-sheet.test.mjs`. |
| #345 | `2c3d3a62` | `assets/analytics.js` : `offer_view` observait uniquement `#pricing` (inexistant sur les pages commerciales) ; il observe désormais `#pricing` (step `pricing`, docs) et `#buy` (step `buy`, accueil + pages d'achat). Tests `analytics-source` et `telemetry-source-allowlist` étendus. 109 fichiers HTML : bump de stamp uniquement. |
| #346 | `aa8818c8` | Les 2 liens secondaires d'offres de `/demo` (EN/FR) et la barre mobile pointent vers `buy.html#buy` au lieu de `buy.html` ; CTA principal `demo-mid-offers` inchangé ; test `demo-to-buy-path.test.mjs` câblé. |
| #347 | `5db3c2f7` | Titles/descriptions raccourcis des 8 accueils et 8 pages produit ; `tests/seo-meta-length.test.mjs` étendu à ces 16 pages. |
| #348 | `7e3bf9da` | `companion.html` : état vide `#spot-empty` en 3 étapes, messages après ajout/suppression d'un spot ; `/api/access`, paliers et plafonds inchangés ; test `companion-onboarding.test.mjs` (22 contrôles). |
| #349 | `0f1e18fe` | `.cmptable-wrap{max-width:100%;overflow-x:auto}` : à 320 px la table comparative ne fait plus déborder le document ; test e2e responsive 320 px ; resynchronisation des stamps. |

**Contrôle de pureté des gros diffs HTML :** pour #345 et #349, chaque page HTML modifiée a été comparée avant/après après normalisation des stamps `?v=<8 hex>` → **0 fichier avec un changement hors stamp**. Les 109/113 fichiers de chaque merge sont donc des resynchronisations d'assets, pas des modifications fonctionnelles cachées.

## 2. Suites exécutées (résultats réels)

| commande | résultat |
|---|---|
| `npm ci` | exit 0, 6 paquets, 0 vulnérabilité (node v24.14.0, npm 11.9.0) |
| `npm test` | exit 0 : la chaîne `&&` a atteint le dernier test, `PARCOURS DEMO -> OFFRE : OK` (implique que chaque test précédent a renvoyé 0) |
| `npm run validate` | exit 0, `BOT-WOW validation PASS` |
| `node scripts/build-site.mjs _site` | exit 0, stamp `ce9c6816`, aucun fichier interdit dans l'artefact |
| `npx playwright test` (tap-targets, responsive, accessibility, i18n, demo-quality, mobile-companion, checkout-flow, commercial-reset) | **719 passed / 0 failed / 209 skipped** (2,0 min) |
| `npx playwright test` (visual-inspection, commercial-reset-launcher) | **30 passed / 0 failed** |

Note d'exécution : le port 8099 de `playwright.config.mjs` était occupé par un serveur `node scripts/serve.mjs 8099 _site` d'une autre session. Les runs ont utilisé une config temporaire non commitée sur le port 8123, sans tuer le processus ni modifier la config du dépôt.

## 3. Vérification des 8 langues

Serveur local `node scripts/serve.mjs 8124 _site`, requêtes HTTP réelles :

- **48/48 pages** en/fr/de/es/it/pl/pt-br/ru × accueil, `product.html`, `buy.html`, `faq.html`, `features.html` : **HTTP 200 et exactement 1 `<h1>`**.
- `demo.html` n'existe qu'en EN et FR. Vérifié par `git ls-tree` sur `ab441df4^1` et sur `HEAD` : identique avant et après les merges → **pas une régression** du sprint.
- **390×844, Chromium réel :** 8 langues × 5 pages (accueil, product, buy, faq, features) = **40/40 sans débordement horizontal** (`documentElement.scrollWidth <= window.innerWidth`, polices chargées) et 1 H1 par page. Spec Playwright temporaire, non commitée.
- **Liens internes :** `tests/link-check.test.mjs` (fichiers + ancres de toutes les pages publiées) passe dans `npm test`.

## 4. Recherche ciblée de régressions

- **Liens :** `#buy` existe dans les 20 pages qui le référencent (8 accueils, 10 pages d'achat, 4 pages A/B) ; `#why-botwow` des 8 pages produit pointe vers `./buy.html#buy` ou `../buy.html#buy`, cibles existantes.
- **Titres :** `seo-meta-length` couvre désormais les 8 accueils + 8 pages produit et passe ; `i18n-hreflang` passe.
- **Analytics :** aucune page ne porte à la fois `#buy` et `#pricing` → pas de double émission de `offer_view` ; les 20 pages `#buy` chargent `assets/app.js`, qui importe `analytics.js` ; l'étape `buy` est acceptée par l'allowlist du collecteur (test ajouté par #345).
- **Textes :** #347 a retiré des qualificatifs (« Information nur », « solo informazione »…) des titles pour passer sous 65 caractères ; les garde-fous de positionnement (`positioning-page`, `commercial-consistency`, `commercial-coherence`) passent et les corps de page conservent les mentions d'information seulement. Constat documenté, pas un défaut prouvé.

## 5. Conclusion

**Aucune régression prouvée** introduite par #344–#349. Aucun code modifié par cette mission : les seules livraisons sont ce rapport et la mise à jour des registres d'état. Aucun merge par l'agent ; PR ouverte pour revue propriétaire.

**NON VÉRIFIÉ :** rendu en production (aucun déploiement effectué par cette mission).
