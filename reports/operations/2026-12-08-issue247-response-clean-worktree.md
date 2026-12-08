# Réponse factuelle — issue #247 — recheck en worktree propre

Mission : `mission-cl-df88e74b8ad9c497-2` (2026-12-08T12:26:22Z), type `respond`.
Branche isolée : `factory/job-cl-df88e74b8ad9c497-2`.
Base : `origin/main` `2dc9f70776f3d91629da1be679315160511a32e9` (fetch du 2026-12-08).
Worktree : `C:\Users\user\AppData\Local\Temp\opencode\botwow-247-respond` (git status vide au départ).

## Périmètre

Diagnostic en lecture seule. Aucun fichier applicatif modifié, aucun secret lu, aucun binding,
checkout, prix, paiement, e-mail, POST de production, écriture D1/R2, déploiement ou merge.
Seuls ce rapport et deux entrées d'état datées (`PROJECT_STATE.md`, `BOT-WOW-CURRENT-STATE.md`) sont ajoutés, sur une branche isolée non fusionnée. `agents/locks.md` n'est pas touché : aucun verrou n'a été pris.

## Faits directement vérifiés dans ce cycle (niveau : directement vérifié)

Source `worker/index.js` au SHA `2dc9f707` (`git grep ... HEAD -- worker/index.js`) :

| Symbole | Occurrences |
|---|---:|
| `handleStripeWebhook` | 4 |
| `createStripeCheckoutSession` | 4 |
| `STRIPE_WEBHOOK_SECRET` | 2 |
| `api/stripe-webhook` | 15 |
| `checkout.session.completed` | 1 |
| `STRIPE_SECRET_KEY` | 4 |
| `api/access` | 1 |
| `api/mollie-webhook` | 0 |

`worker/index.js:444` : `CANONICAL_WEBHOOK_URL = "https://api.bot-wow.com/api/stripe-webhook"`.

Contrôles obligatoires exécutés réellement dans ce worktree propre :

| Commande | Résultat |
|---|---|
| `git diff --check` | **exit 0** (PASS) |
| `npm test` | **exit 0** (PASS — chaîne complète des suites, dernière `ASSETS IGNORE : OK`) |

Les dépendances Node ont été résolues par une junction `node_modules` locale vers le worktree
partagé, sans installer ni modifier `package.json` ni `package-lock.json`.

### Rectification des résultats annoncés dans le commentaire du 2026-12-08T12:25:08Z

Ce commentaire rapportait `git diff --check` → exit 2 et `npm test` → exit 1 « dans le worktree
partagé ». Ces échecs sont reproductibles dans ce worktree sale : marqueurs de conflit `UU`
préexistants dans `assets/app.js`, `assets/style.css` et `index.html` pour le premier, et stamps
d'assets d'un travail non fusionné pour le second. Sur une base propre (`origin/main`
`2dc9f707`), les deux mêmes commandes passent (exit 0 / exit 0). Aucun fichier n'a été modifié
pour masquer ces échecs : ils sont propres à l'état du worktree partagé, pas au code de `main`.

## Faits rapportés dans des missions antérieures (niveau : rapporté, non rejoué ici)

- Bundle Worker LIVE #60 `cbd8957e-...` (2026-12-02), annotation « code identique à
  `origin/main f604b47` » ; handlers Stripe présents. Voir
  https://github.com/aveca/bot-wow/issues/247#issuecomment-7402488722 .
- Endpoint webhook `we_1UarlCRnrMmUAHDtQ1WADfx0` `enabled` ; 31 `checkout.session.expired`,
  0 `checkout.session.completed`, 0 PaymentIntent sur la fenêtre API de 30 jours. Voir
  https://github.com/aveca/bot-wow/issues/247#issuecomment-7406076077 .
- Agrégats D1 anonymisés : 0 commande Stripe, 0 ligne `webhook_events` Stripe, 0 livraison,
  0 `payment_confirmed`, 0 `license_created`. Voir
  https://github.com/aveca/bot-wow/issues/247#issuecomment-7405646816 .
- Rapport de référence : `reports/operations/BOTWOW-STRIPE-PRODUCTION-READINESS-20261204.md`,
  PR documentaire #290 (non fusionnée).

## Non vérifié

- Journaux de livraison détaillés du Dashboard Stripe et valeurs effectives des secrets.
- Réception réelle d'un `checkout.session.completed` : la chaîne commande → licence →
  livraison → `/api/access` n'a jamais été exercée en réel.
- Aucune garantie de déploiement ni de modification de code n'est donnée ici.

## Prochaine action utile (décision propriétaire, hors de ce cycle)

Lire les tentatives de livraison de l'endpoint Stripe et corréler les event IDs avec les
agrégats applicatifs ; toute correction (secret, abonnement d'événement, redéploiement,
paiement de test) reste soumise à une autorisation explicite séparée.
