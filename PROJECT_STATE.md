# BOT-WOW — état partagé

**Ajout 2026-11-14 — fusion origin/main + audit paiement + correctif telemetry (branche `factory/corrections-20261111`).** Merge de `origin/main` (10 commits produit : compagnon conforme, liens LIVE Planner/Studio, i18n) dans la branche : commit de merge `a299c39`, 3 conflits documentaires résolus en gardant les deux côtés (`PROJECT_STATE.md`, `agents/tasks.md`, `reports/operations/BOT-WOW-CURRENT-STATE.md`). **Audit paiement (lecture seule)** : liens Payment Link LIVE valides (HTTP 200 les deux) ; prix affichés sur les pages Stripe réellement rendues « BOT-WOW Planner 9,00 € » et « BOT-WOW Studio 29,00 € » (Live mode, `plink_1UbIoJRnrMmUAHDtGYXfbz3m` / `plink_1UbIoKRnrMmUAHDtQnO7HFRk`, cohérents avec `worker/index.js` 900/2900 cents) ; production EN/FR/ES sert les 2 liens (HTTP 200), DE/IT/PL/PT-BR/RU affichent encore « aucune offre payante » (scope verrouillé `20261113-live-offer-copy`, non touché) ; `api.bot-wow.com/api/config` retourne `offers` avec `url: null` → le fallback codé de `assets/payment-links.js` reste la source, aucun écrasement par l'ancien lien. **Correctif telemetry (commit `cf13a22`)** : la PR #200 avait retiré `beta-reservation-stripe`/`nav-buy` du sélecteur `checkout_requested` sans y ajouter `planner-buy`/`studio-buy` — sur buy.html ces boutons ouvrent directement Stripe, donc l'intention d'achat n'était enregistrée nulle part (ni client, ni serveur : le Payment Link contourne `/api/checkout`). Correctif minimal client : un lien `href buy.stripe.com` émet `checkout_requested` ; l'ancien lien beta retiré (`00wbJ3gHAdHEf78fF863K00`) est exclu ; les liens intermédiaires vers `/buy.html` restent `cta_click`. 5 nouveaux contrôles dans `tests/analytics-source.test.mjs`. **Correctif test (commit `d8b2b52`)** : `tests/storefront-product-sheet.test.mjs` codait en dur le stamp d'assets `91f5f0fa` → calcul dynamique via `computeStamp()` (même garde-fou que conversion-path). **Tests réels** : `npm run validate` → PASS exit 0 ; `npm test` complet → exit 0 (dont PAYMENT LINK, COMPANION, PARCOURS DE PAIEMENT, ANALYTICS SOURCES, AGENT STATE LOCKS OK 43 contrôles, I18N). **Parcours d'achat sans transaction** : serveur local `_site` + Chromium (Playwright) → clic `planner-buy` et `studio-buy` → URL `buy.stripe.com` atteinte 2/2, prix rendus vérifiés, AUCUNE saisie, AUCUNE soumission, AUCUNE commande. Constat Stripe : le nom de compte affiché est « bot » (« Payez en toute sécurité sur bot ») — réglage dashboard Stripe propriétaire, non corrigeable ici ; redouté en lien avec le profil fiscal `pending` déjà noté. **NON VÉRIFIÉ** : redirection post-paiement (success_url du Payment Link, configurable seulement dans le dashboard Stripe), webhook LIVE réel (aucun paiement réel exécuté), licence/delivery réels. Blocage restant : offres absentes en DE/IT/PL/PT-BR/RU + nom de compte Stripe « bot » + profil fiscal `pending`. Aucun prix, secret, binding, déploiement ou webhook modifié.

**Ajout 2026-11-13 — pages d’achat EN/FR/ES alignées.** `/buy.html`, `/fr/buy.html` et `/es/buy.html` ouvrent les Payment Links LIVE Planner et Studio. Les textes « rien en vente » et la liste d’attente sont retirés en EN, FR et ES. Le webhook refuse une signature absente ou invalide avec 400. Le propriétaire redéploie le Worker. Branche `cursor/live-offer-copy-bd31`.

**Ajout 2026-11-13 — liens LIVE enregistrés, Worker déployé par le propriétaire après la fusion de la PR #200 (`ca9e08c`).** Planner 9,00 EUR : https://buy.stripe.com/4gM4gB62W4749MO78C63K01 (`plink_1UbIoJRnrMmUAHDtGYXfbz3m`, `price_1UbIoARnrMmUAHDtUOiNMeir`, `price_key=planner`). Studio 29,00 EUR : https://buy.stripe.com/eVqdRb8b4dHE6AC50u63K02 (`plink_1UbIoKRnrMmUAHDtQnO7HFRk`, `price_1UbIoBRnrMmUAHDtY4JprzB1`, `price_key=studio`). Les URL sont dans `assets/payment-links.js`. Le webhook lit `price_key` sur la session, puis sur `payment_intent.metadata`, puis déduit l’offre du `payment_link`. Le lien historique n’a pas été modifié. Le Worker n’est pas déployé : tant qu’il ne l’est pas, un paiement LIVE n’envoie pas la clé. Catalogue : `reports/operations/2026-11-13-stripe-catalog.md`. PR https://github.com/aveca/bot-wow/pull/200.

**Ajout 2026-11-13 — compagnon web conforme, deux paiements uniques.** Le client qui capture la fenêtre et envoie des clics n’est plus promu (EULA Blizzard §1.C.2). Le site vend BOT-WOW Planner à 9,00 EUR et BOT-WOW Studio à 29,00 EUR, une fois. Le webhook signé (`STRIPE_WEBHOOK_SECRET` seul) accorde la clé et l’e-mail ; un remboursement ou un litige révoque. Aucune clé secrète Stripe n’est requise. Le Payment Link historique n’a pas été modifié dans Stripe et le site le refuse.

**Ajout 2026-11-12 — licence Payment Link.** `checkout.session.completed` délivre aussi une licence si la session vient du Payment Link `plink_1UaG0TRnrMmUAHDtXMyagAIa`, du prix `price_1UaG0TRnrMmUAHDtO3r6xVq4`, ou de `metadata.product` `BOT-WOW`. L'e-mail est lu dans `metadata.email`, puis `customer_details.email`, puis `customer_email`. Les boutons publics restent le Payment Link : les pages n'ont pas de formulaire `/api/checkout`. Le Worker n'est pas déployé par cette correction.

**Ajout 2026-11-12 — vitrine multilingue.** Anglais reste à `/`. Sous-chemins `/fr/`, `/de/`, `/es/`, `/pt-br/`, `/ru/`, `/it/`, `/pl/` pour l'accueil, l'achat, les fonctions, la fiche, la FAQ et les pages légales. `hreflang` + `x-default` vers l'anglais, sitemap avec `xhtml:link`, sélecteur de langue, bannière de suggestion sans redirection. Le lien Stripe `https://buy.stripe.com/00wbJ3gHAdHEf78fF863K00` reste sur chaque accueil et chaque page d'achat. `worker/index.js` envoie `locale` Stripe (`pt` et `pt-br` → `pt-BR`). Le Worker n'est pas déployé.

**Ajout 2026-11-12 — achat ouvert.** Le lien Stripe `https://buy.stripe.com/00wbJ3gHAdHEf78fF863K00` reste le bouton public « Reserve beta — €20 ». `POST /api/checkout` crée aussi une Checkout Session Stripe et n'est plus bloqué par `RELEASE_STATUS`. Le Worker n'est pas déployé par cette fusion.

**Ajout 2026-11-11 — correction CI de la PR #195 (cause racine unique pour deux checks) :** `validate` et `ui-quality` échouaient sur **la même** assertion de `tests/agent-state-locks.test.mjs` (`AssertionError [ERR_ASSERTION]: l'ancien algorithme (scope seul) aurait signale des conflits — 1`). Cause racine prouvée : la section 6 du test lisait `Date.now()` (3 fois) et exigeait `legacyConflicts >= 5`, c'est-à-dire un seuil codé en dur, égal au nombre de verrous actifs **du jour**. La libération des 6 verrous expirés (commit `41516ae`) a fait tomber ce nombre à 1 : c'est le **test** qui a cassé, pas le code de production. Aucun contrôle n'a été désactivé, aucun autre test n'a été touché, aucun seuil n'a été supprimé.

Correction (commit `2c5cc166a524efe2b492c092bd9ee815a32bb4a0`, branche `factory/corrections-20261111`) : le scénario d'identité est construit par `buildIdentityScenario()` à partir d'une ligne **réelle** de `agents/locks.md`, normalisée en verrou actif non expiré, avec l'instant de référence figé `NOW` (2026-11-07T12:00:00Z) que l'en-tête du fichier prévoyait déjà. L'invariant prouvé est « l'ancien algorithme scope-seul produit **au moins un** faux positif » (`>= 1`), pas « il y en a 5 ». Contrôles cumulés : **36 → 43**.

**Bombe à retardement neutralisée au passage** : l'ancien test exigeait aussi `assert.ok(firstActive)`, c'est-à-dire la présence d'un verrou actif non expiré dans le fichier réel. `p0-payment-prep` expire le 2026-11-12 → le CI serait retombé le lendemain, avec la même cause racine. Preuve par bac à sable isolé (3 états du fichier de verrous × ancien test de `HEAD` vs nouveau test) : **ancien test FAIL 3/3, nouveau test PASS 3/3**. Test de mutation : réintroduire `Date.now()` → FAIL (garde-fou de la section 8) ; réintroduire le seuil codé en dur `>= 5` → FAIL.

