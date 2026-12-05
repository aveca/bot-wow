# BOTWOW-STRIPE-DRIFT-20261204 — Dérive Worker LIVE vs `main` sur le chemin Stripe → commande → licence → livraison

**Date du rapport :** 2026-12-04T05:15Z
**Issue :** https://github.com/aveca/bot-wow/issues/247 (réutilisée, périmètre identique — `BOTWOW-STRIPE-FULFILLMENT-AUDIT-20261201-P0` ; aucune nouvelle issue créée)
**ACK :** publié à l'ouverture sur #247 (`issuecomment-7401454558`)
**Branche :** `docs/stripe-drift-20261204` (base `origin/main` `22d02fc88de4bb1b8d9669c0bd6fadfbb2949379`), commit de clôture `a0882f1bf92a551e5f65b1603f7479b1447f5018`
**PR documentaire :** https://github.com/aveca/bot-wow/pull/290 (ouverte, **non fusionnée** — aucune fusion automatique)
**Verrou :** `20261204-stripe-drift` dans `agents/locks.md` (commit `fb6a64e`)
**Nature :** diagnostic **LECTURE SEULE**. Aucun déploiement, aucun merge, aucune écriture D1/R2, aucun secret/binding modifié, aucun POST en production, aucun paiement, aucun e-mail.

## Statuts séparés (jamais fusionnés)

