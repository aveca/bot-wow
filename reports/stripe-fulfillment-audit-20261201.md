## BOTWOW-STRIPE-FULFILLMENT-AUDIT-20261201-P0 — résultat P0 (preuves)

- **task_id** : `BOTWOW-STRIPE-FULFILLMENT-AUDIT-20261201-P0`
- **Issue** : #247
- **Exécution** : OpenCode local (session permanente), worktree `C:\factory\worktrees\botwow-stripe-v2`
- **Branche** : `feat/growth-storefront-conversion-20261201`
- **SHA de départ** : `a5482fc9bc91a84e45e831e4dd1da6f5515c2d1b`
- **Commit livré** : `a438e2c99db700f4622cd3ed2d585c103c15e341`
- **PR** : #249 (tests uniquement, aucun déploiement)
- **CI sur le SHA exact** : `Validate Bot-Wow` = **success** (35 s) ; `UI quality and visual evidence` = en cours
- **Mode** : humanGate respecté. Aucun paiement, aucun e-mail réel, aucune modification checkout/webhook/prix/binding/secret/D1/R2/Worker.

---

## 1. Graphe complet (source `main` — `worker/index.js`)

Entrée : `worker/index.js:3902` `index_default.fetch` → route **`POST /api/stripe-webhook`** enregistrée en `worker/index.js:3946`.
Route d'achat : **`POST /api/checkout`** en `worker/index.js:3940`. Offres publiques : `GET /api/config` (`worker/index.js:3920` → `handleConfigWithBitcoin`, L1556).

```
POST /api/stripe-webhook                                    worker/index.js:3946
└─ handleStripeWebhook                                      worker/index.js:502
   ├─ secret absent                                     → 500   (L503)
   ├─ payload illisible                                 → 400   (L509)
   ├─ verifyStripeSignature(payload, header, secret)          L991  → 400 si invalide
   │    HMAC-SHA256(secret, `${t}.${payload}`), tolérance 300 s, comparaison à temps constant (L1014)
   ├─ JSON/type invalide                                 → 400   (L520-524)
   ├─ charge.refunded | charge.dispute.created | charge.dispute.funds_withdrawn
   │  └─ handleStripeRevocation                                L1501
   ├─ checkout.session.expired                          → 200   (L529)  AUCUNE licence
   ├─ checkout.session.async_payment_failed | payment_intent.payment_failed → 200 (L533)
   ├─ autre type                                        → 200   (L537)
   ├─ session incomplète (amount_total/currency/payment_status manquants)
   │  └─ fetchStripeSession(env, sessionId)                     L903   (relecture Stripe, expand line_items)
   ├─ sessionToPayment(session)                                L973
   ├─ isBotWowCheckoutSession(session)                          L959   → 200 si autre produit (L560)
   ├─ pricedOffer(session) + contrôle montant/devise           L949   → 400 (L567)
   ├─ sessionBuyerEmail + lang requis                           L967   → 400 (L573)
   ├─ payment_status !== 'paid'                            → 200   (L576)  AUCUNE licence
   └─ IDEMPOTENCE : INSERT webhook_events (id = `payment:${sessionId}`)   L583
         contrainte UNIQUE (migration 0003 : idx_webhook_events_id)
         ├─ doublon détecté → resumeFulfillment                L783
         └─ sinon → fulfillOrder                                L705
                    ├─ SELECT * FROM orders WHERE id = ? OR (provider='stripe' AND provider_id = ?)   L713
                    ├─ INSERT orders (id = `ord_${payment.id}`, status 'paid')                        L717
                    ├─ SELECT l.id, l.key FROM licenses JOIN orders ON o.id = l.order_id ...         L737
                    ├─ INSERT licenses (tier = planner|studio, sinon 'withheld')                      L745
                    └─ si tier (compagnon) → sendCompanionEmail2                      L1470 → sendEmail2 L1176
                                            └─ Resend (api.resend.com) si RESEND_API_KEY
                                            └─ INSERT deliveries ... 'delivery', sent|pending           L1493
                    └─ si legacyZip (RELEASE_STATUS === 'confirmed') uniquement
                         → INSERT downloads (token) → sendDeliveryEmail2 L1090 → sendAdminNotification2 L1203

handleStripeRevocation                                   worker/index.js:1501
├─ INSERT webhook_events (id = `refund:${event.id}`) — doublon → 200 (L1508)
├─ payment_intent doit vérifier /^pi_[A-Za-z0-9]+$/      sinon 200 (L1514)
├─ SELECT id FROM orders WHERE provider='stripe' AND metadata LIKE '%"payment_intent":"..."%'   L1518
└─ UPDATE licenses SET status='revoked' + UPDATE orders SET status='refunded'                    L1523
```