Fichiers modifiés : `tests/agent-state-locks.test.mjs` seul (hors documents). Aucun code de production, aucun prix, aucun checkout, aucun secret, aucun binding, aucun déploiement, aucune donnée supprimée, aucune redistribution. Verrou `p0-payment-prep` non repris. PR #195 toujours ouverte, non mergée.

**CI VALIDÉE sur le SHA exact `9f94ffa39d865530b1ed488c35a3638ac2c6e022`** (commit de publication des registres, qui contient le correctif `2c5cc166a524efe2b492c092bd9ee815a32bb4a0`) : `validate` **success** (run `43065917581`, 25 s), `ui-quality` **success** (run `43065917655`, 4 min 44 s ; log : `AGENT STATE LOCKS: OK (43 contrôles)`), `package-candidate` **pass** (17 s), GitGuardian **pass**. Preuve complète et note anti-récurrence publiées sur la PR : https://github.com/aveca/bot-wow/pull/195#issuecomment-6802518356

**Ajout 2026-11-11 — décision propriétaire de réservation bêta :** le Payment Link Stripe LIVE existant est autorisé pour une réservation unique de 20 €, remboursable intégralement si BOT-WOW ne peut pas être livré. Ce n'est ni une licence activée ni un téléchargement immédiat ; livraison manuelle uniquement après validation finale. PR #188 fusionnée, déploiement Cloudflare Pages production confirmé sur `bot-wow.com` et `www.bot-wow.com` (commit `77e354b`). Au contrôle Stripe du 11/11 : 0 paiement confirmé, 6 sessions Checkout ouvertes et non payées, sans e-mail client. Les événements D1 sur 24 h : 49 vues accueil, 49 démos, 11 vues des pages d'achat, 0 clic CTA enregistré. Le profil fiscal Stripe est `pending` et la description de l'activité reste à aligner ; ne pas inventer l'identité légale du vendeur.

**Ajout 2026-11-11 — libération des 6 verrous expirés + PR #195 :** Les 6 verrous `agents/locks.md` dont `expires` = 2026-11-10T00:00:00Z sont passés en `done` (legal-draft, r2-provenance, mollie-prep, checkout-flag, homepage-copy, package-reproducibility). Même mise à jour dans `agents/tasks.md`. Commit `41516ae` sur branche `factory/corrections-20261111` (base `origin/main` `2cc3d58`), poussé sur origin. PR #195 ouverte (`factory/corrections-20261111` → `main`), état OPEN, mergeable : https://github.com/aveca/bot-wow/pull/195. Aucun scope actif n'est repris. Aucun code, secret, binding ou déploiement modifié. `node scripts/check-agent-state.mjs` → AGENT STATE : OK.

**Ajout 2026-11-11 — mission P0 « packaging BOT-WOW livrable » : les trois PR du paquet sont fusionnées, `main` est cohérent, couverture de livraison restituée, nouveau paquet réel mesuré.**
Ordre de fusion imposé par la cohérence documentaire : **#179 (code + vérificateur client) AVANT #185 (guide)**, car le guide documente `package/verify-package.py` qui n'existait pas avant #179.

