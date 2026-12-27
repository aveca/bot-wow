# Plan de publication — Worker `botwow-telemetry` (événement `demo_quest`)

**Date : 2026-12-20 · Cycle S2 du plan CEO (Équipe 4, Conversion & upsell)**
**Statut : PRÉPARÉ, NON DÉPLOYÉ — gate humain (déploiement Worker).**

## Diagnostic prouvé

Baseline : `/api/track` 400 ×3 pendant le parcours mobile du 2026-12-19.

Sondes marquées `test:true, ref:"s2probe20261220"` le 2026-12-20 sur
`https://bot-wow.com/api/track` (mécanisme de test du repo, lignes
marquées test en D1, aucune donnée personnelle) :

| Événement | Réponse live |
|---|---|
| page_view, checkout_abandoned, demo_cta_view, demo_cta_click, payment_return, paywall_blocked, plan_selected, offer_view, cta_click | 202 `{"ok":true,"stored":true}` |
| **demo_quest** (step cast) | **400 `invalid_event`** |

Cause : `demo_quest` a été ajouté côté client (`assets/demo.js`) et dans
`EVENT_SPEC` (`telemetry-worker/index.js`) le 2026-12-16 (commit
`a91bf398`), mais le Worker `botwow-telemetry` en production est
antérieur à cette date (il accepte `paywall_blocked` du 2026-12-14, pas
`demo_quest` du 2026-12-16). Les 3 réponses 400 du parcours mobile
correspondent aux quêtes de démo débloquées pendant le parcours. Le code
du repo est correct et complet ; seule la publication du Worker manque.
Aucun événement faux n'a été stocké : les rejets ne créent aucune ligne.

Garde-fou anti-récurrence côté code :
`tests/telemetry-client-spec-contract.test.mjs` (câblé dans `npm test`
et `npm run test:telemetry`) — tout événement émis par le client doit
exister dans `EVENT_SPEC` et son payload canonique doit être accepté par
`validateEvent`. Il ne prouve pas le déploiement.

Note : l'en-tête d'`assets/analytics.js` affirme encore que
`checkout_abandoned` est rejeté en production — faux depuis le
déploiement du 2026-12-10 (sonde 202 le 2026-12-20). Correction du
commentaire reportée : elle impose un restamp des assets (~106
fichiers) pour un commentaire, hors périmètre S2.

## Gate

Le déploiement d'un Worker est un gate humain : `AGENTS.md` règle 5
(« Do not deploy the Worker without evidence of a specific defect and
explicit user authorization ») et section Gouvernance (l'autorisation
permanente couvre Pages, pas Workers). Le défaut spécifique est prouvé
ci-dessus ; il ne manque que l'autorisation explicite du fondateur pour
publier `botwow-telemetry` depuis `main`.

## Publication (après autorisation explicite)

```sh
# Depuis un checkout propre de main à jour :
npx wrangler deploy -c telemetry-worker/wrangler.toml
```

- Aucun secret, binding, prix, checkout ou webhook touché : le dossier
  `telemetry-worker/` ne contient que `index.js` + `wrangler.toml`,
  aucune référence financière hors commentaires.
- Noter la version déployée retournée par wrangler et la version
  précédente (rollback : `npx wrangler rollback <version-précédente>
  -c telemetry-worker/wrangler.toml`).

## Vérification post-déploiement (critères de succès)

1. Sonde marquée test `demo_quest` (step cast, `test:true`) →
   **202** (avant : 400). Même sonde `page_view` → 202 (non-régression).
2. `GET /api/track` → 405 `method_not_allowed` (contrat inchangé).
3. Parcours démo réel : débloquer une quête → événement `demo_quest`
   reçu une seule fois, 0 réponse 400 dans la console réseau.

## Métrique J+7

Événements `demo_quest` valides stockés en D1 sur 7 jours (baseline :
0 stocké, 100 % rejetés 400 depuis le 2026-12-16) et taux
demo_open → demo_quest → demo_cta_click mesurable pour la première
fois. Si le trafic est trop faible pour conclure, le dire.
