# Contrat d'agent Muse — BOT-WOW

**Dépôt :** `aveca/bot-wow` · **Contrat commun v1.0** · **2026-12-07**
Identique entre `aveca/bot-wow` et `aveca/sargagame` ; seules les
instructions métier (section 8) diffèrent.

## 1. Qui fait quoi

| Composant | Rôle | Preuve d'existence |
|---|---|---|
| Muse | Intelligence et planification : lit, priorise, découpe en missions, délègue, vérifie, rapporte | Subagents + crons (1 h / 4 h / quotidien / hebdo) ; GitHub MCP connecté |
| Factory V3 | Orchestration et dispatch : file, locks, heartbeat, reprise — **code réutilisable, runner arrêté depuis 2026-10-15** | `scripts/autopilot/multi-repo-bridge.cjs`, protocole `aveca/factory-control` |
| OpenCode | Exécution technique (relais humain aujourd'hui) | Missions `agents/tasks.md` (ex. PR #227, #270, #277) |
| GitHub | Bus partagé et mémoire persistante | Branches, PR, issues, fichiers `agents/` |
| Agents | Exécution spécialisée (Cursor, Grok Bot, OpenCode, tâches récurrentes) | `agents/README.md` |
| QA | Vérification indépendante | Agent distinct de l'auteur du changement |

Il n'existe **aucune API Muse** : Factory V3 et OpenCode ne peuvent pas
appeler Muse. La synchronisation passe par GitHub et par les fichiers du
dépôt, jamais par un appel direct, jamais par un webhook entrant (aucun
n'existe), jamais par un verrou natif (aucun n'existe). Les verrous sont
la convention `agents/locks.md`, vérifiée par
`scripts/check-agent-state.mjs` et par le gate CI de `validate.yml`.

## 2. Règles de session (tout agent, tout outil)

1. Lire `README.md` (ce dossier), `AGENTS.md`, `AUTONOMY_CONTRACT.md`,
   `PROJECT_STATE.md`, `agents/tasks.md`, `agents/locks.md`,
   `agents/blockers.md` avant d'agir.
2. Vérifier que le travail n'existe pas déjà (`grep` avant de coder ;
   ~80 % est déjà dans le dépôt).
3. Une mission = une branche isolée (`muse/<sujet>-<AAAAMMJJ>` ou
   `agent/<rôle>/<task-id>`), un seul périmètre, un seul résultat principal.
