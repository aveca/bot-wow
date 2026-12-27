# 2026-12-08 — Contrat d'activation Companion `/api/access` (issue #247, PR #317)

**MISSION_ID :** `BOTWOW-GROWTH-CONTINUOUS-20261208`
**REPOSITORY :** `aveca/bot-wow`
**BRANCH :** `fix/companion-access-contract-20261208`
**BASE_SHA :** `a99e852ea47c1459d82524cd68b0c9e329c459a1` (`origin/main`)
**PR :** https://github.com/aveca/bot-wow/pull/317
**ISSUE :** #247 (commentaire de correction : issuecomment-7528893332)

## Problème observé (et corrigé dans le diagnostic)

Le rapport du 2026-12-08 annonçait « `/api/access` retourne 404 » comme blocage P1. La sonde était un **GET**, alors que la route n'accepte que **POST** : un GET retombe légitimement en 404. Ce n'était pas une panne.

## Preuve (sondes réelles, lecture seule, aucune clé réelle)

| Requête | Réponse |
|---|---|
| `POST /api/access` corps non JSON | `400 {"ok":false,"error":"invalid_json"}` |
| `POST /api/access` clé synthétique inconnue | `404 {"ok":false,"error":"invalid_key"}` (la requête D1 s'exécute) |
| `POST /api/access` clé vide | `400 {"ok":false,"error":"missing_key"}` |
| `GET /api/access` | `404` (contrat de méthode) |
| `OPTIONS /api/access` | `204` + `Access-Control-Allow-Origin: https://bot-wow.com` |
| `POST /api/stripe-webhook` sans signature | `400 Bad Request` (route présente, rejet fail-closed) |

## Drift réel du Worker (distinct, non corrigé ici)

`wrangler deployments list --name botwow-api` : dernier déploiement **`cbd8957e-8147-449c-86ff-392643d72332`** le **2026-12-02T21:24:42Z**, source `main f604b47` → **6 jours en retard** sur `a99e852`. Conséquence mesurée : `/api/config` sert `product: bot-wow-lifetime`, `priceEur: 20`, `contactEmail: support@bot-wow.com`, `offers[].url: null`, alors que `worker/index.js` de `main` sert `bot-wow-planner-studio`, 9 € et `CONTACT_EMAIL`. **Correctif = déploiement Worker, human gate** ; aucun déploiement effectué.

## Amélioration unique livrée

`tests/companion-access-contract.test.mjs`, câblé dans `npm test` : importe `worker/index.js` **tel quel** (méthode de `stripe-webhook-proof`) avec une D1 simulée qui refuse toute requête SQL inattendue, et verrouille :

- A1–A3 : clé planner/studio valide → `200 {ok:true,tier}` ;
- A4–A5 : clé inconnue ou révoquée → `404 invalid_key`, aucun accès ;
- A6–A7 : clé vide / corps non JSON → `400` ;
- A8 : quota dépassé → `429 rate_limited` ;
- A9 : GET → `404` **attendu** (le faux blocage ne peut plus être relu comme une panne) ;
- A10–A11 : OPTIONS `204` + CORS limité à `bot-wow.com` ;
- B1–B4 : `companion.html` appelle exactement `https://api.bot-wow.com/api/access` en POST `{key}`, et `wrangler.toml` expose `api.bot-wow.com` sur `botwow-api`.

## Non-vacuité (mutation réellement exécutée)

Route `POST /api/access` désactivée dans une copie de travail → **7 échecs** (`A1,A2,A3,A4,A6,A7,A8`) ; restaurée → `CONTRAT API/ACCESS : OK`. `worker/index.js` inchangé (`git status` propre).

## Tests réellement exécutés

| Commande | Résultat |
|---|---|
| `node tests/companion-access-contract.test.mjs` | OK |
| `npm test` (suite complète, test inclus) | exit 0 |
| `npm run validate` | exit 0 (`BOT-WOW validation PASS`) |

## Statuts séparés

- CORRIGÉ : oui (diagnostic corrigé publiquement ; contrat verrouillé).
- TESTÉ : oui.
- CI : à valider sur le HEAD final de #317.
- MERGE : non (agent) · DEPLOY : non · LIVE : non (aucun changement de production).
- Drift `/api/config` : **NON CORRIGÉ** (human gate de déploiement Worker).

## Risques et rollback

Test uniquement ; aucun runtime modifié. Rollback = revert du commit unique.

## Prochaine action unique

Mettre à jour le Worker de production depuis `main` (human gate) pour aligner `/api/config`, puis vérifier `/api/config` et le chemin achat → clé → `/api/access` sur le domaine réel.
