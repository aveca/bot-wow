# Résultats de tests

Les lignes « à remplir » sont complétées par la commande réelle du cycle. Ne pas recopier un ancien PASS.

| commande | contexte | résultat |
|---|---|---|
| sondes HTTP `bot-wow.com`, `www`, `api.bot-wow.com` | production, 2026-11-06T14:15Z puis 14:17Z | voir `PROJECT_STATE.md` |
| D1 SELECT agrégats | `changed_db=false`, `rows_written=0` | 0 payé hors example.com ; 0 livraison ; 0 activation |
| `node tests/delivery-replay.test.mjs` | sandbox local, 2026-11-06T14:20Z | exit 0, `LIVRAISON REPRISE : OK`, y compris webhook paid → octets ZIP simulés |
| `node tests/api-route-map.test.mjs` | sandbox local, 2026-11-06T14:22Z | exit 0, `CARTE DES ROUTES : OK`, HEAD / = 308, HEAD /health = 200, HEAD /api/config = 200, 0 appel Mollie |
| `npm test` | sandbox local, 2026-11-06T14:23Z, après le correctif HEAD | exit 0. Python du planificateur absent (`spawnSync python ENOENT`) : ce contrôle est ignoré, les autres suites passent |
| `npm run validate` | local, 2026-11-06T14:20Z | exit 0, `BOT-WOW validation PASS` |
| `git diff --check` | local, 2026-11-06T14:23Z | exit 0 |
| `curl` GET et HEAD `https://api.bot-wow.com/`, `/health`, `/api/config` | production, 2026-11-06T14:48:30Z, après le déploiement Worker | `/` 308 vers `https://bot-wow.com/` ; `/health` 200 ; `/api/config` 200 et `priceEur` 20. Corps HEAD vide sur les trois |
| `node tests/canonical-package-digest.test.mjs` | sandbox local, 2026-11-07T22:52Z | exit 0, `CANONICAL DIGEST : OK` (20 contrôles : empreinte stable, intégrité du manifeste, fichier hors manifeste, fichier déclaré absent, codes de sortie) |
| `node tests/distribution-package.test.mjs` | sandbox local, 2026-11-07T22:53Z | exit 0, `DISTRIBUTION : OK` (28 contrôles, dont 2 builds = même SHA-256, CRLF = même SHA-256, empreinte canonique identique) |
| `node scripts/build-package.cjs --source <aveca/Casinobabe@257418c> --version 1.2.0 --out <dir>` | build local, 2026-11-07T22:55Z, répété 4× (LF, LF, CRLF, LF restauré) | SHA-256 **identique** `F8138F3C52EB2498114AD5BCD3988DB39A105BD4B757646BF1C2B7548DA79781`, 1 344 366 o, 17 entrées ZIP, 16 entrées de manifeste ; `treeDigest` `f69be8b3…` ; `integrite : ok` |
| `python scripts/build_desktop_package.py --version 1.2.0 --out <dir>` | dépôt source en lecture seule, 2026-11-07T22:57Z, 2 builds espacés de 4 s | **SHA-256 différents** (`D225E63F…` vs `9FC19FEE…`) : le build d'origine n'est pas reproductible (champ `builtAt`) |
| `node scripts/canonical-package-digest.mjs <objet R2 live extrait>` | copie locale déjà téléchargée via `wrangler r2 object get --remote`, 2026-11-07T22:59Z | `treeDigest` `fc9a1e0a…`, 30 fichiers, 3 174 481 o ; 0 écart de manifeste mais **3 fichiers livrés hors manifeste** (`Lancer-…bat`, `restaurer_previous.ps1`, `VERSION`) |
| `npm run validate` | local, 2026-11-07T23:03Z | exit 0, `BOT-WOW validation PASS` |
| `npm test` | local, 2026-11-07T23:03Z (inclut le nouveau test de digest canonique) | exit 0 |
| `CHECK_OPEN_PR_LOCKS=1 node scripts/check-agent-state.mjs` | local, 2026-11-07T23:02Z | exit 0, `AGENT STATE : OK` |
| `node tests/storefront-product-sheet.test.mjs` | sandbox local, 2026-11-08, branche `p0/storefront-product-sheet-20261107` | exit 0, `FICHE PRODUIT : OK` (parite EN/FR, registre, honnete commerciale, provenance, paiement ferme, cablage sitemap/build/validate/liens/a11y) |
| `npm test` | sandbox local, 2026-11-08, suite complete incluse `storefront-product-sheet.test.mjs` | exit 0, toutes les suites vertes (liens, conversion, release-availability, artefact, agent-state-locks inclus) |
| `npm run validate` | local, 2026-11-08 | exit 0, `BOT-WOW validation PASS` |
| `git diff --check` | local, 2026-11-08 | exit 0 |
| `CHECK_OPEN_PR_LOCKS=1 node scripts/check-agent-state.mjs` | local, 2026-11-08 | `AGENT STATE : OK`, exit 0 |

