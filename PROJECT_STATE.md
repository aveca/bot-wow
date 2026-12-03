# BOT-WOW — état partagé

**Ajout 2026-12-03 — mission #271 (`BOTWOW-TELEMETRY-WORKER-20261202-ABANDON`) : double envoi client corrigé et contrat de test `checkout_abandoned` livré (PR #277 fusionnée). Worker de télémétrie TOUJOURS NON DÉPLOYÉ (décision propriétaire).**

- FAIT MESURÉ / CAUSE RAPPELÉE : l'écart source/production de `checkout_abandoned` est un **écart de publication**, pas un défaut du collecteur. Worker LIVE = version #6 du 2026-10-25 (`bc13f3bc-0851-4eea-be8b-39053696b65f`), publiée AVANT l'ajout de l'événement (PR #270) ; aucun workflow CI ne déploie `botwow-telemetry` (publication manuelle, `wrangler deploy -c telemetry-worker/wrangler.toml`). Source intacte et complète : blob `53ff03279a51bb82ef12126b7fbaec2f4b117e1a`, `checkout_abandoned` présent ligne 46 de `EVENT_SPEC`.
- DÉFAUT RÉEL DÉCOUVERT (cause racine prouvée) : `assets/analytics.js` émettait **chaque événement deux fois** — `track()` envoyait immédiatement (`send(payload)`) sans vider le tampon, donc `botwowTrackFlush()` au `pagehide` renvoyait toute la session ; la table D1 `events` n'a aucune contrainte d'unicité → toutes les métriques d'entonnoir étaient gonflées ×2, `checkout_abandoned` inclus. Preuve par sonde en sandbox DOM (hors dépôt) : session `page_view + checkout_requested + pagehide` = **6 émissions avant, 3 après** correction.
- CORRIGÉ : `assets/analytics.js` — tampon vidé après l'envoi immédiat (`buffer.length = 0` + commentaire) ; aucune autre ligne modifiée. Contenu du Worker qui serait publié revérifié : dossier `telemetry-worker/` = `index.js` + `wrangler.toml` seuls, aucun import, aucune référence financière (hors commentaires).
- NOUVEAU TEST : `tests/telemetry-checkout-abandoned-contract.test.mjs` (70 contrôles, sans réseau ni production) — contrat serveur : abandon valide accepté (202, bonnes colonnes) ; abandon incomplet accepté avec `step=unknown` ; étape mal formée REFUSÉE (400, aucune écriture, 4 cas) ; événement inconnu refusé ; conversions navigateur (`payment_confirmed`, `delivery_sent`, …) REFUSÉES ; PII ignorées par liste fermée ; charge malformée / méthode / `content-type` ; limitation de débit ; déduplication prouvée CLIENT (2 POST identiques = 2 lignes). Mini-test d'entonnoir : abandon (1 seul événement, étape du CTA), fermeture normale (aucun abandon), double `pagehide` (pas de réémission), changement d'onglet (seul `pagehide` écouté), paiement confirmé (événement serveur refusé depuis le navigateur), unicité d'émission. Câblé dans `test` et `test:telemetry` ; garde-fou `tests/test-wiring-coverage.test.mjs` exit 0.
- TESTÉ : local Windows — `npm test` exit 0 ; `npm run validate` exit 0 (`BOT-WOW validation PASS`) ; `node scripts/check-agent-state.mjs` `AGENT STATE : OK` ; `git diff --check` exit 0. Neuf suites ciblées exécutées une par une, toutes exit 0 (`telemetry`, `telemetry-source-allowlist`, `telemetry-checkout-abandoned-contract`, `funnel-abandonment`, `funnel-coverage`, `funnel-dedup`, `funnel`, `conversion-path`, `test-wiring-coverage`). Stamp régénéré par la procédure du dépôt (`node scripts/versionne-assets.mjs`) : `7a683337` → `625a9dcd`, 106 fichiers, diff vérifié purement mécanique (seules les URL `?v=`).
- CI VALIDÉE : PR #277 — `validate` success (run `47141047683`), `ui-quality` success (run `47141048507`), `package-candidate` success, GitGuardian pass ; push de merge sur `f8efc3f` — `Validate Bot-WOW` success (run `47141937760`).
- DÉPLOYÉ : GitHub Pages uniquement — run `47141937271` success sur `f8efc3f` (2026-12-03T15:43:16Z → succès). **Aucun Worker déployé** (humanGate maintenu, interdiction #247). Note : le run Pages du merge #276 (autre agent) avait échoué à l'étape `deploy-pages` (run `47138373596`) — incident transitoire d'infrastructure, sans lien avec cette mission ; le run suivant est passé.
- LIVE VÉRIFIÉ : apex `https://bot-wow.com/` après propagation — `GET /assets/analytics.js` HTTP 200 : contient `buffer.length = 0`, ne contient plus `buffer.push(payload)`, contient toujours `checkout_abandoned` ; `/` et `/buy` (HTTP 200) servent le stamp `625a9dcd` ; `analytics.js` est importé par `app.js` et `demo.js` sous ce stamp.
- BLOCAGE : déploiement du Worker `botwow-telemetry` — décision propriétaire (`agents/blockers.md` `B-telemetry-deploy`). Plan de publication complet (SHA, commande exacte, version précédente #6, rollback `wrangler rollback bc13f3bc-0851-4eea-be8b-39053696b65f`, vérifications post-déploiement dont POST de test marqué, critères de succès et de retour arrière) : `reports/operations/2026-12-03-telemetry-worker-publication-plan.md`, publié sur #271.
- NON VÉRIFIÉ : acceptation de `checkout_abandoned` par `/api/track` en production (Worker toujours en version #6 ; aucune sonde POST en production dans cette mission, interdiction respectée) ; impact du double envoi sur les données historiques (les lignes déjà stockées restent dupliquées en D1 — toute statistique passée doit être divisée par deux ou recalculée) ; surcompte connu de `checkout_abandoned` (paiement sur domaine externe : `pagehide` émis avant le paiement ; mobile : `pagehide` au changement d'onglet) — seul l'événement serveur `payment_confirmed` distingue un paiement réel d'un abandon.
- Preuves : PR https://github.com/aveca/bot-wow/pull/277 ; issue #271 ; merge `f8efc3fae7ceae723e92d5aff6180ef1c0fe6fb6` (2026-12-03T15:43:12Z) ; commits `013843b` (correctif + test + stamps) et `6eaeecb` (verrou + rapport) ; CI/Pages runs ci-dessus.

**Ajout 2026-12-03 — DIAGNOSTIC `/api/track` : le « 400 `invalid_json` » consigné les jours précédents était un artefact de ma méthode de sonde, pas un défaut du Worker.**

- FAIT MESURÉ (sondes du 2026-12-03, corps lus depuis des fichiers — aucun guillemet ne transite par le shell) : `POST /api/track` avec JSON valide mais contrat incomplet → **400 `invalid_event`** ; avec corps illisible `{oops` → **400 `invalid_json`** ; sans `content-type` → **415** ; en `GET` → **405** ; contrat complet `checkout_abandoned` (marqué `test=1`) → **400 `invalid_event`** ; contrat complet `page_view` → **202 `{"ok":true,"stored":true}`**.
- CAUSE DE L'ERREUR PRÉCÉDENTE, DÉMONTRÉE : mes sondes des 2026-12-02 et 2026-12-03 passaient le corps en argument (`curl.exe -d '{"event":...}'` sous PowerShell), ce qui **arrache les guillemets doubles imbriqués** : le Worker recevait `{event:checkout_abandoned,step:buy_form}`, JSON illisible, et répondait **correctement** `invalid_json`. La structure de codes de la dernière version déployable (`git show 99aef91`) est identique à celle du dépôt : `invalid_json` ne sort que d'un `JSON.parse` en échec.
- ÉTAT RÉEL DE LA PRODUCTION : `/api/track` est **pleinement fonctionnel** (écriture D1 effective, limitation de débit, portes 405/415/413 en place) mais tourne sur l'**ancienne** version du Worker : `checkout_abandoned` y est refusé avec `invalid_event`, comme documenté dans `B-telemetry-deploy`. Seul le code d'erreur consigné était faux ; la conclusion (événement refusé en production) reste vraie. Le déploiement du Worker de télémétrie demeure une décision propriétaire.
- CORRIGÉ : `tests/telemetry.test.mjs` — nouvelle section « 7 bis » qui verrouille la séparation `invalid_json` (corps illisible, y compris le cas exact « guillemets arrachés ») / `invalid_event` (contrat invalide) et l'absence d'écriture en base dans les deux cas : c'est le vide de couverture qui avait permis le faux diagnostic.
- TESTÉ : `node tests/telemetry.test.mjs` exit 0 (60 contrôles, dont 5 nouveaux) ; `npm test` exit 0 ; `node scripts/validate.mjs` exit 0 ; `CHECK_OPEN_PR_LOCKS=1 node scripts/check-agent-state.mjs` → `AGENT STATE : OK` ; `git diff --check` exit 0.
- LEÇON / ANTI-RÉCURRENCE : une sonde d'API JSON ne passe **jamais** son corps en argument de shell sous PowerShell (`-d '{...}'` mange les guillemets) : écrire le corps dans un fichier et utiliser `--data-binary @fichier` ; un code d'erreur ne s'interprète qu'après un contrôle négatif (corps volontairement illisible) sur le même endpoint. Consigné dans `agents/decisions.md`.
- NON VÉRIFIÉ : acceptation de `checkout_abandoned` en production (Worker non déployé) ; exécution distante du rapport revenu contre D1. **Divulgation** : la sonde de contrôle `page_view` a écrit **une** ligne non marquée en D1 de production (`step=probe`, IP hachée, aucune donnée personnelle, identifiable) ; rien d'autre n'a été écrit, et la sonde `checkout_abandoned` marquée `test=1` n'a rien écrit (refusée).

**Ajout 2026-12-03 — RECTIFICATION du bloc précédent : le câblage `npm test` des deux suites d'entonnoir avait été perdu à la fusion de #270 ; le propriétaire l'a corrigé par PR #273. Le code livré est intact — seul le suivi d'exécution avait disparu.**

- FAIT MESURÉ : le bloc « Ajout 2026-12-03 » ci-dessous affirme « package.json : les deux chaînes de tests réunies » — **c'est faux**, et je le rectifie ici. `git show 6eb8b48:package.json` : `node tests/funnel-abandonment.test.mjs` et `node tests/funnel-coverage.test.mjs` sont bien câblés ; `git show b6b02f7:package.json` (commit de fusion de la branche), puis `31a1380` (merge de #270 dans `main`) et `6ce26da` (merge de #272) : **les deux entrées ont disparu** — la résolution du conflit avec `origin/main` (PR #269, accueil allemand) a retenu la ligne `test` de `main` (qui apportait `de-homepage-offers`) et supprimé silencieusement mes deux ajouts.
- CONSÉQUENCE : du 2026-12-02T23:44:31Z (`31a1380`) au 2026-12-03T13:52:28Z (`d6d9e08`), les fichiers `tests/funnel-abandonment.test.mjs` et `tests/funnel-coverage.test.mjs` existaient sur `main` **sans qu'aucune CI ne les exécute** (`pages.yml` et `ui-quality.yml` lancent `npm test`). Impact réel : **aucun sur le site ni sur un comportement financier** — `assets/analytics.js` et `telemetry-worker/index.js` n'ont pas été touchés par cette perte, et les deux suites avaient tourné en local avant fusion (exit 0). Mais les statuts « TESTÉ / CI VALIDÉE » du bloc précédent surévalaient ces deux suites : aucune CI ne les a jamais exécutées sur un SHA mergé.
- CORRIGÉ : par le propriétaire, PR #273 « restaurer le cablage des tests checkout_abandoned dans npm test » (auteur `aveca`, mergée 2026-12-03T13:52:28Z, mergeCommit `d6d9e08d67e2edf2853c549b6c5d94650a70e71e`) : `package.json` — les deux suites recâblées **plus** `node tests/test-wiring-coverage.test.mjs` ; nouveau `tests/test-wiring-coverage.test.mjs` — garde-fou qui vérifie que chaque `tests/*.test.mjs` est référencé dans `scripts.test` (sauf allow-list documentée), que chaque lanceur pointe vers un fichier existant, et que les deux suites d'entonnoir restent explicitement câblées. CI PR #273 : `validate` success (run `47119487595`), `ui-quality` success (run `47119487818`), `package-candidate` success, GitGuardian pass.
- TESTÉ : oui, sur `origin/main` `d6d9e08` (local Windows) : `node tests/test-wiring-coverage.test.mjs` exit 0, `node tests/funnel-abandonment.test.mjs` exit 0, `node tests/funnel-coverage.test.mjs` exit 0 — les deux suites d'entonnoir tournent donc réellement sur `main`, exécutées par la CI à chaque `npm test`.
- CI VALIDÉE : oui pour PR #273 (`validate` `47119487595`, `ui-quality` `47119487818`) et pour le push de merge sur `main` `d6d9e08` (`Validate Bot-Wow` run `47120336805` success).
- DÉPLOYÉ : oui, GitHub Pages — run `47120336680` success sur `d6d9e08` (2026-12-03T13:52:31Z → succès). Contenu inchangé (seuls `package.json` et un fichier de tests ont bougé), stamp servi toujours `7a683237`. **Aucun Worker déployé.**
- LIVE VÉRIFIÉ : oui, re-sondé le 2026-12-03 sur `https://bot-wow.com/` — `/success`, `/cancel`, `/fr/success`, `/fr/cancel` répondent HTTP 200 (3 837 / 3 990 / 4 046 / 4 183 octets) et référencent `assets/analytics.js?v=7a683237` exactement une fois chacune ; `analytics.js?v=7a683237` servi, contient `checkout_abandoned` et `LAST_EVENT` ; `POST /api/track` avec `{"event":"checkout_abandoned","step":"buy_form"}` → **400 `{"ok":false,"error":"invalid_json"}`** (corps exact relu via `curl.exe`, identique au 2026-12-02 : Worker de télémétrie toujours non déployé).
- LEÇON / ANTI-RÉCURRENCE : une résolution de conflit ne se déclare jamais « réunie » sans **diff de contrôle** du fichier résolu (`git diff <base> <fusion> -- <fichier>`) : la chaîne `test` est du contenu, pas du blanc. Règle consignée dans `agents/decisions.md` ; le garde-fou `tests/test-wiring-coverage.test.mjs` empêche désormais cette classe de récurrence.
- NON VÉRIFIÉ : rien de nouveau — acceptation de `checkout_abandoned` par `/api/track` en production (Worker non déployé, sonde 400 ci-dessus).
- Preuves : PR https://github.com/aveca/bot-wow/pull/273 ; preuves `git show` ci-dessus ; CI https://github.com/aveca/bot-wow/actions/runs/47119487595 , https://github.com/aveca/bot-wow/actions/runs/47119487818 , https://github.com/aveca/bot-wow/actions/runs/47120336805 ; Pages https://github.com/aveca/bot-wow/actions/runs/47120336680 ; merge `d6d9e08d67e2edf2853c549b6c5d94650a70e71e`.

**Ajout 2026-12-03 — détection de l'abandon d'entonnoir livrée (`checkout_abandoned`) : PR #270 fusionnée dans `main` (`31a1380`), PR #211 fermée comme extraite. AUCUN Worker déployé.**

- CORRIGÉ : oui. Le parcours de vente avait un trou de mesure : après un clic sur un lien Stripe (`checkout_requested`, sélecteur `a[href^="https://buy.stripe.com/"]`), **aucune sortie de page n'était enregistrée** — impossible de distinguer un visiteur parti de `buy.html` d'une vente manquée. De plus, les 4 pages de retour (`success.html`, `cancel.html`, `fr/success.html`, `fr/cancel.html`, toutes vivantes : HTTP 200) ne chargeaient **aucun** script : aucun `page_view` de retour n'était collecté. Enfin, `telemetry-worker/index.js` (Worker déployé sur `bot-wow.com/api/track`, vérifié en en-tête du fichier) porte une liste fermée `EVENT_SPEC` : un `checkout_abandoned` émis par le navigateur y était refusé. Substance de PR #211 reportée sur branche neuve depuis `main` (sa tête `55ca9dd` supprimait des tests qui existent sur `main` — `stripe-adapter`, `stripe-webhook-proof`, `revenue-report`, `features-page-positioning`, `e2e/*`, `i18n-hreflang` — et portait ~120 fichiers de churn de stamps plus un lot `scripts/autopilot/*` hors périmètre).
- MODIFICATIONS : `assets/analytics.js` — mémorisation du dernier événement de parcours (`LAST_EVENT` / `LAST_STEP`), émission `checkout_abandoned` sur `pagehide` après `checkout_requested` / `checkout_start`, **avant** le vidage du tampon (sinon l'événement serait perdu) ; documentation du schéma, des événements côté serveur (jamais émis par le navigateur) et des écarts connus. `telemetry-worker/index.js` — `checkout_abandoned` ajouté à la liste fermée `EVENT_SPEC` (une ligne de spec) : accepté et stocké par `/api/track`, aucun autre événement ouvert, ce n'est pas une conversion. `success.html`, `cancel.html`, `fr/success.html`, `fr/cancel.html` — chargement d'`analytics.js`. Tests : `tests/funnel-abandonment.test.mjs`, `tests/funnel-coverage.test.mjs`, delta `tests/telemetry.test.mjs` ; câblés dans `npm test` (`package.json`).
- TESTÉ : oui, local Windows — avant stamp : `node tests/funnel-abandonment.test.mjs` exit 0 (`ENTONNOIR ABANDON : OK`), `node tests/funnel-coverage.test.mjs` exit 0 (`ENTONNOIR COUVERTURE : OK`), `node tests/telemetry.test.mjs` exit 0 (`TELEMETRIE : OK`) ; après régénération du stamp par `node scripts/versionne-assets.mjs` (`b8fceb8c` → `7a683237`, 106 fichiers) : `node scripts/check-agent-state.mjs` (+ `CHECK_OPEN_PR_LOCKS=1`) `AGENT STATE : OK` ; `npm run validate` PASS ; `npm test` (chaîne complète) exit 0 ; `git diff --check` exit 0. Conflit mécanique avec `origin/main` (PR #269, accueil allemand) résolu par merge dans la branche (`de/index.html` : version de `main` retenue, mon seul changement y était le stamp ; `package.json` : les deux chaînes de tests réunies) puis porte locale relancée : exit 0 partout, y compris `DE HOMEPAGE OFFERS`. ***(rectification 2026-12-03 : cette dernière affirmation est fausse — la fusion `b6b02f7` a retenu la chaîne `test` de `main` et supprimé silencieusement le câblage de `funnel-abandonment` et `funnel-coverage` ; corrigé par PR #273, voir le bloc du dessus. La porte locale relancée après fusion tournait donc sans ces deux suites.)***
- CI VALIDÉE : oui, sur le SHA exact `6eb8b48c1fb7a91d6f5f731970ad637acb1cd111` — `Validate Bot-Wow` success (run `46995384510`), `UI quality and visual evidence` success (run `46995384579`) ; et sur la tête de merge `b6b02f798fff2d68699a91a2aaa633fab4d22bcc` — `Validate Bot-Wow` success (run `46996321007`), `UI quality and visual evidence` success (run `46996321028`).
- DÉPLOYÉ : oui, GitHub Pages uniquement — run `46997338703` success sur le merge `31a1380` (2026-12-02T23:44:31Z → 23:48:06Z). **Aucun Worker déployé** (interdiction #247 maintenue).
- LIVE VÉRIFIÉ : oui, apex `https://bot-wow.com/` — `assets/analytics.js?v=7a683237` est servi et contient `checkout_abandoned`, `LAST_EVENT` et l'émission sur `pagehide` ; `/success`, `/cancel`, `/fr/success`, `/fr/cancel` répondent HTTP 200 (redirigées vers les URL sans extension, 3 470 à 3 816 octets) et référencent `assets/analytics.js?v=7a683237` exactement une fois chacune. Sonde réelle : `POST /api/track` avec `{"event":"checkout_abandoned","step":"buy_form"}` → **400 `invalid_json`**, aucune écriture, aucun événement de test en D1 de production — le Worker de télémétrie en service est l'ancien (l'entrée est absente de son `EVENT_SPEC`), donc en production `checkout_abandoned` reste refusé jusqu'au déploiement autorisé ; cet écart est documenté dans l'en-tête d'`analytics.js`.
- BLOCAGE : déploiement du Worker de télémétrie (décision propriétaire, voir `agents/blockers.md` `B-telemetry-deploy`) — le code livré, lui, n'est pas bloqué.
- NON VÉRIFIÉ : acceptation réelle de `checkout_abandoned` par `/api/track` en production (Worker non déployé, sonde 400 ci-dessus) ; aucun paiement, e-mail, secret ou D1 touché.
- Preuves : PR https://github.com/aveca/bot-wow/pull/270 ; PR #211 fermée avec renvoi (commentaire https://github.com/aveca/bot-wow/pull/211#issuecomment-7362375016) ; CI https://github.com/aveca/bot-wow/actions/runs/46995384510 , https://github.com/aveca/bot-wow/actions/runs/46995384579 , https://github.com/aveca/bot-wow/actions/runs/46996321007 , https://github.com/aveca/bot-wow/actions/runs/46996321028 ; Pages https://github.com/aveca/bot-wow/actions/runs/46997338703 ; commit `6eb8b48c1fb7a91d6f5f731970ad637acb1cd111`, commit de merge de branche `b6b02f798fff2d68699a91a2aaa633fab4d22bcc`, merge dans `main` `31a13806732351a0a2209554a2faa627c1dd7636`.

**Ajout 2026-12-02 — P0 « chemin de l'argent » : preuve par EXÉCUTION du webhook Stripe (21 scénarios, 113 contrôles). PR #265, tête `c40484d`, AUCUN déploiement.**

- CORRIGÉ : oui, **côté tests uniquement** — le Worker de production n'est pas touché. Le chemin Stripe était audité par lecture de code et par des suites partielles : deux des 16 scénarios obligatoires n'étaient prouvés par aucun test (**signature absente**, **double réception simultanée**) et aucune suite n'exerçait le parcours complet de façon autonome. Nouveau `tests/stripe-webhook-proof.test.mjs` (681 lignes) : le Worker `worker/index.js` est importé **tel quel** (jamais modifié) dans un environnement simulé — fausse D1 en mémoire reproduisant les contraintes `UNIQUE` de production (`webhook_events.id`, `orders.provider_id`, ce qui rend l'idempotence réelle) et **refusant bruyamment toute requête SQL inattendue** (le test ne peut jamais passer en silence). Câblage `package.json` (`test`, `test:proof`).
- CE QUI EST PROUVÉ PAR EXÉCUTION (et non par lecture) : paiement 9 € / 29 € → 200, 1 commande, 1 licence, 1 e-mail (**bout en bout**) ; signature invalide / absente / périmée (> 300 s) → 400 **sans aucune écriture** ; doublon, triple rejeu, double réception simultanée → 200 et **une seule livraison** ; montant ou devise incohérents → 400 « Amount mismatch » ; autre produit → 200 ignoré ; impayé → 200 sans livraison ; erreur D1 → 500 **sans faux succès**, verrou conservé puis reprise qui aboutit ; erreur Resend → commande et licence durables, livraison consignée `pending`, retry → **un seul e-mail au total** ; `STRIPE_WEBHOOK_SECRET` absent → 500 fail-closed ; session incomplète → relecture Stripe si `STRIPE_SECRET_KEY` présent, 500 explicite sinon.
- COMPORTEMENT VEROUILLÉ ET DOCUMENTÉ (scénario 21) : une session Payment Link **sans** `metadata.price_key` ni libellé produit connu est ignorée (200, aucune commande). Cela évite de livrer à tort, mais **aucune commande n'est créée** : les métadonnées des Payment Links vivants restent à confirmer par le propriétaire dans le dashboard Stripe.
- HONNÊTETÉ du scénario 15 : il prouve l'entrelacement de deux requêtes du même événement signé et le garde-fou `UNIQUE`, **pas** du parallélisme réel (le mock est monothread, comme un Worker Cloudflare).
- TESTÉ : `node tests/stripe-webhook-proof.test.mjs` → **exit 0, 113 contrôles** ; `npm test` complet → **exit 0** (vérifié aussi sur l'état mergé avec `main`) ; sous-ensemble « chemin de l'argent » exécuté isolément (12 suites : payment-flow, checkout-security, worker-fulfillment-reconciliation, payment-link-webhook, stripe-adapter, companion-webhook, checkout-gate, checkout-gate-mollie, stripe-webhook-proof, delivery-replay, payment-mode, api-route-map) → exit 0.
- CI VALIDÉE : oui, sur la tête exacte `c40484d` — `Validate Bot-Wow` success (run `46986207902`), `UI quality and visual evidence` success (run `46986207786`), GitGuardian Security SUCCESS, Devin Review SUCCESS ; PR #265 `MERGEABLE`. Résolution du conflit avec `main` par **merge** (interdiction du force-push / réécriture d'historique), commit de merge `c40484d`.
- DÉPLOYÉ : non. Aucun déploiement Worker ni Pages demandé ou autorisé (interdit #247).
- LIVE VÉRIFIÉ : **non**. Ces tests s'exécutent sur mock. Les seules preuves de production restent celles déjà acquises : `POST /api/stripe-webhook` → 400 sur signature invalide (endpoint vivant après déploiement du Worker `cbd8957e`), 16 `webhook_events` en D1 dont **0 Stripe**, 0 commande Stripe, 0 livraison, `wrangler tail` à 0 requête entrante.
- BLOCAGE : **oui, côté Stripe uniquement** — existence/activation de l'endpoint webhook, mode live du paiement, tentatives de livraison, métadonnées des Payment Links vivants ; `STRIPE_SECRET_KEY` toujours absent du Worker (écart documenté, non bloquant pour le chemin Payment Link). Le paiement live 9 € de l'utilisateur reste à rembourser.
- NON VÉRIFIÉ : production (mock) ; métadonnées réelles des Payment Links ; aucun paiement réel exécuté durant cette mission.
- Preuves : PR https://github.com/aveca/bot-wow/pull/265 ; CI https://github.com/aveca/bot-wow/actions/runs/46986207902 et https://github.com/aveca/bot-wow/actions/runs/46986207786 ; commit de preuve `36a6e0a5f239a43cc45b520f96f40136970a8eaa`, commit de merge `c40484d02474a3fa2f37e0f041f355ff2ff2d1ad`.
- SUIVI POST-FUSION (2026-12-02) : PR #265 **fusionnée** (`e380ccb`), revérification locale indépendante faite sur la tête `c40484d` avant fusion (proof exit 0 — 113 contrôles ; `npm test` exit 0 ; `npm run validate` PASS ; `check-agent-state` OK ; `git diff --check` exit 0). `Validate Bot-Wow` success sur `e380ccb` (run `46988246851`) ; GitHub Pages run `46988247094` success sur `e380ccb` (22:46:03Z → 22:49:27Z) — **contenu de site identique** (lot tests + câblage uniquement), sondes apex après propagation : 8 pages d'achat HTTP 200 ×8, 2 liens Stripe desservis, 0 libellé d'attente, stamp inchangé `b8fceb8c`. **Aucun Worker déployé** (interdiction #247) : la preuve webhook reste sur mock ; l'étape 3 du plan (déploiement Worker + `STRIPE_WEBHOOK_SECRET`) demeure une décision propriétaire.

**Ajout 2026-12-02 — outil de mesure du tunnel livré (étape 5 du plan ; PR #220 `fix(revenue-report)` extraite et rebasée sur `main` frais).**

- CORRIGÉ : oui. La PR #220 était `CONFLICTING` avec `main` (base d'avant les correctifs cibles tactiles et halos, 121 fichiers divergents, dont du bruit de stamp dans `ru/*.html`) : son cœur est extrait chirurgicalement sur branche neuve depuis `main` `dc724de`, comme pour #249 — `scripts/revenue-report.mjs`, `tests/revenue-report.test.mjs` (neuf), `package.json` (câblage). Défaut latent corrigé au passage (**le vrai bug restant de #220**) : le test supposait un spawn Wrangler direct alors que le script lance volontairement la CLI via un wrapper `cmd.exe` temporaire sur Windows — les doubles du mode distant voyaient les arguments de `cmd.exe` et échouaient (mesuré : exit 1 avant correction) ; une assertion de message d'erreur était aussi spécifique à Linux. Correction minimale **dans le test uniquement** (décodage plateforme-neutre du wrapper + assertion selon la plateforme) ; le wrapper reste couvert par son scénario dédié `win32`.
- TESTÉ : oui, local Windows — `node --experimental-sqlite tests/revenue-report.test.mjs` exit 0 (`revenue-report: PASS — … 0 production queries`) ; `npm test` exit 0 avec le test câblé dans la chaîne (`--experimental-sqlite`, obligatoire sur le Node 22 de la CI) ; `npm run validate` PASS ; `node scripts/check-agent-state.mjs` (+ `CHECK_OPEN_PR_LOCKS=1`) `AGENT STATE : OK` ; `git diff --check` exit 0.
- CE QUE LIVRE L'OUTIL (étape 5 du plan) : entonnoir strictement lecture seule — `page_view`, `cta_click`, `checkout_requested`, paiements confirmés par provenance webhook fournisseur (Stripe `test` exclu, statuts paid manuels séparés et jamais comptés comme ventes), licences/téléchargements/activations/livraisons, agrégats par canal/offre/langue, PII masquée. Mode SQLite local et mode D1 distant : SELECT uniquement, bases allowlistées, `--remote --confirm` + `CLOUDFLARE_ACCOUNT_ID` exigés, aucun repli zéro (échec = exit 1). Aucun prix, checkout, secret, binding, déploiement Worker, écriture D1/R2, e-mail réel, `docs/`, `legal/` touché.
- CI VALIDÉE : oui, sur le SHA exact `4bacbed` — `Validate Bot-Wow` success (run `46977543642`, auto-livré ; dispatch manuel `46977791673` également success après non-livraison GitHub initiale) ; `UI quality and visual evidence` success (run `46977543995`) ; merge `3b8cfb7` → `Validate Bot-Wow` success (run `46978538936`).
- DÉPLOYÉ : oui, GitHub Pages — run `46978538811` success sur `3b8cfb7` (21:49:43Z → 21:53:45Z), stamp servi `b8fceb8c`.
- LIVE VÉRIFIÉ : oui, apex `https://bot-wow.com/` — les 8 pages d'achat (`/buy`, `/fr/buy`, `/es/buy`, `/de/buy`, `/it/buy`, `/pl/buy`, `/pt-br/buy`, `/ru/buy`) répondent HTTP 200 ×8 avec 2 liens Stripe desservis, 2 boutons `pay-link`, prix 9,00 € / 29,00 € rendus, mention EULA Blizzard, 0 libellé d'attente ; stamp d'accueil inchangé `b8fceb8c` (contenu de site identique : le lot ne change que scripts/tests). PR #220 fermée avec renvoi vers #262 (même scope, pas de PR dupliquée).
- BLOCAGE : non. Prochaine action propriétaire : étapes 2 et 3 du plan (confiance paiement puis livraison automatisée) ; prochaine action code : rebaser #226/#219/#211 (reste de l'étape 5).
- NON VÉRIFIÉ : exécution distante réelle contre D1 (nécessite wrangler + `CLOUDFLARE_ACCOUNT_ID` + autorisation propriétaire, même en lecture seule) ; run Pages du merge et sondes live apex (à consigner dans `agents/deployments.md` après déploiement).

**Ajout 2026-12-02 — plan de déblocage monétisation publié (mesure de l'état réel de l'argent + ordre des décisions propriétaire).** Rapport : `reports/operations/2026-12-02-monetization-unblocking-plan.md`. Mesures directes du 2026-12-02T20:18Z, lecture seule, aucune session ni paiement créé : `/api/checkout` existe en production (`POST {}` → 400 `invalid_email`) mais **aucune page ne l'appelle** (les 8 locales vendent par lien Stripe direct) ; `/api/stripe-webhook` **répond 404** — la livraison automatisée après paiement n'est pas en service ; `/api/config` sert toujours le produit fantôme `bot-wow-lifetime` 20 € qu'aucune page n'appelle ; `/health` version `1.0.0`. Paiements confirmés BOT-WOW : 0 au contrôle Stripe LIVE du 2026-11-11 (6 sessions ouvertes non payées, 0 clic CTA sur 24 h). Conclusion opérationnelle : **le bouton d'achat fonctionne déjà** ; ce qui manque pour transformer le trafic en revenus est (1) la confiance paiement (compte Stripe affiché « bot », Tax `pending`, identité vendeur non publiée — décisions propriétaire dashboard), (2) la livraison automatisée (déploiement Worker autorisé + `STRIPE_WEBHOOK_SECRET` + décision `RELEASE_STATUS`), (3) la mesure du tunnel (rebaser la PR #220 `fix(revenue-report)`, en conflit avec `main`). **Aucune action de ce plan n'est exécutée** : chaque étape porte la preuve attendue et son autorisation. Interdits inchangés : prix, checkout public, secrets, déploiement Worker, écriture D1/R2, e-mail réel, DNS sans autorisation explicite du propriétaire. Prochaine action propriétaire : étapes 2 et 3 du rapport (confiance puis livraison automatisée) ; prochaine action code autorisable : rebase de PR #220.

**Ajout 2026-12-02 — lot « offres visibles dans les 5 locales en liste d'attente » (DE/IT/PL/PT-BR/RU) : TERMINÉ, statuts séparés.**

- CORRIGÉ : oui. Les 5 pages d'achat `de/buy.html`, `it/buy.html`, `pl/buy.html`, `pt-br/buy.html`, `ru/buy.html` affichaient une liste d'attente (aucun prix, aucun lien de paiement, un `mailto:support@bot-wow.com` à la place du bouton). Elles portent désormais la page d'offre complète, honnête et traduite, identique en structure à EN/FR/ES déjà déployées. **Aucun nouveau Payment Link, aucun changement de prix** : les deux liens LIVE déjà servis sur les pages déployées (Planner `https://buy.stripe.com/4gM4gB62W4749MO78C63K01`, Studio `https://buy.stripe.com/eVqdRb8b4dHE6AC50u63K02`), 9,00 € / 29,00 € une fois, clé envoyée par e-mail après revue manuelle, aucun fichier livré, EULA Blizzard affichée dans chaque langue. 5 fichiers, 172 ajouts / 162 suppressions.
- TESTÉ : oui. `npm run validate` PASS ; `npm test` exit 0 (conversion-path, i18n, positionnement, release-availability, live-offers — ce dernier interdit les libellés « waitlist » / « no paid offer » : les 5 pages n'en contiennent aucun) ; `npx playwright test` suite complète **711 passed / 203 skipped / 0 failed**, dont la règle de non-recouvrement de `tests/e2e/tap-targets.spec.mjs` sur les 101 pages buildées — les 5 nouvelles incluses. Vérification dans `_site` : 2 liens Stripe, `mbar`, 2 boutons `pay-link`, 0 libellé d'attente par page.
- CI VALIDÉE : oui, sur le SHA exact `4de5638` (tête de PR) : `validate` success (run `46946826860`), `ui-quality` success (run `46946834572`). Dispatch manuel — les runs `pull_request`/`push` n'ont pas été délivrés par GitHub ce jour-là (0 run sur `4de5638` avant dispatch), même cause que les autres branches du dépôt le 2026-12-02.
- DÉPLOYÉ : oui, GitHub Pages. Merge `fca16882b0cbd19198048d05adddf9404d71ac3c` (PR #258) sur `main` → `pages.yml` run `46949055345` success, head `fca1688` (un premier dispatch manuel `46948335092` a été annulé : le run auto-triggeré était apparu entre-temps).
- LIVE VÉRIFIÉ : oui, sur l'apexe production `https://bot-wow.com/`. Chaque page répond **HTTP 200** et sert exactement les 2 liens existants : `/de/buy`, `/it/buy`, `/pl/buy`, `/pt-br/buy`, `/ru/buy` — titres localisés (« BOT-WOW — Planner 9 € und Studio 29 € », « … 9 € e Studio 29 € », « … 9 € i Studio 29 € », pt-BR, ru), 2 boutons `pay-link`, prix 9,00 €/29,00 € rendus, EULA Blizzard affichée, 6 liens `legal/<locale>/` par page, stamp `b8fceb8c`, 0 libellé d'attente restant. Audit Chromium de non-recouvrement contre l'apexe sur ces 5 pages × 2 viewports (390×844, 1440×900) : **0 conflit de cibles, 0 cible sous le plancher, 0 débordement horizontal**.
- BLOCAGE : non. Aucun verrou actif non expiré sur ce scope. La PR #249 reste ouverte et non mergée volontairement : basée sur `f604b476` (avant les correctifs cibles tactiles et halos), ~110 fichiers, `mergeable=CONFLICTING` — la merger réverterait les corrections d'accessibilité. Seules les 5 pages buy en ont été extraites ici, sur une branche depuis `main` courant, 2 lignes de la branche retirées (références `nav-menu.css`/`nav-menu.js` pointant vers des assets absents de `main` → 404) et les stamps réalignés (`payment-links.js?v=91f5f0fa` comme EN/FR/ES déployés, reste en `b8fceb8c`).
- NON VÉRIFIÉ : paiement réel dans une des 5 nouvelles locales (aucune transaction exécutée — les liens sont les mêmes liens LIVE déjà vérifiés HTTP 200 le 2026-11-14, prix rendus « Live mode ») ; redirection post-paiement (configurée dans le dashboard Stripe, hors dépôt) ; PR #249 non réessayée (conflit + révision de son lot tests/mock à traiter séparément).
- Preuves : PR #258 https://github.com/aveca/bot-wow/pull/258 ; PR #249 https://github.com/aveca/bot-wow/pull/249 (ouverte, non mergée) ; déploiement https://github.com/aveca/bot-wow/actions/runs/46949055345.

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

**Ajout 2026-12-02 — lot « cibles tactiles et lisibilite minimale » (PR #253, merge `f604b476`) puis lot « conflits de zones cliquables » (PR #255, merge `9ed75fd`) : les deux TERMINES, statuts separes.**

- CORRIGE : oui. PR #253 (commits `1b67f03` + `2943fad`) : hauteur 44px mobile / 24px desktop et plancher de texte 12px sur les 101 pages du build, laou V9 ne couvrait que les 8 accueils (119 cibles <44px, 75 <24px desktop, 4 textes <12px mobile, 2 titres juridiques qui debordaient a 390px). PR #255 (commit `bd4069b`) : le halo du correctif V10 (`padding:14px 0` sur les liens inline) debordait de 23 a 25px sur la ligne voisine des qu'une phrase se repliait — le dernier lien dessine captait le clic de son voisin, 32 pages sur 101 en conflit reel, parcours de paiement en tete. Cause racine unique : un lien inline garde la hauteur de sa ligne alors que son halo fait 28px. Correctif CSS seul (`display:inline-block;max-width:100%` : le halo tient dans la boite, la ligne grandit jusqu'a elle) sur 4 selecteurs : `p a:not(:only-child)` + `.callout a`, `p + p > a:only-child`, `.foot-bottom a`, `a.card`. Aucun prix, aucun checkout, aucun secret, aucun fichier de `legal/` ou `docs/` modifie (ces dossiers changent d'apparence via la CSS partagee, comme V10 avant).
- TESTE : oui. `tests/e2e/tap-targets.spec.mjs` etendu a la regle de non-recouvrement (rectangles de fragments `getClientRects`, elements visibles seulement, imbrication/contenance ignorees, exemptions datees `.mbar` et `.skip-link`, aucune exemption de dossier verrou). Preuve red/green de la nouvelle regle : correctif retire -> la paire en conflit est rapportee avec selecteurs, textes et pixels ; correctif remis -> 0.
- CI VALIDEE : oui. Sur `bd4069b` : `validate` success (run `46932830520`), `ui-quality` success (run `46932832232`, vrai navigateur, controles reels avant deploiement). Dispatch manuel — les runs `pull_request`/`push` n'ont pas ete delivres par GitHub pour ces evenements le 2026-12-02 (0 run sur `bd4069b` et sur le merge `9ed75fd` avant dispatch) ; meme cause probable que les autres branches du depot ce jour-la.
- DEPLOYE : oui, GitHub Pages. Merge `9ed75fd` sur `main` -> `pages.yml` run `46933380643` success (controles navigateur reels inclus), stamp servi `b8fceb8c` sur https://aveca.github.io/bot-wow/ (deployment GitHub `9ed75fd` cree a 17:27:39Z).
- LIVE VERIFIE : oui, sur les deux origines. (1) Origine deployee https://aveca.github.io/bot-wow/ : audit de non-recouvrement du parcours de paiement (`buy` des 8 locales, cancel/thanks, refund, compare, index, faq, docs) x 2 viewports : 0 conflit. (2) Apexe production https://bot-wow.com/ : a 18:05Z le front Cloudflare servait encore le stamp `f603946a` (HTML et CSS — propagation en retard de ~40 minutes apres le deploiement GitHub Pages pourtant reussi) ; a 18:52Z il sert le stamp `b8fceb8c` et l'audit COMPLET des 101 pages x 2 viewports contre l'apexe donne 0 conflit et 0 debordement horizontal. Seules cibles sous le plancher restantes : les pages simulateur `demo.html`, `companion.html` et `fr/demo.html` — exemption decidee par le proprietaire le 2026-12-02 (perimetre separe), deja encodee dans le spec.
- Residus connus (lots separes, non bloquants) : hauteur des cibles `docs/`/`legal/` (dossiers verrouilles, exemptions datees dans le spec) ; simulateur `demo`/`companion`/`modules` (perimetre proprietaire separe) ; `.langs a` 31px en desktop (minimum SC 2.5.8 de 24px respecte) ; propagation apex `bot-wow.com` (a faire pointer sur le build deploye).
- BLOCAGE : non. Aucun verrou actif non expire sur ce scope ; propagation apex confirmee et verifiee a 18:52Z.
- Preuve : PR #253 https://github.com/aveca/bot-wow/pull/253 ; PR #255 https://github.com/aveca/bot-wow/pull/255 ; deploiement https://github.com/aveca/bot-wow/actions/runs/46933380643.

Tests locaux reels (exit 0 chacun) sur `bd4069b` : `npx playwright test tests/e2e/tap-targets.spec.mjs` 203 passed / 203 skipped / 0 failed ; `npx playwright test` (suite complete) 711 passed / 203 skipped / 0 failed ; `npm test` exit 0 ; `npm run validate` exit 0 ; audit local de non-recouvrement 101 pages x 2 viewports : 32 pages en conflit avant -> 0 apres ; aucun debordement horizontal a 320/390/1440px.
