# BOTWOW-STRIPE-PRODUCTION-READINESS-20261204 — Pourquoi BOT-WOW ne convertit pas un visiteur en client livré

**Date du rapport :** 2026-12-04T08:30Z
**Mission :** `BOTWOW-STRIPE-READINESS-20261204` (P0)
**Issue :** https://github.com/aveca/bot-wow/issues/247 (réutilisée ; aucune nouvelle issue créée)
**ACK :** publié à l'ouverture sur #247 (`issuecomment-7404836305`)
**Branche :** `docs/stripe-drift-20261204`, commit de départ reparti de `e0f710c` → HEAD de mission `2de9a1e` + ce rapport ; base `origin/main` `22d02fc88de4bb1b8d9669c0bd6fadfbb2949379`
**PR documentaire :** https://github.com/aveca/bot-wow/pull/290 (**non fusionnée** — aucune fusion automatique, aucune fusion de PR financièrement sensible)
**Verrou :** `20261204-stripe-readiness` dans `agents/locks.md` (périmètre lecture seule, clôturé par ce rapport)
**Rapport prédécesseur :** `reports/operations/BOTWOW-STRIPE-DRIFT-20261204.md` (dérive `main`/LIVE ; conclusions toujours valides et réutilisées ici)
**Nature :** diagnostic **LECTURE SEULE**. Aucun déploiement, aucun merge, aucune écriture D1/R2, aucun secret/binding modifié, aucun POST de test en production, aucun paiement, aucun e-mail. Aucune action du périmètre CATÉGORIE B.

## Statuts séparés (jamais fusionnés)

| Statut | Valeur |
|---|---|
| CODE applicatif modifié | **NON** — seuls des documents (`reports/`, `agents/`) |
| TESTÉ (local) | **OUI** — 12/12 suites ciblées vertes le 2026-12-04T07:55Z, dont `tests/stripe-webhook-proof.test.mjs` (21 scénarios / 113 contrôles) |
| CI | PR #290 déjà verte sur `e0f710c` ; nouveau run à déclencher sur le commit final |
| DÉPLOYÉ | **NON** — `wrangler deploy --dry-run` uniquement (exit 0, 2026-12-04T08:0xZ, build seulement) |
| LIVE VÉRIFIÉ | **PARTIEL** — sondes GET horodatées + métadonnées Cloudflare lues en direct ; API Stripe inaccessible (aucune clé locale), bundle déployé non extractible (405), POST de test interdits |
| REVENU | **AUCUN** — 0 paiement Stripe confirmé en base ; rien présenté comme un revenu |

## 1. Méthode et standard de preuve

Chaque fait est l'un de : **directement vérifié** (commande + sortie horodatée), **rapporté** (métadonnée propriétaire ou artefact d'une mission antérieure cité), **non vérifié**.

Outils, tous en lecture seule : `git` (blobs, diffs, ancestralité) ; `wrangler deployments list` / `versions view` (métadonnées + **bindings par nom/type** — aucune valeur de secret lue) ; sondes HTTP **GET/HEAD** horodatées sur `api.bot-wow.com` (script Node UTF-8, jamais de POST) ; `wrangler d1 execute --remote --json` en `SELECT`/`COUNT`/`GROUP BY` uniquement (agrégats anonymisés, aucune PII) ; `wrangler deploy --dry-run` ; suites de tests locales.

## 2. Cartographie de la chaîne complète : clic → licence → livraison (12 étapes)