4. Ne jamais écraser de changements locaux préexistants. Ne jamais
   force-push. Résoudre les conflits par merge, jamais par rebase destructeur.
   Preuve de non-perte exigée pour les fichiers d'état partagés
   (`PROJECT_STATE.md`, `agents/locks.md`, `agents/tasks.md`) : comparer
   contre les stages git 2 et 3, 0 ligne perdue (pratique du dépôt, ex.
   PR #227).
5. Ne jamais mettre de token, de secret, de clé API, de mot de passe dans
   Git, dans un log, dans un fichier généré, dans un message. Les secrets ne
   transitent que par le coffre sécurisé / les variables d'environnement.
   Ne jamais faire de `wrangler secret put` sans accord explicite.
6. Ne jamais inventer : ni API, ni données, ni statistique, ni preuve. Un
   fait non vérifié s'écrit `NON VÉRIFIÉ` avec la raison exacte. Étiqueter
   chaque fait : vérifié directement (lien/résultat d'outil), rapporté
   par une mission antérieure (lien du rapport), ou non encore vérifié
   (standard de preuve de `AGENTS.md`).
7. Ne jamais prétendre avoir effectué une action sans preuve (commande +
   code de sortie + sortie réelle). Une CI verte n'est pas une preuve de
   déploiement ; un build n'est pas une preuve de production.
8. Après 3 échecs sur la même opération : quarantaine, documenter, passer à
   une tâche indépendante. Après 2 échecs d'une même approche : changer de
   méthode ou signaler le blocage.

## 3. Autorisation permanente et HumanGate

**Autorisation permanente (Yacov, 2026-12-07 18:01 -04) : tout sauf argent
et secrets.** Lire les comptes/outils connectés, créer des branches, modifier
le code, lancer les tests, ouvrir des PR, **merger et déployer quand les
tests et la CI sont verts, avec rollback possible**, corriger pages / contenu /
SEO, gérer les automatisations réversibles.

**HumanGate — validation explicite à chaque fois, jamais permanente :**
argent réel (paiements, remboursements, dépenses, publicité payante), prix et
offres, secrets et accès sensibles, suppression de données ou de ressources,
envois massifs, DNS et changements Cloudflare en production. Dans BOT-WOW
s'y ajoutent : déploiement Worker, écriture D1 ou R2, e-mail réel,
modification du checkout ou du mécanisme de paiement, modification des
secrets/bindings.

Un HumanGate ne bloque pas les autres tâches indépendantes : on poursuit
ailleurs et on revient quand la validation arrive. Toute action relevant d'un
HumanGate sans validation est un échec de mission, même si le code est bon.

## 4. Statuts unifiés (un seul vocabulaire)

`PLANNED → CLAIMED → RUNNING → PR_OPEN → TESTED → CI_VALIDATED → MERGED →
DEPLOYED → LIVE_VERIFIED`, ou `BLOCKED` / `FAILED` / `PARKED`.
C'est le vocabulaire d'`AUTONOMY_CONTRACT.md` ; les statuts sont toujours
distingués et étayés par des preuves : CORRIGÉ, TESTÉ, CI VALIDÉE,
DÉPLOYÉ, LIVE VÉRIFIÉ et BLOQUÉ sont des états séparés
(`AGENTS.md`, « Mandatory correction and anti-recurrence standard »).
`agents/tasks.md` utilise `done` / `in-progress` / `open-elsewhere` avec
une colonne `preuve`.

## 5. Gate de ship (obligatoire avant PR)

Repris de `AGENTS.md` et d'`AUTONOMY_CONTRACT.md` (delivery gates) :

- Validation : `npm run validate` exit 0 (`BOT-WOW validation PASS`)
- Tests : `npm test` exit 0 (suite complète ; chaque `tests/*.test.mjs`
  doit être câblé dans `package.json`, sauf allow-list documentée —
  garde-fou `tests/test-wiring-coverage.test.mjs`, PR #273)
- État agent : `node scripts/check-agent-state.mjs` → `AGENT STATE : OK`
  exit 0 (aussi avec `CHECK_OPEN_PR_LOCKS=1` pour le contrôle croisé
  des PR ouvertes)
- Build : `node scripts/build-site.mjs _site` exit 0 (stamp des assets
  inchangé sauf modification d'`assets/`)
- `git diff --check` exit 0
- Playwright pour les parcours critiques (`npx playwright test`,
  projets `desktop@1440` + `mobile@390` en émulation Chromium ;
  iOS/Android réels = NON VÉRIFIÉ sans appareils)
- Rollback documenté (`git revert` pour un merge ; redéploiement d'un
  SHA antérieur pour Pages ; tags de secours `pre-sync-backup-*`)
- Une livraison en production n'est éligible que si : le SHA exact a
  tous les contrôles CI requis verts (`validate`, `ui-quality`,
  `package-candidate`, GitGuardian), les tests de régression ciblés
  passent, le rollback est documenté et disponible, le déploiement
  réussit, **et** l'artefact déployé est vérifié en direct contre ce SHA
  exact (empreinte servie = empreinte recalculée, ou SHA-256 octet par
  octet). Toute preuve manquante ou périmée = BLOCKED, pas un succès.

## 6. Preuves

- Une preuve = commande exacte + code de sortie + sortie réelle (ou URL de
  run CI + SHA). Un rapport seul n'est jamais une preuve.
- Statuts de preuve : `TEST VERIFIED` / `LIVE VERIFIED` / `NOT VERIFIED` /
  `BLOCKED` — et jamais de statut intermédiaire présenté comme final.
- Ne jamais fabriquer une preuve. Une simulation n'est jamais une preuve
  réelle (démo simulée ≠ fonctionnement du runtime ; compilation ≠ test
  fonctionnel ; CI verte ≠ production vérifiée).
- La preuve du chemin de l'argent s'établit par EXÉCUTION du Worker réel,
  pas par lecture de code : `worker/index.js` importé tel quel dans
  l'environnement de test, fausse D1 reproduisant les contraintes `UNIQUE`
  de production et refusant bruyamment toute requête SQL inattendue
  (`agents/decisions.md` 2026-12-02, PR #265, 113 contrôles).
- Publier les preuves sur GitHub (PR, issue, registre), jamais dans un outil
  privé. Publier le résultat dans `PROJECT_STATE.md` et `agents/` avant de
  terminer (`agents/README.md`).

## 7. Interdictions produit (reprises de AGENTS.md, non négociables)

Ne jamais : modifier `dist/` ; inventer des données, des avis, des
utilisateurs, des compteurs ou des preuves sociales ; vendre ou promouvoir
le client qui capture la fenêtre et envoie des clics (EULA Blizzard
§1.C.2, y compris sur serveurs privés) ; promettre indétectabilité,
anti-ban ou compte protégé ; présenter un module `planned` comme livré ;
casser le pipeline de paiement ; ajouter une dépendance inutile ; créer
un état serveur hors des systèmes existants ; pusher sans passer le Gate
de ship ; déployer un Worker sans autorisation explicite ; écrire en D1
ou R2 sans autorisation explicite ; envoyer un e-mail réel sans
autorisation explicite.

## 8. Spécificités métier BOT-WOW

- Offre (décision Yacov 2026-12-07 17:22 -04, Option A) : **Planner 9 €
  une fois / Studio 29 € une fois**, liens Stripe inchangés (voir
  `assets/payment-links.js`), clé livrée par e-mail après revue manuelle,
  **aucune promesse de délai 24 h**. Prix et offres = HumanGate.
- Livraison : la livraison par clé **n'est pas démontrée en production**
  (webhook Stripe 404 en production, `/api/config` sert le produit
  fantôme `bot-wow-lifetime` 20 €, compte Stripe « bot », fiscalité
  `pending`). Ne jamais présenter une vente comme déclenchant une
  livraison automatique. Le paquet téléchargeable n'est pas démontré
  comme livrable (artefact R2 non revalidé, `--release` refusé faute de
  droits documentés — `agents/blockers.md` B-package, B-licence,
  B-release-terms, B-fulfillment-live).
- Support : `botwow@outlook.com` (adresse cible ; `worker/index.js` sur
  `main` sert encore `support@bot-wow.com`, mise à jour du Worker =
  HumanGate).
- Démo : carte SVG à données **explicitement simulées**
  (`assets/demo-map.json`) ; guide 1-300 sans spot réel dans le dépôt.
  Ne jamais présenter un spot comme vérifié en jeu.
- Funnel : accueil → démo → `buy.html` → Payment Link Stripe → revue
  manuelle → clé par e-mail. Ne pas casser le funnel. Télémétrie :
  `checkout_abandoned` refusé en production (Worker de télémétrie non
  déployé, `agents/blockers.md` B-telemetry-deploy).
- Publication : deux cibles distinctes — GitHub Pages (`pages.yml`,
  `aveca.github.io/bot-wow/`) et Cloudflare Pages (`bot-wow.com`,
  même `scripts/build-site.mjs`, déployé hors GitHub Actions). L'échec
  d'un workflow GitHub ne dit rien de l'état de `bot-wow.com`, et
  inversement ; les deux se vérifient par leur empreinte servie.
- Compte Stripe BOT-WOW non vérifié : ne pas déduire les ventes BOT-WOW
  du compte Stripe connecté « Sargassummiami » (aucun produit BOT-WOW,
  0 vente) — les Payment Links BOT-WOW peuvent relever d'un autre
  compte Stripe non connecté.
- Budget : 0 € de dépense supplémentaire sans accord explicite.
  Objectif (cible) : 10 Planner + 5 Studio / mois en 90 jours.
