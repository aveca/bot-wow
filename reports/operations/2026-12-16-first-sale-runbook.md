# BOT-WOW — runbook de la première vente Stripe

Date : 2026-12-16 · Repo : `aveca/bot-wow` · Branche : `docs/first-sale-runbook` · Base : `origin/main` `c6867a9f`
Contact client : botwow@outlook.com · Site : https://bot-wow.com/ · API : https://api.bot-wow.com

Ce document ne modifie aucun prix, aucun Payment Link, aucun checkout, aucun webhook, aucun secret.
Il prépare le traitement de la PREMIÈRE vente réelle sans improvisation. L'outil associé
`scripts/ops/first-sale-check.mjs` est en lecture seule (uniquement des `SELECT` D1).

## 1. Où voir l'alerte

| Source | Où | Ce que ça prouve |
|---|---|---|
| E-mail admin de vente | boîte `ADMIN_EMAIL` (secret Worker `botwow-api`) — objet `BOT-WOW sale: <offre> <montant>` | le webhook a créé la commande ; la ligne `Delivery email: sent / FAILED` dit si l'e-mail client est parti (`worker/index.js` `notifyAdminOfSale`) |
| Cron de surveillance | Cloudflare, Worker `botwow-api`, cron `0 * * * *` (`wrangler.toml` `[triggers]`) → `runSalesWatch` | anomalies (`commande payée sans licence`, `licence sans livraison`, `livraisons non envoyées`) ou nouveau paiement confirmé ; dernier état dans KV `RATE_LIMIT` clé `cron:sales:last` |
| Tableau de bord D1 | `node scripts/ops/sales-reconciliation.mjs --dashboard` | ventes payées, CA, licences, livraisons envoyées/en attente/échec |
| Stripe Dashboard | Paiements / Payment Links / Webhooks → événements | la source de vérité du paiement (montant, devise, session `cs_...`) |

Un e-mail Stripe au propriétaire ne prouve pas la chaîne BOT-WOW : seule la vérification ci-dessous la prouve.
Une page `success.html` affichée n'est JAMAIS une preuve de paiement.

## 2. Vérification immédiate (une commande, lecture seule)

```bash
# dernière commande Stripe payée (cas normal : la première vente)
node scripts/ops/first-sale-check.mjs

# commande précise : orders.id (ord_...) ou identifiant Stripe (cs_... / pi_...)
node scripts/ops/first-sale-check.mjs --ref ord_cs_live_XXXXXXXXXXXX

# sortie machine (journal, ticket)
node scripts/ops/first-sale-check.mjs --json
```

Prérequis : accès `wrangler` au compte Cloudflare (comme pour `sales-reconciliation.mjs`).
La commande n'écrit rien : elle lit la base D1 `botwow-production` (tables `orders`, `licenses`,
`deliveries`, `activations`). Codes de sortie : `0` chaîne complète, `1` au moins une étape KO,
`2` erreur d'usage (référence invalide, fichier illisible, JSON invalide).

## 3. Lire le tableau

| Étape | Attendu | Signification |
|---|---|---|
| `commande` | `commande Stripe status=paid` | la ligne `orders` existe pour la référence (id `ord_cs_...` masqué) et le webhook l'a marquée payée |
| `licence` | `1 licence liee a la commande` | `licenses.order_id = orders.id` ; la clé est masquée (`BOTW-AA...DDDD`) |
| `livraison` | `marqueur de livraison envoye` | une ligne `deliveries` `kind='delivery'`, `status='sent'`, dont le corps contient `companion:<clé>` (palier) ou `automation-withheld:<clé>` (livraison retenue) |
| `devise/montant` | grille EUR ou devise ISO 4217 étrangère | montant cohérent avec les métadonnées de la commande ; en EUR, égal à la grille serveur (Planner 900 / Studio 2900 / lifetime 2000 centimes) ; une devise étrangère valide (USD, etc.) est acceptée sans taux de change |
| `activation` | information non bloquante | `activations` renseignée quand le client a utilisé sa clé ; son absence avant usage est NORMALE et n'est pas un KO |

Résultat `CHAINE COMPLETE` = ne rien faire, conserver la sortie (et la capture du tableau de bord Stripe).
`CHAINE INCOMPLETE` = suivre le cas correspondant ci-dessous, sans jamais re-payer.