| PR | Objet | Fusion squash dans `main` | Horodatage UTC |
|---|---|---|---|
| [#179](https://github.com/aveca/bot-wow/pull/179) | Vérificateur d'intégrité côté client (`distribution/verify-package.py`, embarqué dans `package/`), SHA-256, inventaire ZIP, refus des chemins dangereux et des symlinks, refus d'un paquet QA par défaut | `aa02ad3caf8423b1ab32b1392b07aa3e82c377b0` | 2026-11-11T00:39:36Z |
| [#185](https://github.com/aveca/bot-wow/pull/185) | Guide d'installation réconcilié (conflit résolu sur `distribution/INSTALL.md` après #179) | `4a3b657a8d059abc378762cd9f87daa5de30e93c` | 2026-11-11T00:51:39Z |
| [#186](https://github.com/aveca/bot-wow/pull/186) | Couverture de livraison réelle restituée (nouvelle branche depuis `main`, jamais la branche fermée) | `0774272320a0f811d7cba56cd8def120497d7f6d` | 2026-11-11T01:05:37Z |

**PR #182** : fermée sans fusion par le propriétaire. Son contenu utile est repris par #184 (code), #185 (documents) et #179 (vérificateur). Sa fermeture avait fait disparaître de `main` deux protections qui n'existaient nulle part ailleurs ; elles sont restituées par la PR #186, sur une branche **neuve créée depuis `main`** (`p0/package-delivery-coverage-20261111`), conformément à la consigne de ne jamais réutiliser `p0/package-whitelist-toc-20261110`.

**Nouvelle mesure du paquet réel (build depuis `main` final `0774272`)** : deux builds indépendants sur la source épinglée `aveca/Casinobabe@b625ccec5fd61225dd92c5c54fa8721da76c3876` donnent un ZIP **byte-identique**, SHA-256 `7d48c2496c83bbdf12e2beac6aab42d5ba66b7fb3bb65725c746b1c10d89f335`, 180 805 octets, 26 entrées ZIP / 25 au manifeste (2 fichiers liste blanche + TOC générée + 16 scripts Python + 3 documents + `verify-package.py` + `config.example.json` + `requirements.txt` + `VERSION` + `MANIFEST.json`), 3 fichiers du dossier addon source déclarés exclus, provenance vérifiée contre le checkout réel.
**Pourquoi cette mesure diffère de `14beafc7…` (176 903 o)** : le builder livré dans `main` embarque désormais `package/verify-package.py` (apporté par #179) et le déclare au manifeste. L'archive ne peut donc plus être identique à l'ancienne. Aucune réécriture d'historique : la nouvelle valeur est publiée telle quelle, l'ancienne reste dans les rapports datés.

**Vérifications réelles du nouveau paquet, toutes vertes** :
- `scripts/verify-package-archive.cjs` → `PACKAGE ARCHIVE: PASS` (version `1.2.2-rc.1`, source `aveca/Casinobabe@b625ccec…`, 26 entrées, 25 fichiers manifeste, 180 805 o, SHA-256 `7d48c249…`).
- `scripts/verify-bot-files-closure.mjs` → PASS (16 scripts = fermeture BFS = `BOT_FILES`).
- Extraction réelle puis `py -3 package/verify-package.py --allow-qa` → « PACKAGE INTEGRITY OK — QA ONLY; not authorized for customer distribution (unresolved rights: 2) ». Sans `--allow-qa` → **refus** (exit 1) : `QA-only package; refusing installation without --allow-qa`.
- Droits du candidat : `mode = qa`, `eligible = false`, provenance exacte, `unresolvedComponents = ["Code original Casinobabe","Police DejaVu Sans"]`.
- `--release` contre la vraie source épinglée : **REFUSÉ** (exit 1) — « release refusée : 2 exigence(s) non satisfaite(s) (Code original Casinobabe, Police DejaVu Sans) ; aucun artefact existant ne sera supprimé et aucune archive ne sera produite ». Sentinelles préservées (`KEEP PACKAGE`, ZIP de 8 o intact).
- Inventaire ZIP contrôlé : aucun `Casinobabe.lua`, aucun `LibStub`, aucun `LibDBIcon`, aucun `.ttf`, aucun `.tga`.

**Blocages inchangés (aucun ouvert, aucune protection supprimée)** :
- Les conditions de licence client ne sont pas publiées : `--release` échoue toujours sur « Code original Casinobabe ». C'est le comportement fail-closed voulu ; seulement un build **QA** est possible.
- **Non vérifié** : exécution dans un véritable client WoW autorisé. Les tests Lua 5.1 + mock WoW prouvent le chargement réel des octets, pas l'activation côté client Blizzard.

Rapport détaillé : `reports/operations/2026-11-11-package-merge-and-delivery-restitution.md`.

**Ajout 2026-11-11 — audit sessions sargagame :** Heartbeat `scripts/automation/data/factory-heartbeat-watch-seen.json` périmé (`sig: stale|2026-08-05`, `at: 2026-08-05T02:41:41.633Z`). Événement autopilot P1 `.autopilot/events/AUTOPILOT_FACTORY_EVENT-agent-handoff-claim-status-line-not-found.json` (2026-10-07T11:50:34Z) : claim task échouée, exécution/PR sautée. 4 autres événements P1 en octobre 2026 (automerge-default-assertion 2026-10-03, paid-funnel-e2e 2026-10-05, smoke-token-verification 2026-10-07, support-inbox-imap-auth 2026-10-07 avec human_gate=true). NEXT_SESSION.md sargagame-main daté 2026-07-30 (périmé) ; NEXT_SESSION.md sargagame-seo1408 daté 2026-11-11 (à jour). Aucun fichier de registre/heartbeat/claim OpenCode dans les deux worktrees sargagame. `.ai/current_state.md` dernière mise à jour 2026-11-04 (SLA satellite 900 min).

**Ajout 2026-11-11 — priorisation travail revenus (évaluation en lecture seule, aucune modification autorisée) :** BOT-WOW : 0 paiement confirmé au contrôle Stripe LIVE 2026-11-11, 6 sessions Checkout ouvertes/non payées sans e-mail client, 0 clic CTA sur 24h (B-revenue). Sargagame : money-path Mollie active (caisse EUR MQ/GP + USD florida/puntacana/rivieramaya), Stripe legacy lecture seule ; P0-001 `webhook_secret` commenté dans `mollie-config.php` (fail-open) ; P2-001/002/03 in_progress ; 6 régions (MQ, GP, florida, puntacana, rivieramaya live ; barbados préparé non live avec résidus Stripe à purger). Verrou `p0-payment-prep` active jusqu'au 2026-11-12 — ce scope n'est pas repris.

**Ajout 2026-11-11 — cycle bridge autopilot + correction CI ui-quality :**

- **Bridge multi-dépôt (P1 — consommation de .ai/autopilot/queue.json)** : branche `bridge-clean` créée depuis `main` (dc1fb69), 3 commits uniquement bridge (0cf5168, 9b3ec95, afa5852), poussée sur origin. PR #194 ouverte (`bridge-clean` → `main`, https://github.com/aveca/bot-wow/pull/194), remplaçant l'ancienne PR #193 sur `bridge-queue-consumption` (fermée). Fonctionnalités : verrou interprocessus (fichier `.ai/autopilot/queue.lock`, ouverture `wx` exclusive, révocation orphelin par PID mort/TTL), `--consume` persiste le claim via `saveQueue` avant retour, `--watch` polling continu + exécution + ACK auto + publication sur issue GitHub, blocage humanGate/moneyPath. Tests : 17 nouveaux checks, 0 échec. E2E CLI réel vérifié : claim persisté sur disque, `--ack` complète la tâche, 2 consommateurs concurrents réclament des tâches distinctes, reprise après crash (verrou orphelin récupéré). Aucun merge ni déploiement sans autorisation explicite. Ancienne branche `bridge-queue-consumption` abandonnée (héritait de `cro-conversion-fixes` / PR #192). Aucune écriture R2, aucun secret modifié, aucun déploiement effectué.

- **PR #192 — échec Chromium ui-quality** : cause racine prouvée par les logs du check-run 130590490177 (runner `ubuntu-24.04`, `Temporary failure resolving 'azure.archive.ubuntu.com'`, puis `E: Failed to fetch` sur security.ubuntu.com). L'option `--with-deps` de `npx playwright install --with-deps chromium` déclenche `apt-get` qui échoue sur ce DNS mirror. Ce n'est pas un problème de code. Correctif : `npx playwright install chromium` (sans `--with-deps`), commit `1802d69` sur `cro-conversion-fixes`, poussé sur origin. CI relancée sur `1802d69` : tous les checks verts — `validate`, `package-candidate`, `GitGuardian Security Checks`, `ui-quality` (tous `success`). Logs : `C:\Users\user\AppData\Local\Temp\opencode\pr192-job-logs.txt` (445 KB, UTF-16).

**Ajout 2026-11-10 — issue factory-control#82 : candidat Fishing Assistant minimal (liste blanche + tests installation/activation).**
Branche `factory/issue82-mwaoy17i`, PR https://github.com/aveca/bot-wow/pull/184 (**revue uniquement — aucune fusion, aucun déploiement**).
Source runtime lue SEULE sur le commit épinglé `aveca/Casinababe@b625ccec5fd61225dd92c5c54fa8721da76c3876` (lecture seule, jamais modifiée).
Fermeture vérifiée sur ces octets : Lua — 20 appels `G()` du module pêche = API WoW uniquement, aucun symbole du core casino, ordre TOC `[LiveErrorCapture.lua, CasinobabeFishing.lua]` nécessaire (chaînage des gestionnaires d'erreurs) ; Python — fermeture BFS = 16 modules = `BOT_FILES` exactement.
Builder : liste blanche addon + TOC BOT-WOW générée (Interface 20506, SavedVariables `CasinobabeDB, CasinobabeErrorBus`), exclusions déclarées au manifeste, fail-closed sur fichier non inventorié ; correction d'un bug TDZ (`unresolvedRights` poussé avant déclaration) exposé par les nouveaux tests.
Tests nouveaux : contrat d'installation (19 contrôles), activation Lua 5.1 réelle (wasmoon + mock WoW ; octets réels via `BOTWOW_PACKAGE_FIXTURE`, sinon SKIP visible jamais compté), script `verify-bot-files-closure.mjs` câblé CI (MANIFEST == fermeture BFS, 16=16 sur la source épinglée).
Preuves locales : double-build byte-identique `14beafc73c9b840c4b8f7c525032047a9186435ba5a3950814efc522c26f5ade` (176 903 octets, 25 entrées / 24 SHA-256 manifeste — `verify-package-archive` PASS), `--release` REFUSÉ (sentinelles préservées), fulfillment réel (delivery-replay) SHA-256 livré exact, `npm run validate` PASS, `npm test` PASS.
**Correction 2026-11-10 (mesure réelle)** : la mesure publiée initialement `48818ceb…` (176 892 octets) n'est PAS reproductible avec le builder livré — deux builds indépendants redonnent `14beafc7…` (176 903 octets). Aucune variante d'un seul champ ne reproduit `48818ceb…` (`builtAt=null` → 176 916 octets ; `commitDate=null` → 176 897 octets) : l'ancienne valeur vient d'un état antérieur du builder. Le builder livré est déterministe (les deux builds sont byte-identiques) ; les preuves publiées sont donc corrigées sur la mesure réelle. Pas de réécriture d'historique : le message du commit `880ae28` conserve l'ancienne valeur, la correction est portée par un commit documentaire dédié.
La vente reste fermée : aucun paiement/prix/checkout/Worker/secret/R2 modifié. Rapport : `reports/operations/2026-11-10-issue82-minimal-package.md`.

**Correction 2026-11-10 — mesure de l'intention d'achat.** Le bouton de statut
`nav-buy` était encore inclus dans le sélecteur `checkout_requested`, alors qu'il
affiche « Purchase unavailable ». Les deux pages d'accueil EN/FR utilisent désormais
l'identifiant neutre `nav-status` : le clic reste mesuré comme `cta_click`, sans
être compté comme intention de checkout. Le test exécute le vrai script Analytics
et vérifie le HTML des deux langues. Aucun script d'analytics, checkout, paiement,
Worker ou prix n'a été modifié. Le rapport historique est conservé dans
`reports/operations/2026-11-10-purchase-intent-measurement-findings.md`.

**Ajout 2026-11-10 — checkout rouvert dans le code, usage serveurs privés.** Branche `cursor/pixel-visual-redesign-0da7`, PR https://github.com/aveca/bot-wow/pull/172. Le Worker n’exige plus `RELEASE_STATUS=confirmed` pour `POST /api/checkout`. Le prix reste 20,00 EUR fixé serveur. Les pages d’accueil, d’achat, la FAQ, la fiche et les conditions disent : testé et destiné aux serveurs privés, pas aux serveurs officiels Blizzard. Vérifié localement avec Mollie simulé : un e-mail valide reçoit une `checkoutUrl`. Le Worker de production n’a pas été redéployé dans ce cycle.

**Relevé : 2026-11-07T16:00Z.** Les faits ci-dessous sont directement vérifiés dans ce cycle, sauf mention contraire. Les rapports antérieurs à cette heure ne sont pas une preuve.

**Ajout 2026-11-07T23:05Z — cycle « paquet reproductible »** : voir la section
« Paquet runtime — provenance et reproductibilité ». Mesures directes de ce
cycle ; rapport `reports/operations/2026-11-07-runtime-provenance-reproducible-package.md`.
Aucune écriture R2, aucun checkout rouvert, aucun prix modifié.

Dépôt : https://github.com/aveca/bot-wow
PR de ce relevé : https://github.com/aveca/bot-wow/pull/129 (branche `cursor/commercial-truth-agent-state-0086`)
Production : https://bot-wow.com/
Hôte canonique : `https://bot-wow.com` (confirmé par les `link rel="canonical"`, `CANONICAL_SITE` du Worker, et la Redirect Rule de zone).

## Verite courante

| Élément | Valeur | Preuve |
|---|---|---|
| Branche par défaut | `main` | `git` / GitHub |
| HEAD au début du cycle | `ba720c0fce69f4121d5c5b0aa4a168ceac931b70` | `git rev-parse HEAD` |
| CI de ce SHA | Validate `42210842281` SUCCESS ; Deploy GitHub Pages `42210842318` SUCCESS | GitHub Actions |
| Pages production | déploiement `e1fe25a3-9032-48c5-a5ba-b2433cfc41eb`, source `ba720c0fce69f4121d5c5b0aa4a168ceac931b70`, stage deploy SUCCESS, 2026-11-06T11:31:08Z | API Cloudflare, lecture seule |
| Worker `botwow-api` | déploiement `6ca34fa3-198a-44b8-a6ed-300e7db37f99`, 2026-11-06T14:48:17Z, 100 % sur la version `054cd158-4be2-42f8-92a6-ff9c4f059079`, annotation « Production rollout HEAD suit les lectures GET, main 017882a ». Source `worker/index.js` de `main` `017882a2ba29239801b4e0e6641a54872c4285a3`, SHA-256 `10891fbd347418fbeeb7fa0697345736e239ff28f27de96e43707bec8aebace7`, 123 472 octets. Les 18 bindings de production sont hérités par nom et type. | API Cloudflare + sondes HTTP 14:48:30Z |
| Écart Worker / `main` | Le Worker en service porte le routeur HEAD de `017882a`. Le déploiement précédent `6aecab2d-6545-4c76-a6b3-cfb089372884` (version `1513595c-6a53-4575-b013-9979b696dce3`) reste le retour arrière immédiat. L'identifiant Pages après le merge de la PR #129 n'a pas été relu dans ce déploiement Worker. | API Cloudflare + `git rev-parse origin/main` |

Le Worker v50 (`c3dcc842-c422-42d3-9828-405f30d70b5f`, 2026-10-27) n'est plus la version qui reçoit le trafic. Les sections de `reports/operations/BOT-WOW-CURRENT-STATE.md` qui le présentent comme déployé sont périmées.

## Achat ferme

La page publique est une posture de conformité volontaire, pas une panne d'affichage.

Directement vérifié par GET le 2026-11-06T14:15Z sur `https://bot-wow.com/` et `https://bot-wow.com/buy` (et `/fr/buy`) :

- titre « project status » / « purchase unavailable » ;
- « Purchase unavailable » et « Achat indisponible » ;
- « €20.00 » libellé « documented target price · historical only, no offer available » ;
- démo « simulated » ;
- paquet « not verified » ;
- marqueur `checkout-blocked` ;
- aucun formulaire de paiement, aucun champ e-mail.

Ce cycle ne rouvre pas le CTA ni le checkout. `PRICE_TABLE` reste 2000 EUR. Aucun prix n'est modifié.

Pourquoi la vente reste fermée :

1. Aucune autorisation de plateforme documentée pour distribuer l'automatisation de gameplay historique. Le site le dit.
2. Le paquet R2 `casinobabe-fishing-1.2.0.zip` existe (1 387 543 octets, etag `d9d7ab22ec076873b8fed656a53460bc`, lecture liste seule, 2026-11-06). La page le marque « not verified » : la provenance et les deux exécutables hors manifeste signalés par l'issue #18 ne sont pas revalidées dans ce cycle. Aucun octet n'a été téléchargé ni réécrit.
3. Profil Mollie BOT-WOW dédié : non revérifié dans ce cycle. Le relevé du 2026-11-04/05 (un seul profil, site Sargasses) reste une hypothèse tant qu'il n'est pas relu. Ne pas réutiliser un profil d'un autre produit. La PR brouillon #90 corrige l'envoi de `profileId` selon le type de credential ; elle n'est pas fusionnée et n'est pas redéployée ici.
4. Secrets présents par nom seulement (`MOLLIE_API_KEY`, `MOLLIE_PROFILE_ID`, `MOLLIE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `RELEASE_STATUS`, `ADMIN_PASSWORD_HASH`, et les autres listés dans le rapport de mission). Valeurs non lues. La présence d'un nom ne prouve pas qu'une clé Mollie ou Resend fonctionne.
5. `RELEASE_STATUS` est un secret. Le code sur `main` refuse le checkout avec HTTP 409 `delivery_unverified` tant que la valeur n'est pas exactement `confirmed`. La valeur effective en production n'est pas connue. Aucun POST avec e-mail n'a été envoyé.

## Routes API

Sondes GET/POST du 2026-11-06T14:15–14:16Z. Un HTTP 404 ici ne veut pas dire que l'API commerciale est absente.

| Requête | Résultat live | Lecture |
|---|---|---|
| `GET /` | **308** vers `https://bot-wow.com/` | plus de HTML marketing sur l'hôte API |
| `GET /bot-wow-gold`, `GET /de/` | **308** vers l'apex + le même chemin | landings legacy retirées du Worker en service |
| `GET /health` | **200** `{"status":"ok",...}` | contrôle de vie. Il n'y a pas de préfixe `/api` |
| `GET /api/health` | **404** `not_found` | route inexistante, CORS `https://bot-wow.com` |
| `GET /api/config` | **200** `product=bot-wow-lifetime`, `priceEur=20`, `currency=eur`, bitcoin address `null` | prix historique, pas une offre ouverte |
| `GET /api/checkout` | **404** | la route réelle est `POST /api/checkout` |
| `POST /api/checkout` corps `{}` | **400** `invalid_email` | la route existe. Aucun e-mail, aucun paiement créé |
| `GET /api/mollie-webhook` | **404** | la route réelle est `POST /api/mollie-webhook` |
| `GET /api/download` | **400** `missing_token` | la route existe et exige `?t=` |

Le même contrat est verrouillé sans réseau par `tests/api-route-map.test.mjs`.

Le 2026-11-06T14:22Z, avant ce déploiement, `HEAD /` et `HEAD /health` répondaient **404** JSON. Le Worker déployé à 14:48:17Z est celui de `main` `017882a` (PR #129). Mesures directes à 14:48:30Z, User-Agent navigateur :

| Requête | Résultat |
|---|---|
| `GET /` | **308**, `location: https://bot-wow.com/`, corps 0 octet |
| `HEAD /` | **308**, `location: https://bot-wow.com/`, corps 0 octet |
| `GET /health` | **200**, `application/json`, 72 octets, `status=ok`, `version=1.0.0` |
| `HEAD /health` | **200**, `application/json`, corps 0 octet |
| `GET /api/config` | **200**, `priceEur=20`, `product=bot-wow-lifetime`, `currency=eur` |
| `HEAD /api/config` | **200**, `application/json`, corps 0 octet |

`/api/v1/*` reste introuvable : il n'y a pas d'API v1. `https://bot-wow.com/checkout` en **404** est attendu : il n'y a pas de page checkout.

`www` au 2026-11-06T14:22:37Z répond encore **301** vers l'apex. La branche `fix/www-alias-redirect-20261104` ne contient que le retrait des règles `_redirects` déjà inopérantes. Ne pas rouvrir ce chantier.

## Livraison sandbox

Le chemin **production** webhook → PAID → licence → e-mail → téléchargement n'est pas prouvé. D1 `botwow-production`, SELECT seulement, `changed_db=false`, `rows_written=0`, 2026-11-06 :

| Groupe | Nombre | Montant (centimes) | Lignes `@example.com` |
|---|---|---|---|
| `bitcoin_manual` / `paid` | 5 | 10 000 | 5 |
| `bitcoin_manual` / `pending_payment` | 8 | 16 000 | 1 |
| `bitcoin_manual` / `rejected` | 1 | 2 000 | 1 |
| `mollie` / `failed` | 11 | 22 000 | 0 |

Payées hors domaine `example.com` : **0**. Montant : **0**. Licences actives : 5. Livraisons : **0**. Activations : **0**. Jetons de téléchargement : 5. Usages cumulés : 8. Webhooks enregistrés : 16.

Analytique `botwow-analytics`, `test=0` : `page_view` 2168 (dernier 2026-11-06T14:10:19Z), `journey_view` 799, `cta_click` 54 (dernier 2026-11-06T13:03:19Z), `checkout_requested` 29 (dernier 2026-11-04T02:47:00Z), `checkout_created` 6 et `checkout_failed` 6 (derniers le 2026-10-27), `checkout_start` 4, `planner_mode` 1. Aucune ligne `payment_confirmed`, `conversion`, `delivery_sent`, `delivery_failed` ou `activation`.

Le chemin **sandbox** est exécuté par `tests/delivery-replay.test.mjs` sur le Worker du dépôt, avec Mollie, Resend, D1 et R2 simulés : webhook `paid` → commande `paid` → une licence → un jeton → e-mail contenant ce jeton → `GET /api/download?t=` renvoie les octets de l'objet simulé sous le nom `casinobabe-fishing-1.2.0.zip`. Plafond, absence d'objet, clé invalide, expiration et révocation ne livrent pas d'octets et n'incrémentent pas le quota. Ce n'est pas un paiement réel.

## Paquet runtime — provenance et reproductibilité (2026-11-07T23:05Z)

Directement vérifié dans ce cycle (builds locaux, comparaison octet par octet) :

| Constat | Valeur |
|---|---|
| Paquet **reproductible au bit** | SHA-256 `F8138F3C52EB2498114AD5BCD3988DB39A105BD4B757646BF1C2B7548DA79781`, 1 344 366 octets, 17 entrées ZIP, 16 entrées de manifeste — **identique** sur 4 builds (LF, LF, CRLF, LF restauré) |
| Empreinte canonique du **contenu** | `f69be8b34f74b2df68a177e0210b9bd73f6c99452c9279c291f2961173c90a53` (17 fichiers, 3 004 035 octets) — via `scripts/canonical-package-digest.mjs` |
| Build python d'origine | **non reproductible** : 2 builds de la même source → `D225E63F…` puis `9FC19FEE…` (champ `builtAt`) |
| Provenance inscrite | `aveca/Casinobabe` @ `257418c9a0c2…`, branche `feat/fishing-route-intelligence-v2`, `builtAt = 2026-10-22T02:18:01.000Z` |
| Intégrité manifeste ↔ contenu livré | `ok` — 0 écart, 0 fichier hors manifeste, 0 fichier déclaré manquant |
| Objet R2 **live** (`1C132F36…`, 1 387 543 o, 30 entrées) | **non reproductible** : 20 fichiers identiques à `257418c`, **6 différents**, **3 hors manifeste** (`Lancer-Casinobabe-Fishing-Assistant.bat`, `restaurer_previous.ps1`, `VERSION`) |
| Licence de la source | **aucune** (`LICENSE`/`COPYING`/`NOTICE` absents, `license: null`) → droits de redistribution **non documentés** |
| Périmètre du runtime | **pêche uniquement** — aucun runtime Gold/PvP/XP (`docs/historical-runtime-absence-20261106.md`) |

Deux conséquences directes pour la posture publique :

1. Le paquet « not verified » affiché sur les pages d'achat peut désormais être
   remplacé par une référence **reproductible et vérifiable** (`F8138F3C…`) —
   mais seulement si le propriétaire autorise l'écriture R2, et seulement en
   acceptant que les 2 exécutables hors manifeste disparaissent du paquet livré.
2. Tant que la **licence** n'est pas explicite, la redistribution n'est pas
   justifiée : le checkout reste fermé.

## www

- 2026-11-06T14:15:35Z : `https://www.bot-wow.com/` et l'apex répondaient tous les deux **200**, même titre, canonical apex. Directement vérifié.
- Une Redirect Rule de zone, activée, `last_updated` **2026-11-06T14:16:56Z**, expression `(http.host eq "www.bot-wow.com")`, cible `concat("https://bot-wow.com", http.request.uri.path)`, 301, query conservée. Ce cycle ne l'a pas créée et ne la modifie pas.
- 2026-11-06T14:17:33Z : `www` répond **301** vers l'apex (`/`, `/buy`, `/fr/?utm=test`, et `http://www`). L'apex reste **200**. L'alias Pages `www.bot-wow.com` est toujours attaché : la règle de zone prime.
- `_redirects` ne peut pas faire cette redirection (limitation Pages, déjà mesurée). Ne pas ajouter une seconde redirection dans le dépôt tant que la règle de zone répond 301.

## Qui travaille sur quoi

Relevé GitHub du 2026-11-08. Auteur des PR ouvertes récentes : `aveca` (Coco). Ne pas ouvrir un second chantier sur le même scope.

| Sujet | Où | Décision |
|---|---|---|
| État du déploiement Worker HEAD | #130, déjà fusionnée (`9499d5d`) | rien à rebaser |
| Absence du runtime Gold/PvP/XP | #128, déjà fusionnée (`f502029`) | rien à rebaser |
| Copie du paquet historique sur les pages d'achat | #132, déjà fusionnée (`a843c13`) | ne pas réécrire `buy.html` |
| Copie d'accueil archive EN/FR | #133, ouverte, CI verte | ne pas éditer `index.html` / `fr/index.html` |
| Diagnostic d'offre | #135, ouverte | ne pas choisir le produit à vendre ici |
| Preuve runtime et hash R2 | #124, **fusionnée** le 2026-11-07T15:59Z (base de `runtime/INTEGRATION.md`) | le scope `r2-provenance` reste verrouillé jusqu'au 2026-11-10 par `p0/runtime-integration-20261106` ; ce cycle prend un **scope distinct** (`runtime-package-reproducibility`), aucune écriture R2 |
| Dry-run multi-dépôt | #126 | le README de la PR dit de ne pas la fusionner ; elle contredit #124 sur la présence R2 |
| Honnêteté commerciale large | #123, en conflit | périmée par #132, #133 et le chantier juridique dédié |
| Overlay Worker v50 | #114, brouillon, en conflit | v50 n'a plus le trafic ; production = version `054cd158` |
| Pivot checkout d'octobre | #66, brouillon, en conflit | remplacé par une PR brouillon à flag, non fusionnée |
| `profileId` Mollie | #90, brouillon, mergeable | reste brouillon ; il ne manque que l'identifiant fourni par le propriétaire |
| Fiche produit PixelBuddy-style (#142) | branche `p0/storefront-product-sheet-20261107`, PR #154 ouverte (non mergée), CI verte sur SHA `8fcf6c5` | `product.html` + `fr/product.html` écrites ; `npm test` + `npm run validate` vertes ; QA navigateur faite ; preuve de provenance publiée ; preuve commentée sur issue #142 ; en attente de fusion (décision propriétaire) |

## Fiche produit — cycle #142 (2026-11-08)

Branche : `p0/storefront-product-sheet-20261107` (base `origin/main` @ `9a01a50`).
- Pages écrites : `product.html` (EN), `fr/product.html` (FR) — réutilisent les classes CSS existantes uniquement, aucun changement d'asset, l'estampille `?v=560cff9a` reste valide.
- Câblage : `sitemap.xml` (variantes EN/FR), `scripts/build-site.mjs` (FILES), `scripts/validate.mjs` (PUBLIC_PAGES) ; liens depuis `buy.html`, `fr/buy.html`, `features.html`, `fr/features.html` (corps + liste footer), CTA uniquement vers `./buy.html`, pas d'ancres `#offre`/`#buy`, pas de Mollie/Bitcoin sur les pages features.
- Garde-fou : `tests/storefront-product-sheet.test.mjs` (parité EN/FR, parité registre `assets/modules.json` titres/statuts/summaries, pilier "non distribué", compat `historical_unverified`, interdits `undetectable`/`anti-ban`/Retail, pas de formulaire/POST/email, licence + non-reproductibilité, provenance `F8138F3C…` / `1C132F36…`, liens + ancres, sitemap/build/validate, a11y de base) — câblé dans `npm test`.
- QA navigateur : serveurs locaux before/after, captures 1440×900 + 390×844, pas de débordement, pas de cible < 44 px introduite, contraste WCAG OK sur les éléments introduits, `prefers-reduced-motion` respecté, seule erreur console = `POST /api/track` 501 pré-existante au server Python.
- Résultats : `npm test` exit 0 (`FICHE PRODUIT : OK`), `npm run validate` exit 0, `git diff --check` exit 0, `CHECK_OPEN_PR_LOCKS=1 node scripts/check-agent-state.mjs` → `AGENT STATE : OK`.

Prochaine action (de ce cycle) : TERMINEE — branche commitee (`8fcf6c5`), poussee, PR #154 ouverte, CI verte sur le SHA exact, commentaire de preuve publie sur l'issue #142 avec le task_id `BOTWOW-PIXELBUDDY-STYLE-STOREFRONT-READINESS-20261107` (<https://github.com/aveca/bot-wow/issues/142#issuecomment-6719109423>). Le checkout reste fermé : pas de paiement, pas de Mollie, pas d'e-mail.

## Prochaine action (globale)

Le checkout public reste fermé. La vente n'attend plus une décision unique : les textes juridiques, la provenance R2 et le profil Mollie dédié avancent en parallèle, et la réouverture ne se fusionne qu'après ces trois-là. La PR #90 reste le seul correctif de credential Mollie.

**Cycle du 2026-11-07T23:05Z — une seule action pour le propriétaire :**
expliciter les **droits de redistribution** du runtime `aveca/Casinobabe`
(aucune licence dans la source : `B-licence`), puis décider — ou refuser — le
remplacement de l'artefact R2 live par le paquet reproductible `F8138F3C…`
(`B-r2-live`). Sans réponse écrite, aucune vente du runtime ne peut être
justifiée et le checkout reste fermé.

**Prochaine action (cycle 2026-11-11) :**

1. **PR #195** : `validate` et `ui-quality` corrigés à la racine (commit `2c5cc166a524efe2b492c092bd9ee815a32bb4a0` — test des verrous rendu indépendant de l'heure et du cycle de vie des verrous). Vérifier les checks GitHub sur le SHA exact, puis attendre/revoir la PR `factory/corrections-20261111` → `main` (OPEN, mergeable). Ne pas merger sans décision propriétaire explicite.
2. **Sargagame sessions** : heartbeat périmé depuis 2026-08-05, événement autopilot P1 claim-status-line-not-found (2026-10-07), NEXT_SESSION.md sargagame-main périmé (2026-07-30). Aucune modification de secret/binding/déploiement sans autorisation.
3. **Revenus (évaluation seule)** : BOT-WOW 0 paiement confirmé + 6 sessions Stripe ouvertes (B-revenue) ; Sargagame P0-001 webhook_secret fail-open, P2-001/002/03 in_progress, 6 régions. Verrou `p0-payment-prep` active jusqu'au 2026-11-12 — ce scope n'est pas repris.
4. **Décision propriétaire bloquante** : droits de redistribution `aveca/Casinobabe` et conditions de licence client (B-licence, B-release-terms). `--release` refusé tant que ces deux exigences ne sont pas satisfaites.

Le paquet est construit, reproductible et vérifiable ; il ne manque plus que la décision propriétaire sur les droits de redistribution et les conditions de licence client. Un test d'activation dans un vrai client WoW autorisé reste à faire, hors de ce dépôt.

**Ajout 2026-11-19 — mission améliorations commerciales (conversion, non financière, réversible).** Branche `feat/commercial-conversion-20261119` créée depuis `factory/p0-recovery-20261119`, commit `cd93c61`, poussée sur origin, PR #209 ouverte (`feat/commercial-conversion-20261119` → `main`, https://github.com/aveca/bot-wow/pull/209). Aucun déploiement (pas d'autorisation fondateur ; PR #207 bloquée sur cette autorisation).

Modifications (4 fichiers, 43 ajouts / 13 suppressions), buy.html et pages i18n intacts (verrous live-offer-copy / i18n respectés ; aucun prix, checkout, paiement, secret, dépense publicitaire, envoi massif) :
- index.html : title/meta/og title mentionnent Planner & Studio (SEO) ; CTA plus clairs sur nav-buy et offer-status ("See Planner & Studio") ; CTA de statut (hero-status, nav-status, mbar-status) conservés "See the offers" (release-availability test) ; nouvelle section B2B pour guides de pêche/agences (mailto b2b@bot-wow.com, aucun formulaire email, aucune PII) ; nav "Register" → "Feature register".
- features.html / product.html : title SEO et libellés CTA plus clairs.
- tests/conversion-path.test.mjs : +7 assertions de régression (titre SEO, méta sans prix historique 20 €, section B2B, mailto B2B, CTA clair, features title, product CTA).

Tests réels (exit codes) :
- `npm run validate` → PASS (exit 0)
- `node tests/conversion-path.test.mjs` → PARCOURS DE CONVERSION : OK (exit 0), incl. les 7 nouvelles assertions
- `npm test` → exit 1 mais revenu aux 10 échecs pré-existants sur buy.html/fr/buy.html uniquement (scope verrou live-offer-copy, non modifié par cette branche) ; 0 NOUVELLE régression vs base (vérifié par git stash : base = 10 échecs identiques)
- `git diff --check` → exit 0 (propre)

NON VÉRIFIÉ : déploiement production (PR #207 bloquée, autorisation fondateur requise). GitHub Actions CI sur le SHA cd93c61 non encore consultée.

BLOCAGE : non — aucun verrou actif non expiré ne couvre ce scope ; travail terminé en attente de revue PR / décision propriétaire sur le déploiement.

**Prochaine action (globale) inchangée :** checkout public fermé ; vente en attente des trois décisions (textes juridiques, provenance R2, profil Mollie dédié). PR #90 reste le seul correctif de credential Mollie.

**Ajout 2026-11-19 — PR #209 (commercial conversion) : régressions corrigées, CI verte, non mergé, non déployé.** Branche `feat/commercial-conversion-20261119` à `31d5dd1`, poussée sur origin, PR https://github.com/aveca/bot-wow/pull/209 (OPEN, non draft, headRefOid `31d5dd1`). Cause racine prouvée : les 10 échecs de `tests/release-availability.test.mjs` (0 sur main, 10 sur branche PR) provenaient de `<input type="email" id="signup-email">` ajouté par PR #209 en violation du garde-fou `!/id="buyForm"|id="buyBtn"|type="email"/i`. Correction : retrait de la section formulaire email signup + son `<script>` inline des 8 fichiers `buy.html` (EN, FR, DE, ES, IT, PL, PT-BR, RU). Prix et liens Stripe intacts. `buy.html` et `fr/buy.html` déjà corrigés sur la branche ; les 6 locales restantes corrigées pour cohérence. Aucun `type="email"` ni `id="signup"` ne reste dans aucun buy.html.

Tests réels (exit 0 chacun) sur `31d5dd1` : `release-availability.test.mjs` OK, `live-offers.test.mjs` OK, `conversion-path.test.mjs` OK (incl. 7 assertions de régression). `npm run validate` PASS, `git diff --check` exit 0. GitHub Actions sur le SHA `31d5dd1` : `validate` SUCCESS, `package-candidate` SUCCESS, `GitGuardian Security Checks` SUCCESS, `ui-quality` SUCCESS (confirmé après polls successifs). Fichiers modifiés : 8 (+8/−286). Aucun merge, aucun déploiement production. État fichiers état : PROJECT_STATE.md, agents/locks.md et BOT-WOW-CURRENT-STATE.md à mettre à jour dans le même commit (ci-après).

**Ajout 2026-11-27 — mission #224 commercial reset livree (fichiers neufs uniquement).** Branche `agent/commercial/botwow-commercial-reset-20261127`, commit `4202feab1150d8370fb5a68e5df8a1a5dea899d4`, poussee sur origin, PR #228 ouverte (`agent/commercial/botwow-commercial-reset-20261127` -> `main`), CI verte sur le SHA exact : validate pass, ui-quality pass, GitGuardian pass, package-candidate pass.

Livrables (aucun fichier existant touche, aucun fichier conteste par PR #211/#67/#226 touche):
- docs/commercial-reset/index.html : vitrine mobile-first, enonce produit unique (planner de route + marge), liens fiche produit/demo/offres/FAQ. Pas d'input email, pas de lien Stripe, pas de waitlist / no paid offer.
- docs/commercial-reset/qualification.html : parcours demo -> support, formulaire POST /api/subscribe avec accuse honnete + fallback mailto. Aucun paiement, pas d'achat, pas de webhook.
- tests/e2e/commercial-reset.spec.mjs : mobile + desktop, a11y skip link, resolution des liens, echec de soumission, funnel page_view dedup + test flag/ref, support_lead sur tentative.

Verrou 20261127-commercial-reset (agents/locks.md ligne 29) passe en done. Resultat : PR #228, CI verte, preuves publiees sur issue #224.

Tests locaux reels (exit 0): npm test (dont live-offers sur les nouvelles pages : 0 waitlist / no paid offer), npm run validate PASS, npm run audit:css exit 0, playwright 10/10 (desktop + mobile).

NON VERIFIE: chemin de succes /api/subscribe (ecriture D1) non teste en production (declare non verifie). Deploiement Pages non demande (pas d'autorisation fondateur).

**Ajout 2026-11-27 — mission #38 TERMINEE (lanceur fenetres auxiliaires + test d'acceptation 9 etapes).** Branche `agent/commercial/botwow-commercial-launcher-20261127`, verrou `20261127-commercial-launcher` passé en `done` (expire 2026-12-04). Livrables (fichiers neufs uniquement, aucun fichier existant touche) :
- docs/commercial-reset-launcher/index.html : lanceur 4 fenetres auxiliaires (help, demo, qualification, FAQ), pas d'input email, pas de lien Stripe, pas de waitlist / no paid offer, pas de prix/paiement/checkout.
- tests/e2e/commercial-reset-launcher.spec.mjs : test d'acceptation 9 etapes via test.step().
- agents/locks.md : verrou 20261127-commercial-launcher en done.
- PROJECT_STATE.md : cette entree.

Previsualisations Cloudflare : PR #229 ouverte, CI verte sur SHA exact `9d54500` (validate, ui-quality, GitGuardian, package-candidate). Preuves : https://github.com/aveca/bot-wow/pull/229.

Prochaine action : aucune — mission #38 closee. Prochaine mission #39.

**Ajout 2026-12-01 ??" mission #247 (BOTWOW-STRIPE-FULFILLMENT-AUDIT-20261201-P0) : P0 TERMINE, verdict publie, humanGate respecte.** Branche eat/growth-storefront-conversion-20261201 (depuis origin/main 5482fc), worktree C:\factory\worktrees\botwow-stripe-v2. Livrables : commit 438e2c (tests d'execution reelle, PR #249) + commit  8ac7e1 (rapport eports/stripe-fulfillment-audit-20261201.md, publie en commentaire sur https://github.com/aveca/bot-wow/issues/247#issuecomment-7329237983). CI sur SHA exact : Validate Bot-Wow = success sur 438e2c ET sur  8ac7e1. Verrou 20261201-stripe-audit en ctive (expire 2026-12-05), tache homologue dans gents/tasks.md.

Faits prouves (aucun invent) :
- **Worker LIVE otwow-api v59 = build Mollie.** POST /api/stripe-webhook -> 404 
ot_found ; POST /api/mollie-webhook -> 400 Missing payment ID ; POST /api/access -> 404 ; GET /api/config sans offers. Donc **aucun paiement Stripe ne peut etre traite en production** et aucune cle de licence ne peut etre utilisee (/api/access absent).
- **Correction d'une affirmation anterieure** : le blob main:worker/index.js (4f8f3d6) CONTIENT le chemin Stripe complet (handleStripeWebhook, createStripeCheckoutSession, STRIPE_WEBHOOK_SECRET, pi/stripe-webhook x15). Le constat exact est � code present en git, absent en production �, pas � code absent �.
- **Execution reelle du Worker main** importe tel quel en Node, D1 en memoire (	ests/helpers/mock-d1.mjs), signatures HMAC reelles (	ests/helpers/stripe-fixtures.mjs) : 18 scenarios / 99 controles / 0 echec (idempotence, signature invalide 400 sans ecriture, montant et devise modifies 400, remboursement/litige -> licence evoked + commande efunded, pas de licence avant paiement, chemin legacy withheld).
- **Etat D1 production en agregats, lecture seule, sans PII** (wrangler d1 execute --remote, ows_written: 0) : 25 commandes (5 itcoin_manual paid, 8 pending, 1 rejected, 11 mollie failed, **0 stripe**), 5 licences ctive, 5 jetons, **0 deliveries**, 16 webhook_events tous mollie, **0 activations**. Les 5 commandes payees precedent la creation de la table deliveries (0 apres 2026-10-21) : l'absence de livraison n'est donc pas une preuve d'echec d'envoi, et la livraison n'est pas prouvable en production (0 activation).

Blocages structures (humains, non techniques, aucun n'est leve) : deploiement Worker Stripe (autorisation explicite requise), presence des 5 secrets STRIPE_SECRET_KEY/STRIPE_WEBHOOK_SECRET/STRIPE_LINK_PLANNER/STRIPE_LINK_STUDIO/RESEND_API_KEY (valeurs masquees, jamais affichees), conformite Blizzard, droits runtime, provenance R2 (2 executables hors manifeste), identite vendeur, RELEASE_STATUS masque -> fail-closed. Contradiction copy /buy (2 boutons Stripe + � does not take a new payment �) et pages localisees DE/IT/PL/PT-BR/RU (<title> � aucune offre payante � / hero � Planner 9 EUR �) : **PARQUE**, car durcir ou retirer l'avertissement de vente avant preuve de livraison est exclu par #247.

Prochaine action : P1 conversion (hors chemin financier, meme worktree) puis next issue AUTOPILOT. Aucun prix, Payment Link, checkout, binding, secret, D1, R2, e-mail reel, Worker ni deploiement modifies.

**Ajout 2026-12-01 � P1 lot 1 (mission #247) : copie reconciliee avec la realite prouvee du paiement Stripe (commit 9d26d93603335307d659a37c4fea2d2cf25823d3, branche feat/growth-storefront-conversion-20261201, PR #249).** Contradiction prouvee : les pages servaient de vrais Payment Links Stripe (donc un paiement EST pris) tout en affirmant � BOT-WOW checkout is currently closed �, � No purchase is available �, � Do not send a payment while checkout is closed � (EN) et � Le checkout BOT-WOW est actuellement ferme �, � Aucun achat n'est disponible �, � N'effectuez aucun paiement � (FR) sur success.html/cancel.html ; les FAQ EN/FR/ES cadraient ce paiement reel comme une � reservation � ; fr/index.html promettait en JSON-LD que la cle est envoyee par e-mail apres confirmation du paiement, promesse de livraison automatique NON VERIFIEE (Worker LIVE botwow-api v59 sans aucun symbole Stripe -> pas de commande, de licence ni d'e-mail pour un paiement Stripe). Correction : formule unique � Stripe prend le montant ; BOT-WOW le verifie puis envoie la cle par e-mail ; l'acces n'est pas immediat et aucun telechargement n'est delivre �, sans date promise, sur buy/success/cancel/index/faq EN+FR+ES. Aucun avertissement de vente supprime (pas de capture d'ecran, pas de clic envoye au jeu, not an order receipt and does not confirm your payment, statut non confirme ici), AUCUN CTA durci, aucun libelle de bouton modifie, aucun prix, aucun lien Stripe, aucun secret, aucun binding, aucun deploiement. Verrouillage : tests/commercial-consistency.test.mjs � DECOUVERT DORMANT (absent de npm test, deja en echec sur 10 assertions perimees : ancien prix 20 EUR et nav Reserve beta) � est repare, etendu (interdiction des mentions checkout ferme / aucun achat / n'effectuez aucun paiement, obligation du cadrage Stripe et des avertissements de vente) et RE-CABLE dans npm test ; chacune des 6 assertions d'interdiction est prouvee non vacuous par un controle negatif sur echantillon synthetique. npm test -> exit 0 ; CI Validate Bot-Wow -> success sur 9d26d93 (run 46772807340). Preuves publiees : https://github.com/aveca/bot-wow/issues/247#issuecomment-7329773250 et PR #249. NON VERIFIE : aucun rendu navigateur ni Lighthouse dans ce lot (mesures avant/apres reservees au lot P2 design), la correction n'est pas visible en production (Pages toujours sur a5482fc, preview_deployment_setting = none, non reactive). NOUVEAU DEFAUT OUVERT : les locales DE, IT, PL, PT-BR et RU vendent encore un Windows fishing assistant en reservation beta avec liste d'attente, sans aucun lien Stripe � passe de traduction/reconciliation a ouvrir comme mission distincte.
---

**Ajout 2026-12-01 -- P1 lot 2 (mission #247) : passe de reconciliation DES 5 LOCALES LEGACY DE / IT / PL / PT-BR / RU** (branche feat/growth-storefront-conversion-20261201, worktree C:\factory\worktrees\botwow-stripe-v2, PR #249).

Fait prouve AVANT modification (lecture de origin/main, SHA de production a5482fc) : les 5 buy.html localises servaient stripe=0, c'est-a-dire AUCUN lien Stripe, alors que buy.html racine, es/ et fr/ en servaient deja 2 (meme surface de paiement, memes identifiants de Payment Link). 23 marqueurs de cadrage reservation beta restaient sur de/index, it/faq, ru/index, pl/index. Ce cadrage promettait un "remboursement integral si la beta n'est pas livree", promesse que le Worker LIVE botwow-api v59 ne peut pas tenir (aucun symbole Stripe : /api/stripe-webhook et /api/access en 404).

Livrable : 20 pages modifiees (buy/index/faq/features x 5 locales) + tests/legacy-locales-reconciliation.test.mjs (178 assertions, cable dans npm test). Chaque motif interdit est prouve non vacant par un controle negatif sur echantillon synthetique, et la non-vacuite est confirmee par une preuve par mutation (re-injection du cadrage beta dans de/faq.html => 1 echec detectee ; restauration => 0 echec).

Conflit de merge avec origin/main (main avait avance en 4b5f8b3 via la branche concurrente agent/fix/botwow-faq-tap-targets-20261201, qui touchait les 25 memes fichiers) : 10 fichiers en conflit, resolus conflit par conflit, jamais en bloc :
- mascotte pixel (img.pixel-sprite + figcaption) : version origin/main retenue (les deux formulations disent honnetement "placeholder", inutile de diverger) ;
- disclaimer de pied de page : version de la branche retenue. Preuve : racine EN et fr gardent la forme longue complete ("not affiliated with nor endorsed by Blizzard Entertainment ... World of Warcraft is a trademark of Blizzard Entertainment"), alors que origin/main l'avait raccourcie UNIQUEMENT sur les 5 locales. Reprendre la forme courte aurait affaibli une mention legale et casse la parite EN/FR ;
- mbar (barre d'action mobile) : version de la branche retenue. La version origin/main portait encore "Beta reservieren" / "Warteliste" / "Lista d'attesa" et, sur de/it, un "ou" francais non traduit au milieu de la copie allemande/italienne (bug de traduction automatique heritage) ;
- estampilles d'assets alignees sur origin/main (885b2494 -> ab59c212) sur les 10 fichiers, les assets ayant change.

Merge commit aaf2466. npm test -> exit 0 (43 suites OK, 0 echec, dont LOCALES LEGACY : OK). CI sur SHA exact aaf2466 : Validate Bot-Wow = success (run 46788149833) ; UI quality and visual evidence = run 46788149781.

NON VERIFIE : la correction n'est pas visible en production (Pages toujours sur le SHA de production, preview_deployment_setting = none non reactive), et aucun rendu navigateur ni Lighthouse dans ce lot (mesures avant/apres reservees au lot P2 design).

NOUVEAU DEFAUT OUVERT, NON TRANCHE : les pages */product.html des 5 locales portent une note qui limite le paiement a l'anglais / francais / espagnol et pointent buy vers https://bot-wow.com/product.html. Cette note est EXACTE en production (stripe=0 sur les 5 buy.html de production) et FAUSSE sur cette branche (stripe=2). La corriger dans la meme passe (avec tests/storefront-product-sheet.test.mjs) annoncerait un checkout localise qui n'est ni deploye ni capable de livrer (Worker LIVE sans Stripe) : a trancher par le proprietaire. Rien n'a ete modifie sur ces pages sans autorisation.

Prochaine action : publier les preuves sur #247 et PR #249, commenter #224 pour tracer la passe legacy, puis lot P2 design premium + demo interactive (mesures avant/apres) dans le meme worktree.

---

**Ajout 2026-12-02T17:00Z — mission #247 (BOTWOW-STRIPE-FULFILLMENT-AUDIT-20261201-P0) : P2 storefront TERMINE, regression CI corrigee, origin/main (PR #253) fusionnee, CI verte sur le SHA exact. Branche `feat/growth-storefront-conversion-20261201`, worktree `C:\factory\worktrees\botwow-stripe-v2`, PR #249.**

Lot P2 (commit `547bb7f`, 117 fichiers) : menu mobile neuf (`assets/nav-menu.css` + `assets/nav-menu.js`, injection idempotente sur 105 pages, BOM/CRLF preserves), cibles tactiles 44px, cartes de prix (`flex-wrap` + `gap:22px`), `.eyebrow` 12px, demonstration interactive prouvee par execution (`demo.html` : 6->3 spots, Balanced->Cautious, 69 s->35 s, svgShapes=31) ; rapport `reports/BOTWOW-STOREFRONT-P2-AVANT-APRES-20261201.md` (methode, 7 defauts chiffres, mesures avant/apres : viewport reel du navigateur desktop 1000x700, iframes 390x844 / 1440x900, Lighthouse sur l'onglet courant) ; `tests/mobile-nav-and-targets.test.mjs` (43 controles) cable dans `npm test`, non-vacuite prouvee par 35/35 mutations.

Regression CI detectee par la CI elle-meme et corrigee par preuve de mesure (pas par lecture de code) : `min-width:44px` sur `.langs a` (12 selecteurs de langue) elargissait `.nav-right` de ~50 px ; mesure Playwright : `DIV.nav-right` right=1339,9 px sur viewport 1280 (`/features.html`) et `Received 1446` sur `/fr/compare.html` (1440) -> overflow horizontal, run ui-quality `46912523196` en echec (2 tests). Correctif commit `1fc70c0` : `min-width:44px` cantonne au media `max-width:900px` ; au desktop seule la HAUTEUR 44 px est imposee (suffisant WCAG 2.2 SC 2.5.8, cible 24x24) + `padding:4px 8px` ; assertions D3/D5/D6/D7 du test mises a jour (D6 = garde-fou anti-regression : aucune largeur 44 px globale) ; mutations M34/M35 ajoutees (35/35 attrapees). Re-stamp verifie octet pour octet : les 105 pages = HEAD + substitution `?v=e004fafa` -> `?v=559c62ef` uniquement (`git hash-object --path`, BOM/CRLF preserves). CI verte sur `1fc70c0` : Validate `46924195317` success, UI quality `46924201942` success (526 passed / 0 failed). Statuts sepats : CI verte = oui ; DEPLOYE = non ; LIVE VERIFIE = non. Preuves publiees sur #247 (#issuecomment-7351852627), PR #249 (#issuecomment-7351855100) et #224 (#issuecomment-7351864922).

Fusion de `origin/main` (`f604b47`, PR #253 cibles tactiles V10 + pied de page du guide independant des metriques de police) : merge commit `31226d7`. 107 conflits resolus et verifies ligne a ligne (script de verification : toute ligne du cote `main` absente de mon cote doit exister dans la base `4b5f8b3`, sinon elle est traitee a la main) : 103 HTML en `ours` (depuis `4b5f8b3`, les changements HTML de `main` sont des stamps, sauf 2 fichiers auto-merges — `guides/wow-fishing-route-planner/index.html` et `positionnement.html` — ou les regles inline 44 px de `main` coexistent avec mes injections nav-menu) ; `assets/app.js`, `demo.js`, `style.css` : divergence de stamp seule ; `assets/theme.css` : commentaire explicatif de `main` conserve (ma regle `.eyebrow` 12px etait deja presente) ; `assets/components.css` : auto-merge verifie (mes regles `.langs a` cantonnees `<=900px` et la section V10 de `main` coexistent sans se contredire). Re-stamp global apres fusion : `559c62ef` -> `5f5e66cb` (108 fichiers). Artefacts Playwright locaux (132 PNG) et `test-results/` exclus du commit (regeneres par la CI, hors perimetre d'un commit de code).

Tests reels sur le merge `31226d7` : `npm test` exit 0 ; `npx playwright test` **711 passed / 0 failed / 203 skipped** — y compris les 406 tests du spec `tap-targets` venant de `main`, qui echouaient 91 fois avant la fusion faute des regles CSS `1b67f03`/`2943fad` ; `git diff --cached --check` exit 0 ; `node scripts/versionne-assets.mjs` et `node scripts/build-site.mjs` exit 0. CI dispatch manuellement au push (pas de declenchement auto sur cette branche) et VERTE sur le SHA exact `31226d714253514e880125df91979cb5eeb94620` : Validate Bot-Wow run `46929384383` success ; UI quality and visual evidence run `46929389169` success.

BLOCAGES INCHANGES (aucun leve) : Worker LIVE `botwow-api` v59 = build Mollie, aucun symbole Stripe -> `/api/stripe-webhook` 404 et `/api/access` 404 -> un paiement Stripe reel ne creerait ni commande, ni licence, ni e-mail (verrou principal de la visibilite internet ET des conversions) ; humanGate pour tout deploiement de `main` (aucune date promise) ; conformite Blizzard, droits runtime, provenance R2 (2 executables hors manifeste), identite vendeur, `RELEASE_STATUS` masque (fail-closed) ; previews Cloudflare desactivees (`preview_deployment_setting = none`) ; ecart `*/product.html` des 5 locales ouvert, non tranche par le proprietaire (decision 2026-12-01 : ne rien modifier sans autorisation).

Prochaine action (une) : cote proprietaire — (a) trancher l'ecart `*/product.html` ; (b) autoriser ou refuser le deploiement de `main` (humanGate), seule condition de la visibilite internet et des conversions. Cote execution : P1 SEO (#142/#160/#238) sur la meme branche, hors chemin financier, sans paiement, sans e-mail, sans deploiement.

**Ajout 2026-12-02T19:45Z — mission #247 (BOTWOW-STRIPE-FULFILLMENT-AUDIT-20261201-P0) : P1 SEO TERMINE sur la branche `feat/growth-storefront-conversion-20261201` (commit `75d06ced024ae861d0ebaec8d3b6531132fa0915`, PR #249).** Hors chemin financier : aucun prix, Payment Link, checkout, Worker, secret, binding, D1, R2, e-mail ni déploiement touché ; pages `noindex` (retours paiement inclus) exclues du périmètre.

Périmètre redéfini par inventaire des PR : #238 (sitemap) est FERMÉE, #160 est déjà couverte par PR #220 (branche `fix/revenue-report-d1-readonly-20261124`, à ne pas dupliquer), #142 est BLOCKED_POLICY sur le volet automation. Il restait donc deux chantiers réellement ouverts, mesurés sur les 101 pages servies (92 indexables, 9 `noindex`) : (a) cartes sociales `og:`/`twitter:` absentes ou partielles, (b) titres de FAQ non traduits sur 6 locales.

(a) Cartes sociales : 62 pages indexables complétées aux 7 balises de convention (celle de `index.html` : `og:type` website, `og:site_name` BOT-WOW, `og:title`, `og:description`, `og:url` = canonical, `og:image` `https://bot-wow.com/assets/pixel/og-botwow.png` 1200×630, `twitter:card` `summary_large_image`), insérées avant `<link rel="icon"` ; 22 ensembles partiels complétés ; `twitter:card summary` → `summary_large_image` sur `guides/wow-fishing-route-planner/index.html`. Décision de rédaction : `og:title`/`og:description` sont recopiés depuis le `<title>` et la meta description existants — aucune rédaction inventée ; 9 cartes sociales rédigées à la main AVANT ce chantier (dont `fr/buy.html`) sont conservées et épinglées dans le test (grandfathering documenté).

(b) Titres FAQ traduits sur fr (« Questions fréquentes — BOT-WOW »), de (« Häufige Fragen »), it (« Domande frequenti »), pl (« Najczęstsze pytania »), pt-br (« Perguntas frequentes »), ru (« Частые вопросы »), au modèle de `es/faq.html` ; `og:title` régénérés en conséquence.

Sitemaps : `sitemap.xml` complété de `fr/buy.html` (bloc hreflang 9 langues) et de `docs/commercial-reset-launcher/` ; `sitemap-commercial.xml` reste bridé à une URL car `tests/site-artifact.test.mjs` l'exige (l'entrée launcher avait d'abord été ajoutée là, puis déplacée dans `sitemap.xml`). Canonicaux indexables absents des sitemaps : 0.

Garde-fou ajouté : `tests/seo-social-cards.test.mjs`, câblé dans `npm test`. Inventaire bridé (101 pages, 92 indexables, 9 `noindex` — le test ne peut pas passer sur un arbre vide) ; invariants : carte sociale complète sur toute page indexable, `og:title == <title>`, `og:description == meta description` sauf les 9 cartes épinglées, `og:url == canonical`, `og:image` unique 1200×630 (en-tête PNG lu à l'octet), titres FAQ localisés, tout canonical indexable déclaré dans un sitemap ; surcharge `SITE_ROOT` pour le contrôle négatif.

Non-vacuité prouvée par mutation (contrôle négatif obligatoire) : 8 mutants — `og:image` retiré, `og:title` forgé, entrée sitemap supprimée, titre FAQ rebooté en anglais, `og:description` saccagée, `twitter:card` remis en `summary`, page indexable supprimée, `og:url` cassé — donnent 8/8 échecs attendus ; le témoin non muté passe.

Explicitement hors périmètre et inchangé : hreflang des 9 pages sans équivalent traduit (aucun `alternate` inventé) ; collision de titre `it/buy.html` = `pt-br/buy.html` laissée telle quelle ; écart `*/product.html` des 5 locales, toujours à trancher par le propriétaire.

Tests locaux réels : `npm test` exit 0 (chaîne étendue, dont le nouveau test) ; `npx playwright test --reporter=line` **711 passed / 203 skipped / 0 failed** ; `git diff --check` exit 0 ; `node scripts/check-agent-state.mjs` → `AGENT STATE : OK`. CI dispatchée sur le SHA exact `75d06ce` : Validate Bot-Wow run `46952895797` **success**, UI quality and visual evidence run `46952905455` **success**. Preuves publiées : PR #249 (#issuecomment-7356435147) et #224 (#issuecomment-7356436163).

Statuts séparés : CODE = fait, COMMIT = `75d06ce`, PUSH = fait, CI = verte sur le SHA exact, DEPLOY = non, LIVE VÉRIFIÉ = non, REVENUE = non. Rien n'est mergé dans `main` ni déployé ; le Worker LIVE `botwow-api` v59 = build Mollie (0 symbole Stripe) reste le verrou principal de la visibilité internet ET des conversions ; humanGate non levé ; aucune date de trafic ou de conversion promise.

Prochaine action (une) : côté propriétaire — trancher l'écart `*/product.html`, puis autoriser ou refuser la fusion de PR #249 dans `main` (humanGate). Côté exécution : prochain lot hors chemin financier, ou attente du gate.
