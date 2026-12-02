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

| `npx playwright test tests/e2e/tap-targets.spec.mjs` | local, 2026-12-02, sur `bd4069b` | 203 passed / 203 skipped / 0 failed (exit 0). Inclut la nouvelle regle de non-recouvrement sur les 101 pages x 2 viewports. Preuve red/green de la nouvelle regle : regle `p + p` retirees -> paires en conflit rapportees (selecteurs, textes, pixels) ; regle remise -> 0. |
| `npx playwright test` | local, 2026-12-02, sur `bd4069b` | suite complete : 711 passed / 203 skipped / 0 failed (exit 0). Un echec transitoire (`responsive /fr/roadmap.html` a `page.goto`) reproduce isolement 28/28 passed ; cause de defaillance non retrouvee. |
| `npm test` | local, 2026-12-02, sur `bd4069b` | exit 0 (conversion-path, i18n, positionnement, release-availability, live-offers inclus). |
| `npm run validate` | local, 2026-12-02, sur `bd4069b` | exit 0 (`BOT-WOW validation PASS`). |
| audit de non-recouvrement, fragments `getClientRects` | local (build `_site`) + origine deployee https://aveca.github.io/bot-wow/ | 32 pages/101 en conflit AVANT -> 0 APRES (101 pages x 2 viewports, visibilite reelle, `.mbar` exempte). Sur l'origine deployee : parcours de paiement (`buy` des 8 locales, cancel/thanks, refund, compare, index, faq, docs) x 2 viewports : 0 conflit. Aucun debordement horizontal a 320/390/1440px. |

| audit de non-recouvrement COMPLET en production | apex https://bot-wow.com/, 2026-12-02T18:52Z, Chromium reel | 101 pages x 2 viewports (390x844, 1440x900) : 0 conflit de cibles, 0 debordement horizontal ; seules cibles < 44px/24px : simulateur `demo`/`companion`/`fr/demo` (exemption proprietaire du 2026-12-02) |

| `npm run validate` | local, 2026-12-02, sur `4de5638` (5 buy pages locales) | exit 0, `BOT-WOW validation PASS` |
| `npm test` | local, 2026-12-02, sur `4de5638` | exit 0 (conversion-path, i18n, positionnement, release-availability, live-offers inclus — 0 libelle d'attente sur les 5 pages) |
| `npx playwright test` (suite complete) | local, 2026-12-02, sur `4de5638` | 711 passed / 203 skipped / 0 failed (exit 0), regle de non-recouvrement incluse sur les 101 pages buildées |
| verification du contenu livre dans `_site` | local, 2026-12-02, sur `4de5638` | chaque page de/it/pl/pt-br/ru buy.html : exactement 2 liens Stripe (`buy.stripe.com/4g…`, `buy.stripe.com/e…`), `mbar` present, 2 boutons `pay-link`, 0 « waitlist » / « no paid offer » |
| sondes HTTP apex + contenu | production https://bot-wow.com/, 2026-12-02T19:20Z | /de/buy /it/buy /pl/buy /pt-br/buy /ru/buy : HTTP 200 ×5, 2 liens Stripe desservis sur chaque page, titres localises, prix 9,00 EUR / 29,00 EUR, EULA Blizzard, 6 liens `legal/<locale>/`, stamp `b8fceb8c` |
| audit de non-recouvrement, fragments `getClientRects` | apex https://bot-wow.com/, 2026-12-02T19:25Z, Chromium reel | 5 pages nouvelles x 2 viewports (390x844, 1440x900) : pages OK=10, 0 conflit, 0 cible sous le plancher (hors exemptions), 0 debordement |

| sondes paiement, lecture seule (aucune session, aucun paiement) | production, 2026-12-02T20:18Z | `POST /api/checkout` corps `{}` → **400 `invalid_email`** (route presente, non utilisee par les pages) ; `POST /api/stripe-webhook` corps `{}` → **404 `not_found`** (livraison automatisee absente du Worker en service) ; `GET /api/config` → produit fantome `bot-wow-lifetime` 20 € ; `GET /health` → `version 1.0.0` |
| sondes pages d'achat, 8 locales | apex https://bot-wow.com/, 2026-12-02T19:20Z puis 20:18Z | /buy /fr/buy /es/buy /de/buy /it/buy /pl/buy /pt-br/buy /ru/buy : HTTP 200 ×8, 2 Payment Links Stripe desservis, prix 9,00 EUR / 29,00 EUR rendus, 0 libelle d'attente |

| sondes pages d'achat apres deploiement du merge documentaire | apex https://bot-wow.com/, 2026-12-02 apres run Pages `46970131507` | /buy /fr/buy /es/buy /de/buy /it/buy /pl/buy /pt-br/buy /ru/buy : HTTP 200 ×8, 2 liens Stripe desservis, 2 boutons `pay-link`, prix 9,00 EUR / 29,00 EUR rendus, mention EULA Blizzard, 0 libelle d'attente |
| deploiementPages sur tete documentaire | GitHub Actions, 2026-12-02 | 3 runs independants (`46964307909`, `46965839048`, `46967899462`) : build/tests/Playwright/upload verts, etape `deploy-pages` rouge sur defaut transitoire de metadonnees d'artefact cote GitHub (message d'erreur officiel) ; 4e run `46970131507` vert ; verification de l'artefact gagnant apres telechargement binaire-sûr (zip→tar→157 fichiers, stamp `b8fceb8c`) |

