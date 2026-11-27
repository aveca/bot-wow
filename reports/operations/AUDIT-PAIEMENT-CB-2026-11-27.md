# Audit du circuit de paiement par carte bancaire — BOT-WOW

**Date :** 2026-11-27 (dernière perturbation : sondages en direct entre 15:27 et 17:10 UTC)
**Base analysée :** `origin/main` @ `55ca9dd` (worktree `botwow-main`) + vérifications **en direct, en lecture seule**
**Mission :** garantir qu'un client qui paie par CB reçoit ce qu'il a acheté. Aucun paiement réel, aucun remboursement, aucun déploiement, aucune écriture en base durant cet audit.
**Portée du présent document :** état des faits prouvés. Aucun correctif n'est appliqué ici ; toutes les propositions de correctif sont listées (« non appliquées »).

---

## 1. Ce qui est VÉRIFIÉ en production (sondages GET, lecture seule)

| Contrôle | Résultat | Verdict |
|---|---|---|
| Payment Link Planner `buy.stripe.com/4gM4gB62W4749MO78C63K01` | Page Stripe Checkout vivante, produit « BOT-WOW Planner », **9,00 €**, aucune bannière « TEST MODE » | **OK — lien live** |
| Payment Link Studio `buy.stripe.com/eVqdRb8b4dHE6AC50u63K02` | Produit « BOT-WOW Studio », **29,00 €**, aucun mode test | **OK — lien live** |
| `bot-wow.com/buy.html`, `/fr/buy.html`, `/es/buy.html` | Liens Stripe en dur dans le HTML + prix 9,00/29,00 affichés ; aucune trace de l'ancien prix 20,00 € | OK |
| `/`, `/fr/`, `/index.html` | Mise en avant Planner 9,00 / Studio 29,00 ; aucun prix périmé | OK |
| `/de/`, `/pt-br/`, `/ru/`, `/it/`, `/pl/` `buy.html` | Pages **pré-pivot** : « aucune offre payante », file d'attente par e-mail. Ni lien Stripe, ni script `payment-links.js`, ni attribut `data-price-key` | Incohérent (messaging), mais **aucun argent encaissable** sur ces pages |
| `/api/config` | Expose encore `product: "bot-wow-lifetime"`, `priceEur: 20`, `automationForSale: false` ; `offers[]` présent (planner 900 / studio 2900, `url: null`) | Fuite API sans impact client direct (voir 4.F) |
| `assets/payment-links.js` (front) | Liens Stripe corrects en dur ; `/api/config` ne sert qu'à surcharger (`offers[].url` valant `null` en prod → surcharge inerte) ; ancien lien de réservation bêta refusé par code | OK |
| Page de paiement Stripe (aperçu) | Marchand affiché sous le nom **« bot »** ; sélecteur de devise secondaire **USD** (10,25 $US / 33,03 $US) proposé à côté de l'EUR | À corriger côté Stripe (nom commercial, présentation multi-devise) |
| `www.bot-wow.com` | Sert la page directement (200), pas de rediction parasite | OK |

**Conclusion partielle : l'entrée de paiement fonctionne.** Les produits, les montants et le mode live des deux Payment Links sont justes et cohérents avec la page de vente. Le problème du « 0 paiement abouti » ne vient pas des liens eux-mêmes.

---

## 2. Cartographie du circuit (code de `main`)

Chaîne réelle : **page statique → Payment Link Stripe direct → webhook Stripe → licence + e-mail**. Le Worker (`worker/index.js`) n'intervient pas dans l'encaissement (pas de session serveur) : il ne fait que recevoir le webhook.

| Route | Rôle | Gardes principales |
|---|---|---|
| `POST /api/stripe-webhook` (`handleStripeWebhook` L502-620) | **Seule entrée qui crée une licence** | Secret obligatoire (sinon 500) ; signature HMAC SHA-256 ±300 s ; montant+devise vérifiés contre `PRICE_TABLE` (900/2900) ; `payment_status === "paid"` ; **idempotence** via `webhook_events` (index UNIQUE, migration 0003) ; remboursement/litige → révocation |
| `POST /api/access` | Validation de clé (statuts `planner`/`studio` acceptés) | — |
| `POST /api/resend` | Renvoi de la clé | Filtre `status IN ('active')` → **n'accepte jamais planner/studio** (L367-373) |
| `POST /api/activate`, `GET /api/download` | Legacy (zip) | Exigent `lic_status === 'active'` → **403 pour planner/studio** |
| `POST /api/admin/orders/:id/approve` | Approbation **manuelle** | Refuse tout ce qui n'est pas `bitcoin_manual` → **400 `not_bitcoin_order` sur une commande Stripe** |
| `POST /api/checkout` | Serveur Stripe | Prix serveur, rate-limit — **non utilisée par la boutique** |