| Statut | Valeur |
|---|---|
| CODE applicatif modifié | **NON** (aucun fichier de code touché ; seuls documents créés) |
| TESTÉ (local) | **OUI** — 6 suites vertes, `wrangler deploy --dry-run` exit 0 (build seulement) |
| CI | **OUI — 4/4 SUCCESS sur `a0882f1bf92a551e5f65b1603f7479b1447f5018`** (`validate` [run 47274507633](https://github.com/aveca/bot-wow/actions/runs/47274507633), `ui-quality` [run 47274507575](https://github.com/aveca/bot-wow/actions/runs/47274507575), `package-candidate`, `GitGuardian Security Checks`) ; PR **#290** ouverte, `mergeable=MERGEABLE`, `mergeState=CLEAN`, **non fusionnée** (décision propriétaire) |
| DÉPLOYÉ | **NON** — aucune commande `wrangler deploy` (dry-run uniquement) |
| LIVE VÉRIFIÉ | **PARTIEL** — sondes GET + métadonnées Cloudflare lues en direct ; bundle déployé non extractible (405), POST de test interdits |
| REVENU | **AUCUN** — 0 paiement Stripe confirmé en base ; rien présenté comme un revenu |

## 1. Méthode et standard de preuve

Chaque fait est l'un de : **directement vérifié** (commande + sortie), **rapporté** (métadonnée propriétaire citée), **non vérifié**.

Outils, tous en lecture seule :
- `git` (blobs, diffs, ancestralité) sur le dépôt ;
- `wrangler whoami` (identité seule), `wrangler deployments list/status`, `wrangler versions list/view` (métadonnées + **bindings par nom/type** — aucune valeur de secret lue ni affichée) ;
- sondes HTTP **GET** horodatées sur `api.bot-wow.com` (script node, UTF-8) ;
- `wrangler d1 execute --remote --json` **uniquement** en `SELECT`/`COUNT`/`GROUP BY` (agrégats anonymisés ; aucune PII, aucune licence, aucun e-mail) ;
- `wrangler deploy --dry-run --outdir` (construction du bundle, **aucun déploiement**) ;
- tests unitaires locaux sur l'arbre de la branche.

### Périmètre exact du commit `41374071a5de34fcd7d1ecbefeb10a6c75951587` (PR #285, 2026-12-03T16:06:46-0400)

```
 package.json                          |   2 +-
 tests/api-config-live-offers.test.mjs | 129 +++++++++
 tests/api-route-map.test.mjs          |  13 +++-
 tests/legacy-landing.test.mjs         |  13 ++-
 worker/index.js                       |  18 ++++-
```

## 2. Tableau comparatif des empreintes

| Élément | `main` (`22d02fc8`) | Vintage LIVE (`f604b47`) | Statut |
|---|---|---|---|
| `worker/index.js` blob | `339af7ca42c61241b0bb724c7767fe75f02e33c2` | `4f8f3d67…` | diff = **+16 / −2, 2 hunks** (`handleConfigWithBitcoin` + constante `LIVE_PRODUCT_KEY = "bot-wow-planner-studio"`) — **directement vérifié** |
| Chaîne Stripe (webhook, signature, dédup, commande, licence, e-mail) | présente | **byte-identique** (hors `/api/config`) | direct |
| `assets/payment-links.js` blob | `d11d49961d812e33320239b608796ad3f4f108d8` | idem | direct |
| `wrangler.toml` | `1278fa7d` (`[vars]` = `R2_OBJECT_KEY`, `MAIL_FROM` seuls) | idem | direct |
| Worker déployé | — | déploiement `4c44ebd9-151c-4963-8ca5-dc86db05f4d6`, **version #60** `cbd8957e-8147-449c-86ff-392643d72332`, 100 %, créé 2026-12-02T21:24:41.889Z, auteur `yacovassaraf@gmail.com` | **directement vérifié** (métadonnées Cloudflare) |
| Provenance de la version #60 | — | annotation `workers/message` : « code identique a origin/main f604b47, deploiement autorise par le proprietaire » | **rapporté** (métadonnée propriétaire) + convergent avec comportement LIVE |
| `f604b47` (2026-12-02T01:08:16-0400, merge PR #253) | | ancêtre de `main` (`merge-base --is-ancestor` exit 0) | direct |

## 3. Le Worker LIVE — directement vérifié (lecture seule)

- **Script en service** : `botwow-api`, `modified_on` 2026-12-02T21:24:43.602944Z, `etag` `5f4a758e…`, `has_assets=true`, `has_modules=true`, handlers `fetch` + `scheduled`. Aucun déploiement postérieur (liste des 10 déploiements : le plus récent est `4c44ebd9` du 2026-12-02).
- **Bindings de la version #60 — par nom/type uniquement** (20 bindings ; aucune valeur lue) :

  Présents : `ADMIN_EMAIL`, `ADMIN_JWT_SECRET`, `ADMIN_PASSWORD_HASH`, `ASSETS`, `CONTACT_EMAIL`, `DB` (d1), `ENVIRONMENT` (plain_text), `EXPORT_TOKEN`, `LICENSE_SECRET`, `MAIL_FROM` (plain_text), `MOLLIE_API_KEY`, `MOLLIE_PROFILE_ID`, `MOLLIE_WEBHOOK_SECRET`, `R2_BINARIES`, `R2_OBJECT_KEY` (plain_text), `RATE_LIMIT` (kv), `RELEASE_STATUS` (secret_text), `RESEND_API_KEY`, `STRIPE_WEBHOOK_SECRET` (secret_text), `TELEMETRY_DB` (d1).

  **Absents : `STRIPE_SECRET_KEY`, `STRIPE_LINK_PLANNER`, `STRIPE_LINK_STUDIO`.**
- **Version #59** (déploiement `53a1d786` du 2026-11-28T22:52:31Z, version `b98cbd79-3cb9-4224-9462-38a5daf3e3b6`) : **mêmes 20 bindings** → `STRIPE_SECRET_KEY` déjà absent le 2026-11-28 (directement vérifié). Les versions antérieures à #51 (06/11) ne sont plus listées → date exacte de retrait de la clé **non vérifiée**.
- **Bundle déployé non extractible** : `GET /workers/scripts/botwow-api/content` → 405 `method_not_allowed` (jeton OAuth de session). L'identification de la vintage repose donc sur : annotation propriétaire + horodatage + **preuve comportementale** ci-dessous (et non sur une comparaison d'octets du bundle).
- **`RELEASE_STATUS`** : constante codée en dur `var RELEASE_STATUS = "pending"` (L432) ; `env.RELEASE_STATUS` n'est lu nulle part dans `worker/index.js` → le secret lié est inopérant par le code actuel (gate `legacyZip`, L741).

## 4. Preuve comportementale LIVE (sondes GET, 2026-12-04T04:48:48Z)

| Sonde | Résultat |
|---|---|
| `GET https://api.bot-wow.com/api/config` | **200**, corps : `{"contactEmail":"support@bot-wow.com","product":"bot-wow-lifetime","priceEur":20,"currency":"eur","automationForSale":false,"offers":[{"priceKey":"planner","name":"BOT-WOW Planner","amount":900,"currency":"eur","interval":null,"url":null},{"priceKey":"studio","name":"BOT-WOW Studio","amount":2900,…,"url":null}]…}` |
| `GET /health` | 200 `{"status":"ok","timestamp":"2026-12-04T04:48:48.097Z","version":"1.0.0"}` |
| `GET /api/stripe-webhook` | 404 `not_found` (**POST-only** : non concluant, ne prouve rien de négatif) |
| `GET /api/mollie-webhook` | 404 (POST-only) |
| `GET /` | 200 (Workers Assets) ; `/buy.html` 307 (`_redirects`) |

Interprétation : ce corps est la **sortie exacte de `handleConfigWithBitcoin` de `f604b47`** (`product = PRODUCT_METADATA_KEY2 = bot-wow-lifetime`, `priceEur = 2000/100 = 20`) et diffère de `main` (`bot-wow-planner-studio`, 9 €). `offers[].url = null` : les URLs viennent de `env.STRIPE_LINK_PLANNER/STUDIO` (`safePaymentLink`), **absentes des bindings LIVE** — y compris après un hypothétique redéploiement de `main`.

Aucun POST de test en production (`/api/checkout` créerait une session Stripe et écrirait de la télémétrie en D1 : interdit lecture seule).

## 5. La chaîne Stripe, étape par étape (code `main` ≡ `f604b47`)

| Étape | Code (réf.) | Preuve d'exécution locale | État LIVE |
|---|---|---|---|
| Réception `POST /api/stripe-webhook` | L3960 | ✔ tests | **Endpoint vivant** : `STRIPE_WEBHOOK_SECRET` lié (v59/v60) ; événements reçus jusqu'au 2026-12-02T18:16Z (télémétrie `checkout_expired`, L530) |
| Signature HMAC-SHA256, tolérance 300 s, fail-closed 500 si secret absent | `verifyStripeSignature` L991-1013 ; L503-506 | ✔ 113 contrôles | secret **présent** → 400 attendu si signature invalide |
| `checkout.session.expired` / `async_payment_failed` | L529-536 | ✔ | **Reçus et traités** : 10 expirations (2026-11-20T17:04→2026-12-02T18:16), 15 échecs async (2026-11-14→11-15) — télémétrie D1 |
| Dédup idempotente `webhook_events` AVANT livraison | L580-594 (L865 rejeu) | ✔ double réception simultanée = 200/200, 1 commande | 0 ligne `stripe` → **aucun `checkout.session.completed` traité** (le verrou précède la livraison : un completed reçu laisserait une ligne même en cas d'échec aval) |
| Contrôles produit/montant (`isBotWowCheckoutSession`, `pricedOffer`) | L560-570 | ✔ montant ou devise incohérent → 400 | non exercé en production |
| Session incomplète → relecture Stripe **si `STRIPE_SECRET_KEY`** | L545-557 | ✔ 500 explicite sinon | **Inopérant** : clé absente (v59/v60) → 500 si Stripe envoie un objet session léger |
| Commande D1 → licence → e-mail (`fulfillOrder`, `resumeFulfillment`) | L705-824 | ✔ 71 contrôles (réconciliation) | **Jamais exercé** : 0 commande Stripe, 0 licence Stripe |
| `sendCompanionEmail2` (dedup `deliveries`, fail-closed Resend) | L1475-1504 | ✔ 19 contrôles | `RESEND_API_KEY` **lié** ; 0 ligne `deliveries` → jamais utilisé |
| Révocation (refund/dispute) | L1506-1530 + `revokeLicense` L846 | ✔ 23 contrôles | jamais exercé |
| Conversion (`recordConversion`) | L642-656 | ✔ | 0 conversion en base (cf. §6) |
| `POST /api/checkout` (création de session par le Worker) | L871+, `createStripeCheckoutSession` | ✔ | **Inopérant** : exige `STRIPE_SECRET_KEY` (absent). Dernière création réussie : 2026-10-27 (6 `checkout_created`). Aucune page de `main` ne l'utilise : `buyForm` n'existe dans aucun HTML (`app.js` `wireBuyForm` est code mort gardé par `if (!form) return`) |

## 6. Données D1 — agrégats anonymisés (SELECT/COUNT/GROUP BY uniquement)

**`botwow-production`**

| Table | Agrégat | Fenêtre |
|---|---|---|
| `orders` | `bitcoin_manual` paid **5**, rejected 1, pending_payment 8 | 2026-10-04T01:01→02:30Z (pending jusqu'au 2026-10-19) |
| `orders` | `mollie` failed **11** | 2026-10-27T06:58→23:23Z |
| `orders` | **`stripe` : 0 ligne** | — |
| `licenses` | active **5**, toutes créées le 2026-10-04T01:17→02:31Z (ère bitcoin) | — |
| `deliveries` | **0 ligne** | — |
| `webhook_events` | `mollie` 16 · **`stripe` 0** | — |

**`botwow-analytics` (événements datés — ce ne sont PAS des revenus)**

| Événement | n | Fenêtre | Émetteur |
|---|---|---|---|
| `page_view` | 4538 | — | Worker télémétrie |
| `journey_view` | 805 | — | idem |
| `cta_click` | 115 | jusqu'au 2026-12-03T19:02:50Z | client (`analytics.js`) |
| `checkout_requested` | 37 | jusqu'au 2026-12-03T13:29:16Z | client, clic CTA d'achat (`analytics.js` L304) |
| `checkout_start` | 4 | 2026-10-23→10-27 | idem |
| `checkout_created` | 6 | 2026-10-27T07:46→23:07 | **Worker `/api/checkout`** (L488) |
| `checkout_failed` | 8 | jusqu'au 2026-11-12 | Worker (L497) |
| `payment_failed` | 15 | 2026-11-14T05:09→2026-11-15T17:17 | **Worker `/api/stripe-webhook`** (L534) |
| `checkout_expired` | 10 | 2026-11-20T17:04→2026-12-02T18:16 | **Worker `/api/stripe-webhook`** (L530) |
| `planner_mode` | 1 | — | client |
| `conversion` / `payment_confirmed` / `payment_success` / `license_created` / `delivery_sent` | **0** | — | — |
| `checkout_error` | 0 | — | client (spécifié dans `EVENT_SPEC`) : jamais émis car aucun `buyForm` vivant |

Distinguo imposé : `checkout_created`/`checkout_requested`/`checkout_expired`/`payment_failed` sont des **événements d'entonnoir**, pas des ventes. Aucun n'est présenté comme un revenu.

## 7. Pourquoi `main` ≠ LIVE

1. Le Worker en service est la **vintage `f604b47`**, déployée le 2026-12-02T21:24:42Z (version #60 `cbd8957e`, annotation propriétaire + vérification métadonnées Cloudflare + correspondance comportementale exacte de `/api/config`).
2. Depuis `f604b47`, **un seul commit** touche `worker/index.js` : `4137407` (PR #285, 2026-12-03) — « `/api/config` annonce l'offre réelle, plus le produit fantôme 20 EUR ». Il a été fusionné à `main` mais **jamais déployé** : aucun déploiement Cloudflare postérieur au 2026-12-02T21:24Z.
3. L'écart est donc **exactement** : `handleConfigWithBitcoin` + constante `LIVE_PRODUCT_KEY` (+16/−2). **Toute la chaîne Stripe est byte-identique entre `f604b47` et `main`.**

**Conclusion centrale : la dérive `main`/LIVE ne cause PAS l'absence de paiements Stripe.** Le chemin Stripe était déjà présent et servait dans la vintage déployée, et il n'a produit aucune commande.

## 8. Où est le risque de perte de conversion / livraison

1. **Le paiement carte vitrine dépend des Payment Links**, pas du Worker : `assets/payment-links.js` (blob identique dans les deux vintages) code en dur `planner` 9,00 € (`buy.stripe.com/4gM4gB62W4749MO78C63K01`) et `studio` 29,00 € (`buy.stripe.com/eVqdRb8b4dHE6AC50u63K02`), le lien retiré `00wbJ3gHAdHEf78fF863K00` étant refusé. `/api/config` n'écrase ces URLs que si `usable(url)` — or LIVE renvoie `url: null`.
2. **Le trou mesuré** : 37 `checkout_requested` + 115 `cta_click` (derniers le 2026-12-03) contre **10 sessions expirées impayées** (dernière 2026-12-02T18:16Z), **15 échecs de paiement async** et **0 paiement abouti**. Tout l'historique D1 confirme : 0 commande Stripe, 0 licence Stripe, 0 livraison, 0 conversion.
3. **Risque « paiement sans livraison » verrouillé par le code** (scénario 21 de `tests/stripe-webhook-proof.test.mjs`) : une session Payment Link sans `metadata.price_key` ni libellé produit connu est **ignorée** (200, aucune commande). Si un Payment Link vivant ne porte pas la métadonnée (`price_key=planner` / `price_key=studio`), Stripe encaisse et rien n'est livré. **À vérifier dans le dashboard Stripe** (propriétaire).
4. **`/api/checkout` inopérant** (`STRIPE_SECRET_KEY` absente, v59/v60) : le parcours du 2026-10-27 ne fonctionne plus ; le repli vitrine est le formulaire support `/api/subscribe`. Non bloquant aujourd'hui (aucune page ne appelle `/api/checkout`), mais le canal de secours « le Worker crée la session » est mort.
5. **`/api/config` LIVE annonce un produit fantôme** `bot-wow-lifetime` 20 EUR (hors catalogue 9 €/29 €) — corruption de l'information commerciale de l'API, bien que les boutons de la vitrine utilisent les liens codés en dur.
6. **Après redéploiement de `main`**, `offers[].url` restera `null` tant que `STRIPE_LINK_PLANNER`/`STRIPE_LINK_STUDIO` ne sont pas posées (absentes de `wrangler.toml [vars]` et des bindings). Sans gravité pour les boutons (repli local), mais l'API resterait muette sur les URLs.

## 9. Non vérifié (limites assumées)

- **Octets du bundle déployé** : endpoint `/content` en 405 avec le jeton OAuth de session → pas de comparaison byte-à-byte ; la vintage est établie par métadonnée + comportement.
- **Dashboard Stripe** : endpoint webhook (URL, événements souscrits, mode live/test), métadonnées des Payment Links, sessions payées/non payées — propriétaire uniquement.
- **Valeurs des secrets** (dont existence fonctionnelle de `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`) : non lues, non testables ici.
- **Tentatives POST** vers `/api/checkout` ou `/api/stripe-webhook` en production : **non faites** (créeraient une session / écriraient en D1 — hors lecture seule). L'état 404 au GET est non concluant.
- **Postérieur au 2026-12-02T18:16Z** : aucune preuve de réception d'événements Stripe depuis (pas de `wrangler tail` laissé ouvert sur la fenêtre récente ; la dernière preuve datée est `checkout_expired` du 2026-12-02T18:16:13.614Z).
- **Date exacte du retrait de `STRIPE_SECRET_KEY`** : entre le 2026-10-27 (dernier `checkout_created`) et le 2026-11-28 (v59 sans la clé) ; versions ≤ #50 non listées.
- **`/api/track`** (Worker `botwow-telemetry`) : version LIVE #6 du 2026-10-25 (`bc13f3bc-0851-4eea-be8b-39053696b65f`) antérieure à `checkout_abandoned` — dérive distincte, déjà documentée (#271), hors périmètre Stripe.

## 10. Tests locaux exécutés (arbre de la branche = contenu `origin/main`)

Tous `exit 0`, **0 échec** (journaux UTF-8 dans `%TEMP%\opencode\test-*.log`) :

| Suite | Résultat |
|---|---|
| `tests/stripe-webhook-proof.test.mjs` | 21 scénarios / **113 contrôles OK** |
| `tests/worker-fulfillment-reconciliation.test.mjs` | **71 OK** |
| `tests/payment-link-webhook.test.mjs` | **23 OK** |
| `tests/companion-webhook.test.mjs` | **19 OK** |
| `tests/stripe-adapter.test.mjs` | **57 OK** |
| `tests/api-config-live-offers.test.mjs` | **17 OK** (verrou `/api/config` offres réelles, contrôle négatif inclus) |
| `tests/live-offers.test.mjs` | **253 OK** |
| `tests/api-route-map.test.mjs` | **14 OK** |
| `wrangler deploy --dry-run --outdir` (wrangler 4.127.1) | exit 0 — « Read 696 files », « Total Upload: 141.41 KiB » — **construction seule, aucun déploiement** |

## 11. Correction minimale préparée (DOCUMENT UNIQUEMENT — non appliquée)

Objectif : supprimer le seul écart `main`/LIVE sans rien changer au chemin Stripe.

1. **Redéployer le Worker depuis `origin/main` `22d02fc8`** (`wrangler deploy`, comme le déploiement #60 l'a été pour `f604b47` avec autorisation propriétaire). Effet : `/api/config` sert `bot-wow-planner-studio` 9 € au lieu du fantôme 20 €. Aucune ligne du chemin Stripe ne bouge (byte-identique).
2. **Optionnel, si le propriétaire le décide** : poser `STRIPE_SECRET_KEY` (secret_text) et les vars `STRIPE_LINK_PLANNER` / `STRIPE_LINK_STUDIO`. Effet : `/api/checkout` redevient opérant et `/api/config` publie les URLs. **Jamais par l'agent** : gate humain explicite.
3. **Vérifications dashboard Stripe (propriétaire)** : endpoint `https://api.bot-wow.com/api/stripe-webhook` (actif, événements `checkout.session.completed` + `expired` + `async_payment_failed`), métadonnées `price_key` des deux Payment Links, mode live.
4. **Rollback documenté** : `wrangler rollback` vers la version #60 (`cbd8957e`) ou redéploiement de `f604b47` — action propriétaire, instantanée, aucune donnée touchée.

## 12. Human gate

Relèvent exclusivement du propriétaire : l'autorisation de déploiement, toute pose/modification de secret ou binding, la configuration du dashboard Stripe, la décision d'un paiement de test, tout remboursement. Aucun de ces gestes n'a été fait dans cette mission.

## 13. Réponses aux 6 questions de clôture

**1. Pourquoi `main` ≠ LIVE ?** Parce que le Worker en service est la vintage `f604b47` (déploiement #60 du 2026-12-02T21:24:42Z, version `cbd8957e`, annotation propriétaire vérifiée) et que le seul commit postérieur touchant le Worker — `4137407` (PR #285, offres réelles dans `/api/config`) — n'a jamais été redéployé. Écart = +16/−2 lignes dans `handleConfigWithBitcoin` + `LIVE_PRODUCT_KEY` ; preuve comportementale : LIVE sert `product: bot-wow-lifetime`, `priceEur: 20`.

**2. Quelle version contient le chemin Stripe complet ?** Les deux : `f604b47` (LIVE) **et** `main` (`22d02fc8`) contiennent webhook, signature, dédup, commande, licence, e-mail **byte-identique** (le diff des deux vintages ne touche que `/api/config`).

**3. Quelles étapes de fulfillment sont opérationnelles ?** En code et en tests locaux : tout (113 contrôles sur le webhook seul). En production : l'endpoint webhook est vivant et reçoit des événements Stripe (`STRIPE_WEBHOOK_SECRET` lié ; 10 expirations et 15 échecs datés du 2026-11-14 au 2026-12-02). **Jamais exercée** : la réception d'un `checkout.session.completed` (0 ligne `webhook_events` Stripe, 0 commande, 0 licence, 0 livraison, 0 conversion). Inopérantes : création de session par le Worker (`STRIPE_SECRET_KEY` absente) et relecture d'une session incomplète (même cause).

**4. Où est le risque de perte de conversion/livraison ?** Entre le clic d'achat et le paiement : 37 `checkout_requested`/115 `cta_click` (jusqu'au 2026-12-03) → 10 sessions Payment Link expirées impayées, 15 échecs async, **0 abouti**. Risque de paiement sans livraison si un Payment Link ne porte pas `price_key` (dashboard à vérifier). `/api/checkout` mort comme canal de secours ; `/api/config` LIVE annonce un produit fantôme 20 €.

**5. Correction minimale ?** Redéployer `origin/main` (corrige `/api/config` ; zéro impact Stripe) ; optionnellement poser `STRIPE_SECRET_KEY` + `STRIPE_LINK_PLANNER/STUDIO` (gate propriétaire) ; rollback = retour version #60 ou `f604b47`.

**6. Validations humaines indispensables ?** Autorisation de déploiement ; pose éventuelle de secrets/vars ; vérification du dashboard Stripe (endpoint, événements, métadonnées des liens, mode) ; décision sur un paiement de test ou un remboursement. Aucun paiement réel ni e-mail client n'a été déclenché.

## 14. Note anti-récurrence

- **Symptôme** : « main est déployé » / « le Worker est à jour » répété alors que l'état LIVE est une vintage antérieure.
- **Cause prouvée** : le déploiement du Worker `botwow-api` est **manuel** (aucun workflow CI ne le déploie) ; une fusion dans `main` ne change donc jamais la version servie.
- **Correctif appliqué ici** : aucun (lecture seule). Garde-fou à porter par les missions futures : **toujours** confronter `wrangler deployments status` (`wrangler versions view`) et une sonde GET comportementale avant d'affirmer qu'un code fusionné est en production ; marquer « DÉPLOYÉ » et « LIVE VÉRIFIÉ » comme deux statuts distincts.
- **Liens** : issue #247 (ACK `issuecomment-7401454558`) · déploiement #60 `4c44ebd9` · version #60 `cbd8957e` · commit `4137407` (PR #285) · rapport `2026-12-02` P0 « chemin de l'argent » dans `reports/operations/BOT-WOW-CURRENT-STATE.md`.