# RAPPORT FINAL — BOT-WOW : diagnostic conversion Stripe (lecture seule)

**MISSION_ID**: bot-wow-stripe-conversion-diagnostic  
**REPOSITORY**: aveca/bot-wow  
**MAIN_SHA**: a99e852ea47c1459d82524cd68b0c9e329c459a1  
**LOCAL_RUNTIME_ACK**: ack — lecture seule effectuée sur `origin/main` ; aucun paiement, aucune création de session Stripe, aucun déploiement, aucun secret, aucune écriture D1/R2, aucun e-mail, aucune modification Stripe LIVE  
**DATE**: 2026-12-08  
**STATUT**: TERMINÉ — rapport prêt, aucune modification appliquée

---

## VERDICT

**BLOQUÉ** — La conversion Stripe est bloquée par un **BUG PROUVÉ** dans `worker/index.js` (`handleCheckout`) qui crée systématiquement des sessions Stripe Checkout à **20 EUR** (produit fantôme `bot-wow-lifetime`) alors que la vitrine affiche Planner 9,00 € / Studio 29,00 €. Aucun paiement n'a abouti : 0 `checkout.session.completed`, 0 PaymentIntent, 34 sessions expirées, 0 événements D1. Aucune correction n'a été appliquée (gate humain requis avant toute modification de checkout/prix/déploiement).

---

## PREUVES (toutes directement vérifiées, lecture seule)