**Livraison = automatique, par webhook.** `fulfillOrder` (L705-782) crée `orders` (`provider='stripe'`, `status='paid'`), `licenses` (`status = tier`, `max_activations=2`), puis envoie la clé par e-mail (`sendCompanionEmail2`, Resend) avec dé-duplication par marqueur `companion:<key>` dans `deliveries`.

**Contradiction avec la vitrine :** `buy.html` (L69, commit `ea4821a`, PR #209) annonce « la clé est envoyée par e-mail **après examen manuel** du paiement confirmé ». Le code ne fait aucun examen manuel pour Stripe, et l'unique route d'approbation manuelle **refuse** les commandes Stripe (L1449). Un exploitant qui suit la copie publiée attend un traitement humain que le code interdit.

---

## 3. Automatique vs manuel — synthèse

| Étape | Automatique ? |
|---|---|
| Client clique sur le bouton | ✔ lien Stripe direct |
| Encaissement | ✔ Stripe |
| Création commande + licence | ✔ webhook |
| Envoi de l'e-mail avec la clé | ✔ webhook (si `RESEND_API_KEY` valide) |
| « Examen manuel » promis par la page | ✘ **inexistant en code** (et interdit pour Stripe) |
| Reprise après échec (relance manuelle) | ✘ **aucun chemin** : resend/download/activate/admin refusent tous planner/studio |

---

## 4. Causes du « 0 paiement abouti », classées par probabilité

### C1 — Mise en service incomplète du Worker **dominante, hors code**
1. **Le Worker de production n'est pas redéployé depuis le 2026-10-27** (dernière preuve : `botwow-api` version 50, `36227a4d`). Le code Stripe date du 2026-11-13 (migration Planner/Studio) et des fusions jusqu'au 2026-11-19. `docs/deployment.md` L41 : « le Worker n'est pas déployé par GitHub Actions […] le déployer après fusion ». Aucun déploiement documenté depuis → `/api/stripe-webhook` peut ne pas exister en production.
2. **Secrets absents** (`wrangler.toml` L77-81 le dit explicitement : « absents = le paiement échoue ») : `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`. Sans `STRIPE_WEBHOOK_SECRET`, le webhook répond **500 à chaque événement** ; Stripe réessaie puis **désactive l'endpoint** : 0 événement traité, 0 licence.
3. **Endpoint webhook non prouvé déclaré** dans le Dashboard Stripe avec les 7 événements du catalogue (aucune preuve au dépôt).
4. **Migration 0003** (`webhook_events` UNIQUE + table `deliveries`) doit être appliquée en production, sinon l'idempotence et la dé-duplication d'e-mail échouent silencieux.

### C2 — `RESEND_API_KEY` non prouvé valide — **aggravant**
Même avec un webhook parfait : commande + licence créées, mais aucun e-mail ne part. Côté client comme côté demande, c'est un « paiement abouti » à zéro.

### C3 — Aucun chemin de récupération pour planner/studio — **probable**
`/api/resend` (L371), `/api/download` (L299), `/api/activate`, l'approbation admin (L1449) : **1 seul chemin sur 4 fonctionne** (`/api/access`). Un client qui n'a rien reçu n'a aucun bouton de secours.

### C4 — Désilencieux silencieux du webhook — **possible**
Payment Link session sans `metadata.price_key` → `resolvePriceKey` retombe sur 2000 centimes → soit `400 Amount mismatch` (Stpe abandonne), soit `200 OK` ignoré (L560-563) : aucune trace, aucune télémétrie, aucun dossier réjouable. Aucun test ne couvre ce chemin.

### C5 — Trafic insuffisant — **possible, indépendante du code**
22-11-11 (`PROJECT_STATE.md`) : 49 vues d'accueil, 49 démos, **11 vues d'achat, 0 clic CTA**, 6 sessions Checkout ouvertes non payées, 0 paiement encaissé. Les pages `de/it/pl/pt-br/ru/buy.html` n'affichent toujours aucune offre payante.

### C6 — Incohérences résiduelles du code — **faible, bruit de diagnostic**
`handleCheckout` vend encore le legacy 2000 (L466) ; `/api/config` renvoie `priceEur: 20` + `offers[].url = null` (L1560-1565, variables `STRIPE_LINK_*` non posées) ; **deux tests verrouillent le prix périmé** (`tests/legacy-landing.test.mjs` L82, `tests/api-route-map.test.mjs` L102).

---

## 5. Incohérences trouvées (hors circuit, à traiter)

| # | Constat | Impact |
|---|---|---|
| E1 | Pages `de/pt-br/ru/it/pl/buy.html` = « aucune offre payante » (pré-pivot) | Incohérence de messaging entre locales ; ventes perdues ; aucune perte d'argent |
| E2 | Nom du marchand sur la page Stripe = **« bot »** | Crédibilité/friction sur la page de paiement elle-même |
| E3 | Devise secondaire **USD** proposée (10,25 $ / 33,03 $) | Frais de change chez le client ; à trancher (activer ou non la présentation multi-devise) |
| E4 | Copy « examen manuel » vs code sans examen manuel | **Promesse non tenable** : soit le code évolue, soit la copy change |
| E5 | `/api/config` legacy 20 € + tests qui le verrouillent | Fuite API ; tout intégrateur externe lit 20 € là où la page vend 9/29 |
| E6 | `/fr/buy.html` absente du `sitemap.xml` (vivante pourtant) | SEO mineur |

---

## 6. Correctifs proposés — **NON APPLIQUÉS**

### A. Mise en service (propriétaire, hors code)
1. `wrangler deploy` (ou API Cloudflare) du Worker courant ; conserver la preuve de version.
2. `wrangler secret put STRIPE_WEBHOOK_SECRET`, `STRIPE_SECRET_KEY` si absent, `RESEND_API_KEY`.
3. Déclarer dans le Dashboard Stripe l'endpoint `https://api.bot-wow.com/api/stripe-webhook` avec les 7 événements du catalogue.
4. Appliquer la migration 0003 (`deliveries`, UNIQUE `webhook_events`) si ce n'est pas fait.
5. Puis un **paiement test de faible montant, bout en bout**, avant toute annonce commerciale.

### B. Code (ordre de priorité, chacun en PR dédiée, tests à jour)
| Priorité | Fichier:ligne | Correctif |
|---|---|---|
| B1 | `worker/index.js` L1449 | Ouvrir l'approbation manuelle aux commandes Stripe payées (`provider === "stripe" && status === "paid"`), et envoyer la clé via `sendCompanionEmail2` au lieu du couple licence/zip legacy |
| B2 | `worker/index.js` L367-373 | `WHERE l.status IN ('active','planner','studio')` + renvoi via `sendCompanionEmail2` pour planner/studio |
| B3 | `worker/index.js` L937-953 | `resolvePriceKey` : repli finale par **montant** (900 → planner, 2900 → studio) quand le Payment Link ne porte aucune métadonnée |
| B4 | `worker/index.js` L560-563 / L565-570 | Journaliser chaque rejet (`deliveries`/`emitFunnelEvent`, motif) au lieu d'un `200 OK` muet |
| B5 | `worker/index.js` L537 | Couvrir aussi `checkout.session.async_payment_succeeded` |
| B6 | `worker/index.js` L466 | `handleCheckout` : vendre l'offre réelle (planner/studio), plus le legacy 2000 |
| B7 | `worker/index.js` L1560-1565 + `wrangler.toml` | Poser `STRIPE_LINK_PLANNER`/`STRIPE_LINK_STUDIO` ; `offers` devient la source de vérité ; **corriger en même temps** `tests/legacy-landing.test.mjs` L82 et `tests/api-route-map.test.mjs` L102 qui figent `priceEur === 20` |
| B8 | `buy.html` / `fr/buy.html` / `es/buy.html` (copy) | Aligner la promesse sur le réel : « clé envoyée automatiquement par e-mail après confirmation du paiement » **si** B1/B2 sont livrés, sinon décrire honnêtement le délai manuel |
| B9 | Pages `de/pt-br/ru/it/pl/buy.html` | Les aligner sur l'offre réelle (ou le retrait du sitemap si volonté de ne pas vendre dans ces locales) |
| B10 | Tests | Ajouter : webhook signé **sans** secret (500), montant inattendu (400), Payment Link sans métadonnée (rejet **journalisé**, pas 200 muet) |

---

## 7. Ce qui ne peut être vérifié qu'avec un accès Stripe/Cloudflare (checklist propriétaire)

```powershell
wrangler deployments list botwow-api            # version réellement en production
wrangler secret list                            # STRIPE_* / RESEND_API_KEY présents ?
wrangler d1 execute botwow-production --remote --command "SELECT COUNT(*) FROM orders WHERE provider='stripe'"
wrangler d1 execute botwow-production --remote --command "SELECT COUNT(*) FROM webhook_events WHERE id LIKE 'payment:%'"
wrangler d1 execute botwow-production --remote --command "SELECT status, COUNT(*) FROM deliveries GROUP BY status"
wrangler tail botwow-api --format pretty        # 500/400 du webhook
```
Et côté Stripe Dashboard : endpoint webhook déclaré (URL + 7 événements + secret copié dans `STRIPE_WEBHOOK_SECRET`), nom commercial affiché (« bot »), devise(s) autorisées, redirection après paiement de chaque Payment Link.

---

## 8. Conclusion

Le code du webhook et de la livraison est **globalement sain** (signature, montant, devise, idempotence, fail-closed, révocation). Les liens de paiement sont **vivants et corrects**. Le « 0 paiement abouti » s'explique d'abord par une **chaîne de mise en service incomplète** (Worker de production non redéployé depuis le 27/10, secrets absents, endpoint webhook non prouvé déclaré, migration 0003 à confirmer), puis par l'**absence de tout chemin de récupération** pour planner/studio, aggravée par une copy commerciale qui promet un examen manuel que le code refuse d'exécuter.