La CI GitHub de cette branche est enregistrée dans la PR, pas inventée ici. `npm run test:e2e` n'a pas été relancé : aucun changement de mise en page.
| `npm test`, `npm run validate` (PR #150, branche `p0/reproducible-runtime-package-20261107`) | local, 2026-11-08, apres durcissement integrite | exit 0 toutes les deux ; payment-flow OK, checkout-security OK, worker-fulfillment-reconciliation OK ; `git diff --check` exit 0 |
| CI PR #150 sur SHA `e28626d` | GitHub Actions, 2026-11-08 | Validate `42471183238` success ; UI quality `42471182891` success ; GitGuardian success |
| CI PR #154 sur SHA `366a735` (apres merge de main `158222e`) | GitHub Actions, 2026-11-08 | Validate `42471572487` success ; UI quality `42471572472` success ; GitGuardian success |
| `r2_objects_list` / `r2_objects_get` sur `botwow-binaries` | Cloudflare API, lecture seule, 2026-11-08 | **HTTP 403, code 10000 "Authentication error"** sur les deux ; `r2_buckets_list` fonctionne. L'objet R2 n'a donc PAS pu etre relu ce cycle. |
| `npm test` | local, 2026-11-09, branche `cursor/pixel-visual-redesign-0da7` | exit 0 |
| `npm run validate` | local, 2026-11-09 | exit 0, `BOT-WOW validation PASS` |
| `npm run audit:css` | local, 2026-11-09 | exit 0, 0 jeton CSS manquant. Classes manquantes préexistantes (docs, variantes A/B), aucune classe nouvelle orpheline |
| `git diff --check` | local, 2026-11-09 | exit 0 |
| `npx playwright test` | Chromium local contre `_site`, 2026-11-09 | exit 0 (desktop + mobile) |
| `prefers-reduced-motion` sur `/` | Playwright, 2026-11-09 | vidéo en pause, `autoplay` faux, mascotte reste le PNG |
| `node tests/agent-state-locks.test.mjs` | local, 2026-11-11, branche `factory/corrections-20261111`, après correction CI | exit 0, `AGENT STATE LOCKS: OK (43 contrôles)` (36 avant la correction) |
| `npm test` | local, 2026-11-11, branche `factory/corrections-20261111` | exit 0, suite complète verte (inclut `tests/agent-state-locks.test.mjs`) |
| `npm run validate` | local, 2026-11-11, branche `factory/corrections-20261111` | exit 0, `BOT-WOW validation PASS` |
| `npm run audit:css` | local, 2026-11-11, branche `factory/corrections-20261111` | exit 0, 13 feuilles de style, 50 jetons définis, 0 jeton utilisé non défini |
| `CHECK_OPEN_PR_LOCKS=1 node scripts/check-agent-state.mjs` | local, 2026-11-11, branche `factory/corrections-20261111` | exit 0, `AGENT STATE : OK` |
| `git diff --check` | local, 2026-11-11 | exit 0 |
| bac à sable isolé : ancien test (`HEAD`) vs nouveau test × 3 états de `agents/locks.md` (état réel / tous verrous libérés / `p0-payment-prep` expiré) | local, 2026-11-11, `C:\Users\user\AppData\Local\Temp\opencode\lock-regression` | ancien test **FAIL 3/3** (seuil `>= 5` ; puis « le fichier reel doit contenir au moins un verrou actif »), nouveau test **PASS 3/3** |
| test de mutation du nouveau test (réintroduction de `Date.now()` ; réintroduction du seuil codé en dur `>= 5`) | local, 2026-11-11, bac à sable isolé | les deux mutations sont **détectées** (FAIL attendu) : garde-fou de la section 8 efficace |
| `npm run test:e2e` | non relancé en local, 2026-11-11 | **non exécuté** : la suite Playwright réécrit `artifacts/ui/`, qui porte des modifications non commitées préexistantes à ne pas écraser. Couvert par le job `ui-quality` en CI. |
| CI PR #195 sur le SHA exact `9f94ffa39d865530b1ed488c35a3638ac2c6e022` | GitHub Actions, 2026-11-11 | `validate` **success** (run `43065917581`, 25 s) ; `ui-quality` **success** (run `43065917655`, 4 min 44 s, log `AGENT STATE LOCKS: OK (43 contrôles)`) ; `package-candidate` **pass** (17 s) ; GitGuardian **pass** |
| `npm run validate` | local, 2026-11-14, `factory/corrections-20261111` après merge `a299c39` | exit 0, `BOT-WOW validation PASS` |
| `npm test` (suite complète) | local, 2026-11-14, après merge + correctifs `cf13a22` et `d8b2b52` | exit 0 (tous groupes : PAYMENT LINK, COMPANION, PARCOURS DE PAIEMENT, MODE DE PAIEMENT, DEDUPLICATION, ARTEFACT, OFFRES LIVE, LIENS INTERNES, ANALYTICS SOURCES, CURRENT COMPANION STOREFRONT, AB VARIANTS, CHECKOUT GATE, GARDE MOLLIE, LIVRAISON REPRISE, CARTE DES ROUTES, MIGRATIONS, D1 IDENTIFIANTS, MIGRATION 0004, COMPATIBILITY DATA, AGENT STATE LOCKS, MULTI-REPO-BRIDGE, I18N) |
| `node tests/agent-state-locks.test.mjs` | local, 2026-11-14 | exit 0, `AGENT STATE LOCKS: OK (43 contrôles)` — indépendant de l'heure, passe après fusion des nouveaux verrous de origin/main |
| `node tests/analytics-source.test.mjs` | local, 2026-11-14, avec le correctif telemetry `cf13a22` | exit 0, `ANALYTICS SOURCES : OK` + 5 contrôles nouveaux (Payment Link LIVE planner/studio → `checkout_requested` ; lien intermédiaire `/buy.html` → non ; lien beta retiré → non) |
| parcours d'achat sans transaction (`purchase-path-check-2026-11-14.mjs`, Chromium headless contre `_site` local) | local, 2026-11-14 | exit 1 corrigé en relecture iframe, puis vérifié : clic `planner-buy` et `studio-buy` sur `/buy.html` → URL `https://buy.stripe.com/4gM4gB62W4749MO78C63K01` et `…/eVqdRb8b4dHE6AC50u63K02` atteintes 2/2 ; prix rendus « BOT-WOW Planner 9,00 € » et « BOT-WOW Studio 29,00 € », Live mode ; AUCUNE saisie, AUCUNE soumission, AUCUNE commande |
| `Invoke-WebRequest` lecture seule | production, 2026-11-14 | `buy.stripe.com/4gM4gB62W4749MO78C63K01` HTTP 200 ; `buy.stripe.com/eVqdRb8b4dHE6AC50u63K02` HTTP 200 ; `api.bot-wow.com/api/config` HTTP 200 (`offers` planner 900/studio 2900, `url: null`) ; `bot-wow.com/buy`, `/fr/buy`, `/es/buy` HTTP 200 avec les 2 liens ; `/de/buy` HTTP 200 sans lien (« Kein kostenpflichtiges Angebot ») ; `/thanks` HTTP 200 |
| CI sur le SHA `32047b0` (tête poussée de `factory/corrections-20261111`) | GitHub Actions, 2026-11-14 | `Validate Bot-Wow` **success** (run `43620603734`) ; `UI quality and visual evidence` **success** (run `43620603646`, annotations dépréciation Node 20 préexistantes, sans échec). PR #195 : MERGEABLE / CLEAN |
| `npm test` sur le merge `31226d7` (tete de `feat/growth-storefront-conversion-20261201` apres fusion de `origin/main` `f604b47`) | local, 2026-12-02T17:00Z | exit 0 — 74 suites, 0 `not ok`, dont `mobile-nav-and-targets` (43 controles), `legacy-locales-reconciliation` (178 assertions), `commercial-consistency` (garde-fou de non-regression copy) et le spec `tap-targets` venant de `main` |
| `npx playwright test` sur le merge `31226d7` (2 workers, desktop 1440x900 + mobile 390x844) | local, 2026-12-02T17:00Z | **711 passed / 0 failed / 203 skipped** — y compris les 406 tests de `tests/e2e/tap-targets.spec.mjs` venant de `origin/main` (PR #253) ; avant la fusion, ce spec executǸ contre la meme construction echouait 91 fois (regles CSS `1b67f03`/`2943fad` absentes du cote branche) |
| CI dispatch manuelle sur le SHA `31226d714253514e880125df91979cb5eeb94620` (pas de declenchement auto sur cette branche) | GitHub Actions, 2026-12-02T17:05Z | `Validate Bot-Wow` run `46929384383` = **success** ; `UI quality and visual evidence` run `46929389169` = **success** |

| `node tests/seo-social-cards.test.mjs` | local, 2026-12-02, branche `feat/growth-storefront-conversion-20261201`, commit `75d06ce` | exit 0 — `seo-social-cards : 92 pages indexables verifiees (og, twitter, FAQ, sitemap)` |
| Controle negatif par mutation du nouveau test (8 mutants, copie temporaire du depot, surcharge `SITE_ROOT`) | local, 2026-12-02, `C:\Users\user\AppData\Local\Temp\opencode\mutroot` | **8/8 mutations detectees** (og:image retire, og:title forge, entree sitemap supprimee, titre FAQ reboote en anglais, og:description saccagee, twitter:card summary, page indexable supprimee, og:url casse) ; temoin non mute exit 0 — invariants non vacuaux |
| `npm test` (chaine complete, etendue du nouveau test) | local, 2026-12-02, commit `75d06ce` | exit 0 |
| `npx playwright test --reporter=line` | local, 2026-12-02, commit `75d06ce` | **711 passed / 203 skipped / 0 failed** (2,0 min) |
| `git diff --check` ; `node scripts/check-agent-state.mjs` | local, 2026-12-02, avant commit | exit 0 ; `AGENT STATE : OK` |
| CI dispatch manuelle sur le SHA exact `75d06ced024ae861d0ebaec8d3b6531132fa0915` | GitHub Actions, 2026-12-02T19:31Z | `Validate Bot-Wow` run `46952895797` = **success** ; `UI quality and visual evidence` run `46952905455` = **success** |