| # | Étape | État prouvé | Preuve |
|---|---|---|---|
| 1 | Visiteur charge la page | **ACTIF** | 4 551 `page_view` (analytics, 2026-10-25→12-03) — direct |
| 2 | Clic CTA « acheter » | **ACTIF** | 115 `cta_click` — direct |
| 3 | Résolution du lien de paiement | **ACTIF** | `assets/payment-links.js` code en dur planner `4gM4gB62W4749MO78C63K01` (9 €) / studio `eVqdRb8b4dHE6AC50u63K02` (29 €) ; `loadRemote()` sur `/api/config` sert `offers[].url = null` en LIVE (sonde 2026-12-04T07:38:33Z) → **pas d'override, les CTA pointent les liens codés en dur** — direct |
| 4 | Page Stripe Payment Link | **VIVANTE ET ENCAISSABLE** | artefact lecture seule 2026-11-14 `artifacts/ui/purchase-path-stripe-price-2026-11-14.json` : `keyMode=live`, « Payment mode: Live mode », compte `acct_1UZwjERnrMmUAHDt`, `plink_1UbIoJRnrMmUAHDtGYXfbz3m` 9,00 € / `plink_1UbIoKRnrMmUAHDtQnO7HFRk` 29,00 € — rapporté (mission antérieure), convergent avec le code |
| 5 | Ouverture de session Checkout Stripe | **ACTIF MAIS ABANDONNÉE** | 10 `checkout_expired` (2026-11-20→**2026-12-03T16:16Z**) + 15 `payment_failed` — direct |
| 6 | **Paiement abouti** (`checkout.session.completed`) | **JAMAIS** | 0 `payment_confirmed` / 0 `payment_success` / 0 `license_created` en analytics ; 0 ligne `webhook_events` provider `stripe` en `botwow-production` (16 lignes, **toutes Mollie**, 2026-10-22→10-27) — direct |
| 7 | Réception du webhook par le Worker | **ACTIF** | `checkout_expired`/`payment_failed` ne sont émis **que** depuis `handleStripeWebhook` (`worker/index.js` L529-536) : leur présence en base PROUVE que le Worker LIVE reçoit des événements Stripe signés (le 404 GET est un catch-all, voir §4) — direct |
| 8 | Vérification de signature | **CONFIGURÉ** | `STRIPE_WEBHOOK_SECRET` présent dans les bindings de la version #60 LIVE (`verifyStripeSignature`, HMAC + tolérance 300 s, L991-1009) — direct (nom/type) |
| 9 | Reconnaissance de la session BOT-WOW | **OPÉRATIONNELLE SANS MÉTADONNÉE** | `resolvePriceKey` (L937-947) : `metadata.price_key` → métadonnée du PaymentIntent → **mapping des `paymentLinkId`** : `STRIPE_PLANNER_LINK_ID = plink_1UbIoJRnrMmUAHDtGYXfbz3m` / `STRIPE_STUDIO_LINK_ID = plink_1UbIoKRnrMmUAHDtQnO7HFRk` (L417-418) — **identiques aux liens vivants du 2026-11-14** ; `pricedOffer` rend alors 900/2900 centimes — direct |
| 10 | Contrôle montant/devise | **OPÉRATIONNEL** | L567-570 : mismatch → 400 ; `PRICE_TABLE` = `bot-wow-lifetime` 2000 / planner 900 / studio 2900 EUR — direct |
| 11 | Création commande + licence | **CODE PRÊT, JAMAIS EXERCÉ** | `fulfillOrder` L705-759 : `orders` (provider `stripe`) puis `licenses` ; `licenseStatus = tier \|\| (legacyZip ? "active" : "withheld")` — les tiers planner/studio sont **actifs quel que soit `RELEASE_STATUS`** ; `webhook_events` en `INSERT` d'`eventId = payment:${sessionId}` (L580-585) = déduplication par session ; rejeu prouvé par `tests/payment-link-webhook.test.mjs` (2×200, 1 licence) — direct |
| 12 | Livraison (e-mail / jeton de téléchargement) | **CODE PRÊT, JAMAIS EXERCÉ** | tiers → `sendCompanionEmail2` (L756), `RESEND_API_KEY` **présent** en binding #60 ; zip legacy → `downloads` (30 j, 10 max) ; D1 : **0 livraison** tous fournisseurs — direct |

**Conclusion de la cartographie** : la chaîne logicielle est complète de l'étape 3 à 12 et le webhook LIVE est vivant. La chaîne casse à l'étape 6 : **aucun paiement Stripe abouti n'existe en production**.

## 3. Cloudflare LIVE — revalidation du 2026-12-04