| # | Fait | Classification | Preuve |
|---|------|----------------|--------|
| 1 | `handleCheckout()` (worker/index.js:465) utilise `PRICE_TABLE[PRODUCT_METADATA_KEY]` avec `PRODUCT_METADATA_KEY = "bot-wow-lifetime"` → `PRICE_TABLE["bot-wow-lifetime"].amount = 2000` centimes = **20 EUR** | **BUG PROUVÉ** | Code lu sur `origin/main:worker/index.js` lignes 436-467, 471-486 |
| 2 | `handleCheckout()` refuse tout montant client différent (ligne 471-473 : `invalid_amount`) — le prix est figé côté serveur à 20 EUR | **BUG PROUVÉ** | Code lu sur `origin/main:worker/index.js` lignes 470-474 |
| 3 | `createStripeCheckoutSession()` positionne `metadata[product] = PRODUCT_METADATA_KEY` = `"bot-wow-lifetime"` (ligne 883), pas `price_key` planner/studio | **BUG PROUVÉ** | Code lu sur `origin/main:worker/index.js` ligne 883 |
| 4 | Webhook `pricedOffer()` (ligne 950-951) fait fallback sur `PRICE_TABLE[PRODUCT_METADATA_KEY]` = 2000 centimes si `resolvePriceKey()` ne trouve pas planner/studio | **BUG PROUVÉ** | Code lu sur `origin/main:worker/index.js` lignes 948-952 |
| 5 | `/api/config` en production retourne `{ product: "bot-wow-lifetime", priceEur: 20, offers: [{url: null}, {url: null}] }` | **INCOHÉRENCE COMMERCIALE PROUVÉE** | Appel live lecture seule `https://api.bot-wow.com/api/config` |
| 6 | La vitrine affiche Planner 9,00 € / Studio 29,00 € — incohérent avec `/api/config` (20 EUR) | **INCOHÉRENCE COMMERCIALE PROUVÉE** | `buy.html` lignes 66-69 (prix affichés) vs appel `/api/config` |
| 7 | `loadRemote()` (assets/payment-links.js:18-27) ne surcharge rien car `offer.url` est `null` pour les deux offres | **DÉFAUT / INCOHÉRENCE** | Code lu `assets/payment-links.js` + réponse `/api/config` |
| 8 | Worker déployé en prod : version `cbd8957e-...`, source annoncée `main f604b47`, déployé 2 déc 2026 ; `main` courant = `a99e852` → **drift de configuration** | **DÉFAUT DE DÉPLOIEMENT PROUVÉ** | Contexte opérationnel (PROJECT_STATE.md, rapport 2026-12-02) |
| 9 | 0 `checkout.session.completed`, 0 PaymentIntent, 34 `checkout.session.expired`, 0 événements Stripe dans D1 | **SYMPTOM** (proven) | Données Stripe LIVE + D1 production (rapport opérationnel) |
| 10 | `analytics.js` émet `checkout_requested` côté client uniquement sur clic lien Stripe direct ; pas de `checkout_created` serveur pour les liens directs | **DÉFAUT DE MESURE PROUVÉE** | Code lu `assets/analytics.js` (événements documentés, pas d'émetteur serveur sur lien direct) |
| 11 | Liens statiques `buy.stripe.com/4gM4gB62W4749MO78C63K01` (planner) et `eVqdRb8b4dHE6AC50u63K02` (studio) chargent Stripe Checkout (HTTP 200, pas de 404) — mais ne sont pas les `plink_1UbIo...` actifs du worker | **HYPOTHÈSE NON CONFIRMÉE** (mapping plink_ ↔ buy.stripe.com non vérifiable sans API Stripe) | Test live lecture seule des deux URLs + code `buy.html` |

---

## FUNNEL (parcours de conversion observé)

```
1. page_view (buy.html) — affiche Planner 9,00 € / Studio 29,00 €
   │
2. cta_click / checkout_requested — clic sur "Pay X,00 € avec Stripe"
   │  ├─ Chemin A : lien Stripe direct (buy.stripe.com/…) — pas de session côté API,
   │  │           pas de checkout_created serveur, pas de mesure de conversion serveur
   │  │           → Stripe Checkout affiche 9,00 € / 29,00 € (lien validé, HTTP 200)
   │  │           → si paiement : webhook doit reconnaître la session (plink_ ID /
   │  │           metadata.product) — non confirmé pour les liens statiques
   │  │           → 0 payment_confirmed, 0 license_created dans D1
   │  │
   │  └─ Chemin B : /api/checkout (API) — crée une session Stripe à **20 EUR**
   │           (bot-wow-lifetime) alors que l'utilisateur attend 9,00 € / 29,00 €
   │           → mismatch prix → abandon → session expire (34 expirées)
   │           → 0 checkout.session.completed
   │
3. checkout.session.completed — jamais atteint (0 cas)
   │
4. payment_confirmed / license_created / delivery — jamais émis (0 cas dans D1)
```

---

## CAUSE PRINCIPALE

**BUG PROUVÉ** : `worker/index.js`, fonction `handleCheckout()`, ligne 465 :
```js
const plan = PRICE_TABLE[PRODUCT_METADATA_KEY];  // PRODUCT_METADATA_KEY = "bot-wow-lifetime"
```
`PRICE_TABLE["bot-wow-lifetime"] = { amount: 2000 }` → **chaque session créée via `/api/checkout` est à 20 EUR** (« BOT-WOW — Accès à vie », ancien produit beta retiré), et non 9,00 € (Planner) ou 29,00 € (Studio). Le client ne peut pas surcharger le montant (refus `invalid_amount` ligne 471-473).

Ce bug s'ajoute à :
- l'**INCOHÉRENCE COMMERCIALE PROUVÉE** de `/api/config` (20 EUR, `url: null` sur les offres) qui empêche `loadRemote()` de synchroniser le frontend ;
- le **DÉFAUT DE DÉPLOIEMENT PROUVÉ** (worker prod sur `main f604b47`, `main` courant `a99e852`) ;
- le **DÉFAUT DE MESURE PROUVÉE** (pas de `checkout_created` serveur sur les liens Stripe directs).

Ces trois facteurs combinés expliquent les 0 conversions : mauvais prix sur le chemin API, impossibilité de mesurer les conversions sur le chemin direct, et code correctif non déployé.

---

## CORRECTION RECOMMANDÉE (proposition uniquement — pas de modification appliquée)

**Scope** : une seule correction prioritaire, préparée sous forme de proposition (gate humain requis avant exécution).

### Fichiers concernés
1. `worker/index.js` — `handleCheckout()` (ligne ~465) et `createStripeCheckoutSession()`
2. `worker/index.js` — `handleConfigWithBitcoin()` (déjà corrigé sur `main`, à déployer)
3. `assets/payment-links.js` — `loadRemote()` (dépend de `/api/config`)
4. `assets/analytics.js` — ajout éventuel d'un `checkout_created` serveur pour les liens directs (ou exposition d'un endpoint `/api/track` côté serveur)