| `node --experimental-sqlite tests/revenue-report.test.mjs` | local Windows, 2026-12-02, branche `agent/fix/botwow-revenue-report-rebase-20261202` (extraction PR #220) | exit 0, `revenue-report: PASS — local read-only, fail-closed SQL, webhook reconciliation, manual-paid separation, aggregate telemetry, Wrangler remote mocked; 0 production queries`. Preuve red/green du correctif : AVANT correction le scenario distant echouait (exit 1 — les doubles voyaient les arguments du wrapper `cmd.exe` au lieu de la ligne wrangler) ; APRES decodage plateforme-neutre du wrapper dans le test : vert |
| `npm test` (chaine complete) | local Windows, 2026-12-02, meme branche, `tests/revenue-report.test.mjs` cable dans `package.json` avec `--experimental-sqlite` | exit 0 |
| `npm run validate` | local Windows, 2026-12-02 | exit 0, `BOT-WOW validation PASS` |
| `node scripts/check-agent-state.mjs` (+ `CHECK_OPEN_PR_LOCKS=1`) | local, 2026-12-02 | exit 0, `AGENT STATE : OK` |
| `git diff --check` | local, 2026-12-02 | exit 0 |
| CI PR #262 sur le SHA exact `4bacbed` | GitHub Actions, 2026-12-02 | `Validate Bot-Wow` success (run `46977543642`, auto-livre ; plus un dispatch manuel `46977791673` egalement success — GitHub n'avait livre aucun run sur la tete apres 70 s) ; `UI quality and visual evidence` success (run `46977543995`) ; merge `3b8cfb7` → `Validate Bot-Wow` success (run `46978538936`) |
| deploiementPages sur tete lot scripts/tests | GitHub Actions, 2026-12-02 | run `46978538811` success sur `3b8cfb7` (auto-declenche par le merge, 21:49:43Z → 21:53:45Z) ; contenu de site identique au deploiement precedent — le lot ne change que `scripts/revenue-report.mjs`, `tests/revenue-report.test.mjs`, `package.json` |
| revérif locale indépendante de la PR #265 (preuve webhook Stripe) | local Windows, 2026-12-02, sur la tete de PR `c40484d` apres checkout de verification | `node tests/stripe-webhook-proof.test.mjs` → exit 0, `CHEMIN DE L'ARGENT (WORKER RÉEL) : OK — 113 controles passent` ; `npm run validate` PASS ; `npm test` exit 0 (nouveau test cable dans `test` + `test:proof`) ; `node scripts/check-agent-state.mjs` `AGENT STATE : OK` ; `git diff --check` exit 0 ; diff PR limite a `package.json` + `tests/stripe-webhook-proof.test.mjs` (bruit `artifacts/` non committe exclu) |
| CI + Pages sur le merge `e380ccb` de la PR #265 | GitHub Actions, 2026-12-02 | `Validate Bot-Wow` success (run `46988246851`) ; Pages run `46988247094` success (auto-declenche, 22:46:03Z → 22:49:27Z) ; sondes apex apres propagation : 8 pages d'achat HTTP 200 ×8, 2 liens Stripe, 0 attente, stamp inchange `b8fceb8c` |
| sondes pages d'achat apres deploiement du lot rapport revenue | apex https://bot-wow.com/, 2026-12-02 apres run Pages `46978538811` (merge `3b8cfb7`) | /buy /fr/buy /es/buy /de/buy /it/buy /pl/buy /pt-br/buy /ru/buy : HTTP 200 ×8, 2 liens Stripe desservis, 2 boutons `pay-link`, prix 9,00 EUR / 29,00 EUR rendus, mention EULA Blizzard, 0 libelle d'attente ; stamp d'accueil inchange `b8fceb8c` |