Liens de paiement reconnus (`worker/index.js:415-418`) : `plink_1UaG0TRnrMmUAHDtXMyagAIa` + `price_1UaG0TRnrMmUAHDtO3r6xVq4` (legacy), `plink_1UbIoJRnrMmUAHDtGYXfbz3m` (planner 900), `plink_1UbIoKRnrMmUAHDtQnO7HFRk` (studio 2900). Et `safePaymentLink` (`worker/index.js:1549`) neutralise le lien historique `https://buy.stripe.com/00wbJ3gHAdHEf78fF863K00`.

---

## 2. Différence prouvée `main` ↔ Worker LIVE (`botwow-api` v59)

### 2.1 Sondage HTTP du Worker LIVE (lecture seule, aucun effet de bord)

| Requête | WORKER LIVE (`api.bot-wow.com`, v59, déployé 2026-11-28 22:52:31Z) | `main` |
|---|---|---|
| `POST /api/stripe-webhook` | **`404 {"ok":false,"error":"not_found","message":"Endpoint not found"}`** | route enregistrée (L3946) |
| `POST /api/mollie-webhook` | **`400 Missing payment ID`** | 0 occurrence de `api/mollie-webhook` |
| `POST /api/checkout` | `400 {"ok":false,"error":"invalid_json"}` | route enregistrée (L3940) |
| `POST /api/access` | **`404 {"ok":false,"error":"not_found"}`** | route enregistrée (L3943) |
| `GET /api/config` | `{contactEmail, product:"bot-wow-lifetime", priceEur:20, currency:"eur", bitcoin:{enabled:true,address:null}}` | idem **+ `offers` + `automationForSale`** |

### 2.2 Symbole par symbole (`git grep` sur le blob `4f8f3d6`)

| Symbole | occurrences dans `main:worker/index.js` |
|---|---|
| `handleStripeWebhook` | 3 |
| `createStripeCheckoutSession` | 3 |
| `STRIPE_WEBHOOK_SECRET` | 2 |
| `api/stripe-webhook` | 15 |
| `api/mollie-webhook` | **0** |
| `MOLLIE_API_BASE` | **0** |

Historique git : Stripe introduit par `0b41f22 feat(payments): open Stripe checkout… (#173)`, jamais retiré depuis.

**Conclusion P0-1** : le Worker LIVE est un build **Mollie**, antérieur à `main`. Aucun webhook Stripe ne peut être traité en production aujourd'hui : **si un Payment Link était payé maintenant, aucune commande, aucune licence, aucun e-mail ne serait créé.**

**Conclusion P0-2 (découverte supplémentaire)** : `POST /api/access` renvoie aussi 404 sur le LIVE. Même avec un Worker Stripe déployé, un acheteur ne pourrait **pas** utiliser sa clé dans `companion.html` tant que cette route n'existe pas en production.

**Correction d'une affirmation antérieure** : un commentaire de contrôle statique indiquait que le blob `4f8f3d67335a96ad90614e019ae9d8245474a336` ne contenait aucun symbole Stripe. C'est inexact : ce blob **est** `HEAD:worker/index.js` et contient le chemin Stripe complet (tableau ci-dessus). Le constat exact est « code présent en git, absent en production ».

---

## 3. Tests mockés reproductibles — le Worker `main` exécuté réellement