## 4. Cas par cas et récupération

### A. Chaîne complète (5 étapes OK, éventuellement activation en attente)
1. Archiver la sortie de `first-sale-check` et le montant/la devise réels.
2. Vérifier une seule fois `sales-reconciliation.mjs --dashboard` : 1 commande, 1 licence, 1 livraison, 0 anomalie.
3. Suivre l'activation plus tard si le client signale un problème. Rien d'autre.

### B. Licence manquante (`licence` KO)
Cause probable : le webhook a échoué ou a été interrompu avant la création de la licence.
Récupération autorisée :
1. Stripe Dashboard → Développeurs → Webhooks (ou Événements) → événement `checkout.session.completed` de la session → **Resend** (rejeu du même événement).
2. Le Worker est idempotent : `webhook_events` (clé `payment:<session>`) bloque le doublon puis `resumeFulfillment` reprend la livraison sans recréer la commande (`worker/index.js`).
3. Relancer `node scripts/ops/first-sale-check.mjs --ref <id>`.

### C. E-mail échoué (`livraison` KO : `status=pending` ou marqueur absent)
Cause probable : panne Resend ou secret `RESEND_API_KEY` absent au moment de l'envoi ; la livraison est consignée en base pour rejeu.
Récupération autorisée, selon le format de licence :
1. **Palier Planner/Studio (`companion:<clé>`)** : rejouer le webhook (même geste qu'en B). `sendCompanionEmail2` ne renvoie que si aucun envoi réussi n'existe déjà. Les routes `/api/resend` et admin exigent un jeton de téléchargement, absent pour ces commandes.
2. **Ancien format ZIP (lien de téléchargement)** :
   - client : `POST https://api.bot-wow.com/api/resend` avec `{"email":"<e-mail client>"}` (réponse neutre, jamais d'existence révélée) ;
   - admin : `POST https://api.bot-wow.com/api/admin/licenses/resend` avec `{"id":<id licence>}` et le cookie/JWT admin (`ADMIN_ROUTES`, `worker/index.js`).
3. Refaire `first-sale-check` : `livraison` doit passer à `OK` (`envoye`).

Exemple admin (PowerShell, jeton jamais collé en clair) :

```powershell
# 1) Se connecter : le cookie admin_token (JWT 24 h) est conserve dans $admin
Invoke-RestMethod -Method Post -Uri 'https://api.bot-wow.com/api/admin/login' `
  -ContentType 'application/json' -SessionVariable admin `
  -Body (@{ email = $env:BOTWOW_ADMIN_EMAIL; password = (Read-Host -AsSecureString | ConvertFrom-SecureString -AsPlainText) } | ConvertTo-Json)

# 2) Renvoyer la livraison de la licence cible (id numerique vu dans /api/admin/licenses)
Invoke-RestMethod -Method Post -Uri 'https://api.bot-wow.com/api/admin/licenses/resend' `
  -ContentType 'application/json' -WebSession $admin `
  -Body (@{ id = '<id licence>' } | ConvertTo-Json)
```

> `ConvertFrom-SecureString -AsPlainText` exige PowerShell 7 (ou une conversion explicite en 5.1) : adapter au poste. Le corps attendu est `{"id": <id licence>}` et l'authentification est le JWT admin `role=admin` (`verifyAdminAuth`).

### D. Devise étrangère (ex. USD)
Le webhook accepte une devise ISO 4217 étrangère si l'offre est prouvée par un Payment Link connu, la session payée et le montant > 0 (`worker/index.js`, `foreignCurrencyAccepted`). La mesure de conversion laisse `value_eur` NULL hors EUR : aucune conversion n'est faite.
1. Noter la devise et le montant réels affichés dans `orders` (ex. `USD 1000`).
2. Ne PAS convertir à la main, ne PAS modifier le prix ni le Payment Link.
3. Si un doute existe sur l'offre ou le montant, remonter au propriétaire avant toute action.

### E. Activation absente
Normal avant que le client n'active sa clé (`/api/activate`, page `companion.html`). Relancer la vérification plus tard ;
ne jamais forcer une ligne `activations` à la main.

## 5. Rollback / arrêt d'urgence

- Cette livraison ne touche à rien en production : le script est en lecture seule et le rapport est documentaire.
  Rollback = `git revert` du commit de cette branche ; aucun effet en production à annuler.
- Si une action de récupération est mal engagée : STOP, ne pas enchaîner une seconde action, consigner l'heure,
  l'identifiant masqué et la réponse HTTP, puis remonter au propriétaire.
- Le remboursement Stripe (seule action financière) appartient au propriétaire dans le Dashboard Stripe, jamais à l'agent.

## 6. À ne jamais faire

- **Re-payer** ou rouvrir un checkout pour « tester » la chaîne.
- **Rejouer un paiement** : rejouer le WEBHOOK (même événement Stripe) est permis et idempotent ; recréer ou re-facturer un paiement ne l'est pas.
- **Modifier le webhook** (URL, secret de signature, événements) pendant un incident.
- Écrire en D1 (`UPDATE`/`INSERT`/`DELETE`), supprimer une commande, une licence ou une livraison.
- Forcer un renvoi d'e-mail sans preuve de l'échec (`force:true` contourne l'anti-doublon).
- Modifier les prix, les Payment Links, les métadonnées de commande ou la devise.
- Lire ou afficher un secret (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `ADMIN_JWT_SECRET`…).
- Merger ou déployer sans autorisation explicite du propriétaire.

## 7. Fichiers et identifiants (masqués)

| Élément | Référence |
|---|---|
| Outil de vérification | `scripts/ops/first-sale-check.mjs` |
| Tests hors ligne | `tests/first-sale-check.test.mjs` (aucun réseau) |
| Réconciliation générale | `scripts/ops/sales-reconciliation.mjs` |
| Webhook Stripe | `worker/index.js` `handleStripeWebhook`, `fulfillOrder`, `resumeFulfillment` |
| Livraison e-mail | `worker/index.js` `sendCompanionEmail2` (marqueur `companion:` / `automation-withheld:`) |
| Renvoi client / admin | `worker/index.js` `handleResend` (`POST /api/resend`), `ADMIN_ROUTES` + `handleResendLicense` (`POST /api/admin/licenses/resend`) |
| Surveillance cron | `worker/index.js` `runSalesWatch` / `collectSalesWatch` ; `wrangler.toml` `crons = ["0 * * * *"]` |
| Schéma D1 | `migrations/production/0002_botwow_licenses.sql`, `0003_botwow_payment_integrity.sql`, `0004_reconcile_order_ids.sql` |
| Bases D1 | `botwow-production` (commandes), `botwow-analytics` (télémétrie, sans e-mail ni licence) |
| Exemples d'identifiants | commande `ord_cs_live_...` masquée, licence `BOTW-AA...DDDD`, e-mail `bu***@exemple.com`, JWT admin masqué |

## 8. Fiche d'incident (à remplir le jour J)

```text
Date/heure (UTC) :
Référence commande (masquée) :
Offre / montant / devise :
commande      : OK / KO
licence       : OK / KO
livraison     : OK / KO (status)
devise/montant: OK / KO
activation    : OK / en attente
Action entreprise (webhook rejoué ? /api/resend ? admin ?) :
Résultat après action :
Preuve (sortie first-sale-check) :
```

## 9. Statut de preuve de ce document

- **DOCUMENTÉ** : procédure et chemins ci-dessus, relus contre `origin/main` `c6867a9f`.
- **TESTÉ (local)** : `node tests/first-sale-check.test.mjs` (fixtures : chaîne complète, licence manquante, livraison non envoyée, activation absente, devise USD, JSON invalide, codes CLI 0/1/2).
- **VÉRIFIÉ (lecture seule)** : `node scripts/ops/first-sale-check.mjs` a interrogé la base `botwow-production` le 2026-12-16 : aucune commande Stripe payée à ce jour, exit 1 attendu. Aucune écriture.
- **NON VÉRIFIÉ** : le cas d'une vraie vente (il n'y en a pas encore) et les options de session PowerShell de l'exemple admin.
- **DÉPLOYÉ / LIVE** : sans objet pour ce document ; aucune page, aucun Worker, aucun prix modifié.