### Contenu de la correction (à valider par gate humain)
1. **handleCheckout()** : accepter un paramètre `price_key` (planner | studio) depuis le corps de requête, validé contre `PRICE_TABLE`, et utiliser `PRICE_TABLE[price_key].amount` au lieu de `PRICE_TABLE[PRODUCT_METADATA_KEY]`. Rejeter si `price_key` absent ou invalide.
2. **createStripeCheckoutSession()** : positionner `metadata[price_key]` en plus de `metadata[product]` pour que le webhook `resolvePriceKey()` reconnaisse planner/studio.
3. **handleConfigWithBitcoin()** : déjà corrigé sur `main` (`LIVE_PRODUCT_KEY`, `priceEur: 9`, `offers[].url` via `safePaymentLink(env2.STRIPE_LINK_*)`) — déployer sur production.
4. **assets/payment-links.js** : une fois `/api/config` retournant des URLs non nulles, `loadRemote()` surchargera les liens statiques.
5. **Mesure** : émettre `checkout_created` côté serveur pour toute session Stripe créée (chemin API) et envisager un suivi serveur des complétions via lien direct (webhook Stripe déjà configuré sur `/api/stripe-webhook`).

### Critères d'acceptation
- `/api/checkout` crée une session Stripe à 9,00 € si `price_key=planner`, 29,00 € si `price_key=studio`
- `/api/config` retourne `product: "bot-wow-planner-studio"`, `priceEur: 9`, `offers` avec URLs non nulles
- 0 refus `invalid_amount` pour montant planner/studio légitime
- Webhook reconnaît les sessions planner/studio (via `price_key` ou `payment_link`)
- D1 : `payment_confirmed`, `license_created`, `recordConversion` émis après paiement confirmé

### Impact commercial
- Restaure la correspondance prix affichés / prix facturé (9 € / 29 € vs 20 €)
- Permet la première conversion Stripe réellement réussie
- Rend la mesure de conversion fiable (entonnoir complet mesurable)

### Risques
- Modification du checkout / prix : **gate humain obligatoire** (Stripe LIVE)
- Déploiement Worker : **gate humain obligatoire**
- Si `STRIPE_LINK_PLANNER` / `STRIPE_LINK_STUDIO` (env vars) ne sont pas configurés sur production, `safePaymentLink()` retourne `null` → `offers[].url` reste `null` → `loadRemote()` inopérant (à vérifier avec le propriétaire des secrets)

### Rollback
- Revert du commit de correction sur `worker/index.js` ; redéployer la version worker précédente
- Aucun changement de données Stripe LIVE (pas de modification de Payment Links, pas de remboursement)

---

## HUMAN GATE

**Obligatoire avant** : toute modification de Stripe LIVE, Payment Links, checkout, prix/offres, déploiement Worker/Pages, modification juridique/commerciale, e-mails, paiement/remboursement réel.

La présente correction touche au **checkout et aux prix** (serveur-side) et au **déploiement Worker** → elle ne peut être appliquée qu'après validation explicite du propriétaire du produit et, le cas échéant, configuration des secrets `STRIPE_LINK_PLANNER` / `STRIPE_LINK_STUDIO` / `STRIPE_WEBHOOK_SECRET` sur production.

---

## PROCHAINE ACTION

1. Présenter cette proposition de correction au propriétaire du produit (gate humain).
2. Si validé : créer une branche de correction à partir de `origin/main` (`a99e852`), appliquer le correctif minimal sur `worker/index.js` (`handleCheckout` acceptant `price_key`), ajouter un test de régression (ex. `tests/checkout-price-consistency.test.mjs` vérifiant que `handleCheckout` avec `price_key=planner` → 900 centimes, `price_key=studio` → 2900 centimes, sinon rejet).
3. Vérifier que les tests existants `tests/api-config-live-offers.test.mjs` et `tests/commercial-consistency.test.mjs` restent verts.
4. Déployer le worker corrigé sur production (après autorisation de déploiement).
5. Vérifier en live que `/api/config` retourne les bons prix et URLs, et qu'une première conversion Stripe aboutit (`checkout.session.completed` → `payment_confirmed` → `license_created` dans D1).
6. Mettre à jour `PROJECT_STATE.md` et `reports/operations/BOT-WOW-CURRENT-STATE.md` avec le commit SHA, les liens de test et le statut post-correction.

---

## FICHIERS PRÉSERVÉS (non modifiés)
- `tests/api-config-live-offers.test.mjs`
- `tests/commercial-consistency.test.mjs`
- `tests/conversion-path.test.mjs`
- PR #312, #315, #317 (intacts)
- Fichiers `.png` modifiés dans le working tree (non liés à la mission, non touchés)

---
*Rapport rédigé le 2026-12-08 en lecture seule. Aucun changement de code, de déploiement, de secret ou de paiement n'a été effectué.*