Ajoutés dans le commit `a438e2c` (PR #249) :

- `tests/stripe-fulfillment-live.test.mjs` — **18 scénarios, 99 contrôles, 0 échec**
- `tests/helpers/mock-d1.mjs` — fausse D1 en mémoire (reproduit la contrainte UNIQUE de `webhook_events.id` ; **échoue bruyamment** sur toute requête SQL non couverte)
- `tests/helpers/stripe-fixtures.mjs` — sessions et signatures webhook (HMAC-SHA256 réel, secret de test)

Le Worker est **importé tel quel** depuis `main` et exécuté en Node (`worker.fetch(request, envSimulé)`), avec `fetch` Stripe/Resend mocké. Aucun contournement de la vérification de signature. Aucun paiement, aucun e-mail réel, aucune donnée personnelle (adresses `.invalid`).

Reproduction :

```
node tests/stripe-fulfillment-live.test.mjs   →  STRIPE FULFILLMENT (WORKER RÉEL) : OK
npm test                                       →  code de sortie 0 (toutes les suites OK)
```

| # | Scénario | Résultat prouvé par exécution |
|---|---|---|
| 1 | paiement valide Planner 9,00 € | 200 OK · commande `paid` 900 EUR · licence `planner` liée à la commande (id TEXT) · 1 e-mail émis · télémesure `payment_confirmed`/`payment_success`/`license_created`/`entitlement_granted`/`delivery_sent` |
| 2 | paiement valide Studio 29,00 € | licence `studio`, montant 2900, e-mail en anglais |
| 3 | signature invalide | 400 · **0 écriture en base** · 0 e-mail |
| 4 | en-tête `Stripe-Signature` absent | 400 |
| 5 | secret webhook non configuré | 500 (échec fermé) |
| 6 | doublon de webhook | 200 · toujours 1 commande / 1 licence / 1 e-mail |
| 7 | `checkout.session.expired` | 200 · **aucune licence** |
| 8 | `payment_status=unpaid` | 200 · aucune licence |
| 9 | hors ordre (expirée puis payée) | exactement 1 licence |
| 10 | montant modifié (2900 au lieu de 900) | 400 `Amount mismatch` · aucune commande |
| 11 | devise modifiée (usd) | 400 |
| 12 | session d'un autre produit | 200 · ignorée |
| 13 | session incomplète | relecture Stripe (`expand[]=line_items`) puis livraison |
| 14 | `charge.refunded` | licence `revoked` · commande `refunded` · rejeu sans effet |
| 15 | `charge.dispute.created` | licence `revoked` · commande `refunded` |
| 16 | remboursement sans commande | 200 · aucun effet |
| 17 | type d'événement inconnu | 200 · aucune livraison |
| 18 | chemin legacy `bot-wow-lifetime` | licence `withheld` · **aucun jeton de téléchargement** · e-mail sans lien |

---

## 4. État réel de la base de production D1 (`botwow-production`)

Lecture **en lecture seule** via `wrangler d1 execute --remote` (`rows_written: 0`, aucune ligne de données, aucun PII, aucun secret). Agrégats uniquement :

| Table | Valeur |
|---|---|
| `orders` (total) | 25 |
| — `bitcoin_manual` / `paid` | **5** |
| — `bitcoin_manual` / `pending_payment` | 8 |
| — `bitcoin_manual` / `rejected` | 1 |
| — `mollie` / `failed` | 11 |
| — **`stripe`** | **0** |
| `licenses` | 5 (toutes `active`) |
| `downloads` | 5 |
| `deliveries` | **0** |
| `webhook_events` | 16 (toutes `mollie`) |
| `activations` | 0 |
| bornes `orders.created_at` | 2026-10-04 01:01:23 → 2026-10-27 23:23:17 |
| montants | 2000 centimes (20,00 €) pour les 25 commandes |

Faits établis :

- **Aucune commande Stripe n'existe en production.** Aucun Payment Link n'a jamais été encaissé.
- Les 5 commandes payées le sont via `bitcoin_manual` (20,00 € chacune) ; elles ont produit 5 licences `active` et 5 jetons de téléchargement. **Les 5 précèdent toutes la création de la table `deliveries`** (requête ciblée : `paid_after_2026_10_21 = 0`, `paid_before = 5`) — l'absence d'enregistrement de livraison est donc **expliquée par la date de création de la table**, et ne prouve ni un échec d'envoi ni une livraison effective.
- `activations = 0` : aucune des 5 licences n'a été utilisée. Cohérent avec `POST /api/access` = 404 sur le LIVE.
- Les 11 commandes `mollie`/`failed` et les 16 événements `mollie` confirment que seul le chemin Mollie a réellement tourné en production.

**Conclusion P0-3** : la livraison n'est **pas prouvable** en production : 0 commande Stripe, 0 enregistrement de livraison, 0 activation.

---

## 5. Séparation CODE / LIVE (rappel)

| État | Fait |
|---|---|
| CODE | Le chemin Stripe complet existe dans `main` (commit `a438e2c`, PR #249) |
| COMMIT | `a438e2c99db700f4622cd3ed2d585c103c15e341` |
| PUSH | oui, branche `feat/growth-storefront-conversion-20261201` |
| PR | #249 ouverte, non fusionnée |
| CI | `Validate Bot-Wow` success sur `a438e2c` |
| DEPLOY | **non** — aucun déploiement effectué |
| LIVE | Worker `botwow-api` v59 = build Mollie, `/api/stripe-webhook` 404 |
| REVENUE | 0 € Stripe, 0 commande Stripe |

---

## 6. Demande d'approbation (humanGate — rien n'est fait sans accord)

Les corrections ci-dessous sont **proposées, non exécutées**. Elles nécessitent une validation explicite, car elles activent un chemin financier :

**A. Déployer le Worker `main` (v59 → nouveau)**
- Prérequis vérifiable avant tout déploiement : présence effective des secrets `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_LINK_PLANNER`, `STRIPE_LINK_STUDIO`, `RESEND_API_KEY` (valeurs masquées : à contrôler via l'API Cloudflare, jamais via `secret put`).
- Webhook LIVE à enregistrer côté Stripe sur `https://api.bot-wow.com/api/stripe-webhook`, événements `checkout.session.completed`, `checkout.session.expired`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.funds_withdrawn`.
- Test post-déploiement obligatoire en mode **test** Stripe : paiement factice → vérifier création commande + licence + e-mail, puis remboursement → révocation.
- Rollback : redéploiement du build précédent, documenté avant l'opération.

**B. Vérifier les gates non techniques qui restent fermés** (je ne les lève pas et ne prétends pas les lever)
- conformité Blizzard non établie ; droits runtime ; provenance R2 (2 exécutables hors manifeste) ; identité vendeur ; `RELEASE_STATUS` masqué → en l'état le chemin legacy est `withheld`/`delivery_unverified` (fail-closed).

**C. Point à corriger après preuve de livraison** (travail parqué, hors périmètre #247)
- `/buy` affiche 2 boutons Stripe tout en annonçant « This page does not take a new payment » ; pages `de/it/pl/pt-br/ru/buy.html` : `<title>` « Kein kostenpflichtiges Angebot »/« Nessuna offerta a pagamento » alors que le hero annonce Planner 9 € / Studio 29 €. Non traité : l'exclusion #247 interdit de durcir ou retirer l'avertissement de vente avant preuve de livraison.

---

## 7. Verdict P0

| Critère d'acceptation #247 | État |
|---|---|
| Graphe complet fichier/fonction/route + état de déploiement | ✅ §1, §2 |
| Différence prouvée `main` ↔ Worker LIVE #59 | ✅ §2 (404/400 HTTP + grep + `/api/config` sans `offers`) |
| Tests mockés reproductibles (succès, signature invalide, doublon, hors ordre, remboursement/litige, pas de licence avant paiement) | ✅ §3, 99 contrôles |
| État réel commandes/licences/livraisons sans PII ni secrets | ✅ §4 (lecture seule, agrégats) |
| Rapport + demande d'approbation publiés sur GitHub | ✅ ce commentaire + PR #249 + `reports/stripe-fulfillment-audit-20261201.md` |

**Liste d'attente humaine (rien d'exécuté) :**
1. autoriser ou refuser le déploiement du Worker Stripe (point A) ;
2. confirmer la présence des 5 secrets Stripe/Resend (valeurs jamais affichées) ;
3. statuer sur les gates juridiques/output du point B ;
4. lever le parking du point C une fois la livraison prouvée.

## 8. Prochaine action

P1 — conversion (même worktree, hors chemin financier) : harmoniser les promesses `buy`/FAQ/companion et rendre l'état réel du paiement et de la livraison transparent, puis P2 design premium. Aucune modification de prix, checkout ou Payment Link.

---

*Rapport complet versionné : `reports/stripe-fulfillment-audit-20261201.md` (branche `feat/growth-storefront-conversion-20261201`, commit `a438e2c`).*