- Worker `botwow-api`, déploiement courant `4c44ebd9-151c-4963-8ca5-dc86db05f4d6` (2026-12-02T21:24:42Z) → version **#60** `cbd8957e-8147-449c-86ff-392643d72332`, 100 % du trafic, **aucun déploiement postérieur** — direct.
- Provenance #60 : annotation propriétaire « code identique a origin/main f604b47, deploiement autorise par le proprietaire » — rapporté, convergent avec le comportement LIVE (`GET /api/config` 2026-12-04T07:38:33Z sert `product: bot-wow-lifetime`, `priceEur: 20`, `offers[].url = null`, signature exacte de `f604b47`, ≠ `main`).
- Bindings #60 (par nom/type) : `STRIPE_WEBHOOK_SECRET` ✅, `RESEND_API_KEY` ✅, **`STRIPE_SECRET_KEY` ❌ ABSENT** (idem version #59), `STRIPE_LINK_*` ❌ absents — direct.
- Un seul commit touche `worker/index.js` depuis `f604b47` : `41374071` (PR #285, `/api/config` annonce l'offre réelle, +16/−2) → **chaîne Stripe byte-identique, la dérive de code n'est pas la cause**.

## 4. Le 404 de `/api/stripe-webhook` est un catch-all — pas une route absente

Sondes GET horodatées **2026-12-04T07:53:28Z** (corps lus, jamais de POST) :

| Requête | Réponse |
|---|---|
| `GET /api/stripe-webhook` | 404 `{"ok":false,"error":"not_found","message":"Endpoint not found"}` |
| `GET /api/checkout` (route POST-only **existante**) | 404, **corps identique** |
| `GET /api/zzz-inconnu-controle-xyz` (témoin) | 404, **corps identique** |
| `GET /` | 200 HTML (hors `/api/`) |

Le 404 est la réponse générique du routeur pour tout chemin `/api/` non apparié en GET. **Trancher le débat** : `git show f604b47:worker/index.js` contient `handleStripeWebhook` (L502), `CANONICAL_WEBHOOK_URL` (L444), la route `path === "/api/stripe-webhook" && method === "POST"` (L3946) et `env.STRIPE_SECRET_KEY` (L547/872/891/907). Le sondage 404 du 2026-12-02T20:18Z était donc **non concluant** (GET sur route POST-only) et **antérieur** au déploiement #60.

→ **`agents/blockers.md` B-fulfillment-live était factuellement faux** (« le Worker en service ne porte aucune route Stripe »). Corrigé par ce rapport : la route et le secret de signature existent en LIVE ; le webhook reçoit des événements (preuve §2 étape 7).

## 5. Télémétrie analytics `botwow-analytics.events` (agrégats anonymisés, direct)

| Événement | Nombre | Fenêtre | Émis par |
|---|---|---|---|
| `page_view` | 4 551 | →2026-12-03 | pages |
| `cta_click` | 115 | →2026-12-03 | `payment-links.js` |
| `checkout_requested` | 37 | 2026-10-25→12-03 | `/api/checkout` |
| `checkout_created` | 6 | **2026-10-27 07:46→23:07Z uniquement** | `/api/checkout` + `STRIPE_SECRET_KEY` |
| `checkout_failed` | 8 | 2026-10-27→11-12 | `/api/checkout` (secret retiré) |
| `checkout_expired` | 10 | 2026-11-20→**2026-12-03T16:16Z** | **webhook** |
| `payment_failed` | 15 | →2026-12-03 | **webhook** |
| `payment_confirmed` / `payment_success` / `license_created` | **0** | — | — |

Les 6 `checkout_created` s'arrêtent le 2026-10-27 (veille du retrait du secret) ; les 8 `checkout_failed` ultérieurs sont cohérents avec `STRIPE_SECRET_KEY` absent. **Le dernier événement Stripe reçu par le webhook LIVE date du 2026-12-03** — le webhook n'est pas mort, c'est le paiement qui n'aboutit jamais.

## 6. D1 `botwow-production` (agrégats anonymisés, direct)

- `orders` : 25 au total — `bitcoin_manual` 14 (5 paid / 8 pending / 1 rejected), `mollie` 11 failed, **`stripe` 0 tout statut confondu**.
- `webhook_events` : 16 lignes, **toutes `mollie`** (2026-10-22→10-27), **0 `stripe`**.
- `licenses` : 5 actives, toutes dans la fenêtre bitcoin du 2026-10-04, 0 orpheline.
- Livraisons : **0** (aucun fournisseur).

→ Aucune trace de revenu Stripe ni de livraison automatisée. La télémétrie (ciel d'échecs) et le revenu (zéro) doivent rester distingués : 25 tentatives de paiement échouées ≠ 0 vente fortuite.

## 7. Réponses aux 8 questions de la mission

| # | Question | Réponse prouvée |
|---|---|---|
| 1 | Les Payment Links sont-ils configurés ? | **Oui, vivants et encaissables** (preuve indirecte du 2026-11-14 replayée en lecture seule : 2 liens Live mode, 9 € / 29 €, prix rendus). **Non re-vérifiable cette session** : aucune clé Stripe locale (`.dev.vars` absent dans tous les worktrees scannés) → métadonnées, état exact et mode des objets = NON VÉRIFIABLES aujourd'hui. |
| 2 | Les métadonnées sont-elles compatibles avec le webhook ? | **Oui, et elles ne sont même pas nécessaires** : `resolvePriceKey` retombe sur le mapping des `paymentLinkId`, dont les deux IDs constants égalent exactement les liens vivants. `price_key` métadonnée reste un chemin préféré (metadata session → metadata PaymentIntent → lien) ; une session sans métadonnée **et** à lien inconnu serait ignorée (scénario 21 de `tests/stripe-webhook-proof.test.mjs`, 113 contrôles). |
| 3 | Le Worker peut-il créer une session Checkout ? | **NON en production** : `STRIPE_SECRET_KEY` absent des bindings #59/#60 → `createStripeCheckoutSession` lève `stripe_not_configured` (L872) → 500 `checkout_failed`. Chemin secondaire : les CTA passent par les Payment Links, pas par `/api/checkout`. |
| 4 | Le webhook reconnaît-il une session payée ? | **Oui** : route POST présente dans le bundle LIVE (`f604b47`, ancêtre du déploiement #60), `STRIPE_WEBHOOK_SECRET` lié, `checkout.session.completed` traité (L537+), reconnaissance par `resolvePriceKey`/`isBotWowCheckoutSession` (L959-965) opérationnelle pour les deux liens vivants. |
| 5 | La déduplication est-elle en place ? | **Oui** : `webhook_events` `INSERT` d'`eventId = payment:${sessionId}` + clé unique (L580-590), rejeu = 200 sans double licence (`tests/payment-link-webhook.test.mjs`, `tests/funnel-dedup.test.mjs` verts). En base : 0 ligne stripe, donc jamais exercé en réel. |
| 6 | Le fulfillment est-il relié à la commande ? | **Oui côté code** : `fulfillOrder` écrit `orders` (provider `stripe`, `provider_id` = session) puis `licenses` jointes sur `order_id` — le correctif du 2026-10-21 (ID TEXT explicite) est en place. **Jamais exercé en réel** : 0 commande stripe. |
| 7 | La licence est-elle créée sans doublon ? | **Oui côté code** : garde `SELECT licenses JOIN orders` avant insertion (L737-739) + dédup webhook ; rejeu prouvé par test. **Jamais exercé en réel.** |
| 8 | La livraison est-elle confirmée ? | **Jamais en réel** (0 livraison, 0 e-mail de licence, 0 `license_created`). Côté code : tiers → e-mail compagnon via Resend (`RESEND_API_KEY` lié) ; zip legacy → jeton `downloads` (30 j / 10). |

## 8. Premier blocage réel en production

**Ce n'est ni le code, ni la route webhook, ni la dérive `main`/LIVE.** La chaîne logicielle est complète et le Worker LIVE reçoit des événements Stripe signés (dernier le 2026-12-03T16:16Z). Le premier blocage réel est **à l'étape Stripe : le paiement ne s'achève jamais** — 25 signaux d'échec (`checkout_expired` ×10, `payment_failed` ×15) contre 0 `checkout.session.completed` reconnu, 0 commande stripe, 0 licence, 0 livraison. Les causes candidates, par ordre de vraisemblance et toutes à vérifier dans Stripe (inaccessible aujourd'hui) :

1. **Le paiement lui-même échoue ou est abandonné côté Stripe** (seule hypothèse compatible avec 25 échecs et 0 succès : le webhook, lui, fonctionne).
2. Configuration du compte Stripe « bot » / Tax `pending` (B-legal) ou tout refus de paiement en amont (3DS, méthode, pays).
3. Défaut résiduel des métadonnées du Payment Link — **invalidé comme cause principale** : la reconnaissance par lien suffit (question 2).

Défauts seconds constatés, à ne pas confondre avec le blocage principal : `/api/checkout` inopérant (`STRIPE_SECRET_KEY` absent, tue le chemin de secours et le segle `checkout_created`), et le webhook a besoin de `STRIPE_SECRET_KEY` **si** la charge utile `checkout.session.completed` est incomplète (L545-556) — dépendance cachée à documenter.

## 9. Tableau Défaut / Preuve / Cause / Correction minimale / Risque

| Défaut | Preuve | Cause prouvée | Correction minimale (jamais appliquée) | Risque |
|---|---|---|---|---|
| 0 paiement abouti malgré liens vivants | §2 étapes 4-6, §5, §6 | Inconnue côté code = blocage au paiement Stripe ; informations Stripe inaccessibles localement | Lire Stripe (dashboard ou clé API fournie par le propriétaire) : événements du endpoint `https://api.bot-wow.com/api/stripe-webhook`, tentatives, erreurs, mode des objets | Aucun (lecture) |
| `agents/blockers.md` B-fulfillment-live faux | §4 : catch-all prouvé + route dans `f604b47` | Sonde GET 404 du 2026-12-02T20:18Z mal interprétée ; antérieure à #60 | Rectifier le bloqueur (fait dans ce commit) | Aucun (document) |
| `/api/checkout` inopérant | Bindings #60 sans `STRIPE_SECRET_KEY` ; 8 `checkout_failed` après 2026-10-27 | Secret non (re)lié au Worker | Propriétaire : lier `STRIPE_SECRET_KEY` — **CATÉGORIE B** | Élevé (surface financière) |
| Dépendance cachée du webhook à `STRIPE_SECRET_KEY` | L545-556 | Re-fetch de session si charge utile incomplète | Documenter ; éventuellement exiger une charge utile complète — à décider | Moyen |
| `B-release-status` inexact | `RELEASE_STATUS = "pending"` est une **constante codée en dur** (L432), utilisée une seule fois (L741) ; **aucun 404/409 de checkout dans le code** (grep) | Bloqueur rédigé sur une version antérieure | Rectifier le bloqueur (fait dans ce commit) | Aucun (document) |
| `/api/config` sert un produit fantôme `bot-wow-lifetime` 20 € | Sonde 2026-12-04T07:38:33Z ; `offers[].url = null` | Vintage LIVE `f604b47` ≠ `main` (PR #285 corrige côté code, non déployée) | Fusion/déploiement = **CATÉGORIE B** (déjà documenté dans le rapport précédent) | Élevé |

## 10. Classement des actions

**CATÉGORIE A — autorisées sans human gate (documentation, lecture, tests locaux) :** les rectifications de `agents/blockers.md`, ce rapport, la clôture du verrou, les tests locaux, le dry-run, les lectures Cloudflare/D1/Stripe.

**CATÉGORIE B — human gate explicite obligatoire (JAMAIS appliquée ici) :** lier `STRIPE_SECRET_KEY` / tout secret/binding ; déployer le Worker ; configurer Stripe (endpoint webhook, métadonnées des Payment Links, Tax) ; fusionner la PR financièrement sensible #285 ; tout paiement/email de test en production ; toute écriture D1/R2.

## 11. Non vérifié (limites)

- **API Stripe** : aucune clé disponible localement (`.dev.vars` absent ; préfixes seuls scannés, jamais de valeurs). État/mode/métadonnées des Payment Links, URL et santé de l'endpoint webhook, tentatives et erreurs de paiement : **NON VÉRIFIABLES cette session** — la preuve Stripe du 2026-11-14 est un artefact de mission antérieure (rapporté).
- **Bundle déployé** : non extractible (405 sur `versions view` en mode brut) ; provenance prouvée par annotation + comportement.
- **POST en production** : interdit par la mission ; le 404 GET est non concluant sur POST (route POST-only) — la preuve de la route vient du code source du bundle.
- **Revenu réel** : aucun ; aucune métrique présentée comme un succès.

## 12. Prochaine action unique

Propriétaire : **ouvrir Stripe (ou fournir un accès lecture seule) et lire les événements de l'endpoint `https://api.bot-wow.com/api/stripe-webhook`** — 25 échecs (`session.expired`, `payment_intent.payment_failed`) et 0 `checkout.session.completed` doivent s'expliquer côté Stripe (refus de paiement, Tax `pending`, configuration du compte « bot », ou méthode non prise en charge). Tant que cette lecture n'est pas faite, la cause du 0 % de conversion reste NON VÉRIFIÉE — et aucune correction financière ne doit être déployée à l'aveugle.