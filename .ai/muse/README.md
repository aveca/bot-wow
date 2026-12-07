# Muse — couche d'intelligence et de coordination partagée

**Dépôt :** `aveca/bot-wow` · **Version du contrat :** 1.0 · **Date :** 2026-12-07
**Mission d'origine :** `MUSE-REPO-INTEGRATION-20261207`
**Statut :** actif, en validation locale (branche `muse/integration-contract-20261207`)
**Miroir :** contrat identique dans `aveca/sargagame`, `.ai/muse/` (même
branche, base `15156cd`) — seule la section métier diffère.

## Ce que ce dossier est — et n'est pas

`.ai/muse/` est le **contrat commun** qui permet à Muse AI d'être une couche
d'intelligence et de coordination réutilisable entre `aveca/bot-wow` et
`aveca/sargagame`. Il ne duplique pas les systèmes existants : il les pointe
et les unifie. L'état vivant reste là où il est déjà :

| Sujet | Source de vérité | Ne pas dupliquer |
|---|---|---|
| État partagé daté, preuves, prochaine action | `PROJECT_STATE.md` | — |
| Backlog, décisions, bloqueurs, déploiements, résultats de tests | `agents/tasks.md`, `agents/decisions.md`, `agents/blockers.md`, `agents/deployments.md`, `agents/test-results.md` | — |
| Verrous exclusifs | `agents/locks.md` (voir `locks.md`) | — |
| Doctrine d'exécution | `AGENTS.md` + `AUTONOMY_CONTRACT.md` | — |
| Vérité commerciale | `PRODUCT.md` (voir avertissement § Spécificités métier) | — |
| Pont Factory V3 multi-dépôt | `scripts/autopilot/multi-repo-bridge.cjs` | — |
| Système de verrous (règles + gate CI) | `scripts/agent-lock-gate.mjs`, `scripts/check-agent-state.mjs`, `tests/agent-state-locks.test.mjs` | — |

Il n'y a **pas** de `CLAUDE.md` dans ce dépôt (contrairement à Sargagame) :
la doctrine tient dans `AGENTS.md` et `AUTONOMY_CONTRACT.md`. Il n'y a pas
non plus de registre de mission (`docs/mission-registry/`) ni de delivery
ledger comme dans Sargagame : une mission BOT-WOW se consigne dans
`agents/tasks.md` et son rapport dans `reports/operations/<date>-<sujet>.md`.

## Architecture réelle (vérifiée 2026-12-07, ne pas inventer autre chose)

- **Muse = intelligence et planification.** Elle lit les deux dépôts (GitHub
  MCP), délègue à des sous-agents spécialisés, surveille par crons
  (1 h / 4 h / quotidien / hebdomadaire), et tient sa mémoire
  (`MEMORY.md`, `memory/`). Il n'existe **aucune API ni SDK Muse-agent** :
  Factory V3 et OpenCode **ne peuvent pas appeler Muse**. Il n'y a **aucun
  webhook entrant** : un push/PR/CI ne réveille pas Muse, il est vu au
  prochain cron ou par une lecture explicite. Il n'y a **aucun verrou natif**
  Muse : les verrous sont cette convention de dépôt (`agents/locks.md`,
  vérifiée par `scripts/check-agent-state.mjs` et par le gate CI du
  workflow `validate.yml`).
- **GitHub = bus partagé et mémoire persistante.** Branches, PR, issues,
  fichiers `agents/` : c'est par là que Muse, Factory V3 et OpenCode se
  parlent.
- **Factory V3 = orchestration et dispatch — code réutilisable, runner mort.**
  Audit du 2026-12-07 (`~/workspace/audit-factory-v3-opencode-2026-12-07.md`) :
  le runtime vivait sur un PC Windows local, arrêté depuis le 2026-10-15,
  source non reproductible (issue #7 sur `aveca/factory-v3`). Réutilisables :
  le pont multi-dépôt `scripts/autopilot/multi-repo-bridge.cjs` (allowlist
  fermée `aveca/bot-wow` + `aveca/sargagame`, Sargagame en lecture seule,
  `humanGate`/`moneyPath` jamais exécutés automatiquement, publication de
  statuts **désactivée en permanence** dans BOT-WOW) et le protocole
  d'issues de `aveca/factory-control`. Ne pas réactiver l'autopilote local
  ni le cloud-runner (neutralisé 2026-10-15) sans une décision explicite et
  une preuve d'un cycle complet.
- **OpenCode = exécution technique**, via relais humain aujourd'hui. Aucune
  session persistante / checkpoint prouvé dans ce dépôt.
- **Agents = exécution spécialisée** (Cursor, Grok Bot, OpenCode, tâches
  récurrentes ; voir `agents/README.md`).
- **QA = vérification indépendante** (revue par un agent qui n'a pas écrit
  le changement ; voir `coordination.md`).

## Règle d'autorité (tranchée par Yacov, 2026-12-07 18:01 -04)

**Autorisation permanente : tout sauf argent et secrets.** Sont autorisés en
permanence : lire les comptes/outils connectés, créer des branches, modifier
le code, lancer les tests, ouvrir des PR, **merger et déployer quand les
tests et la CI sont verts, avec rollback possible**, corriger pages / contenu /
SEO, gérer les automatisations réversibles.

**HumanGate — jamais autorisés en permanence, validation à chaque fois :**
argent réel (paiements, remboursements, dépenses, publicité payante), prix et
offres, secrets et accès sensibles, suppression de données ou de ressources,
envois massifs, DNS et changements Cloudflare en production. Dans BOT-WOW
s'y ajoutent, par les règles du dépôt : déploiement Worker, écriture D1 ou
R2, e-mail réel, modification du checkout ou du mécanisme de paiement
(`agents/README.md`, `AGENTS.md`).

Cette autorisation **remplace** l'interdiction de merge/deploy qui figurait
dans les consignes initiales de la mission. Elle tranche, côté utilisateur,
la contradiction historique du dépôt sur l'auto-merge, **qui n'est pas
résolue dans les fichiers** (voir § Contradictions connues ci-dessous).
En cas de conflit entre ce contrat et `AGENTS.md` / `AUTONOMY_CONTRACT.md`
sur le merge/deploy, **cette autorisation du 2026-12-07 18:01 -04 prime
pour le travail de Muse**, et le conflit doit être signalé, jamais masqué.

## Contradictions connues (à signaler, pas à deviner)

1. **Merge/déploiement — `AGENTS.md` se contredit.** La section
   « Gouvernance » (à partir de L27, décision propriétaire du 2026-12-03)
   autorise l'agent à créer, fusionner des PR et déployer quand les
   contrôles sont verts sur le SHA exact ; la section « Efficacité et
   sécurité » (L125) interdit « merge sur branche par défaut ou déploiement
   de production sans autorisation explicite », et la règle 5 des
   « Session-resumption rules » exigeait une autorisation explicite pour
   tout déploiement Worker/Pages. La section Gouvernance prétend restreindre
   ces clauses au seul périmètre financier ou sensible, mais le texte de
   L125 ne porte pas cette restriction. **Alignement de `AGENTS.md` restant
   à faire** (voir § Reste à faire).
2. **Gouvernance vs `AUTONOMY_CONTRACT.md`.** Le contrat canonique
   (v1.0, 2026-11-25) n'autorise merge/deploy que « là où la politique de
   livraison du dépôt le permet explicitement et où chaque gate lié au SHA
   passe », et sa résolution de conflits place ce contrat au-dessus de
   `AGENTS.md` (« une instruction de niveau inférieur ne peut pas étendre
   les permissions »). `AGENTS.md` § Gouvernance, plus permissif, ne peut
   donc pas à lui seul étendre les droits : c'est l'autorisation
   permanente de Yacov du 2026-12-07 18:01 -04, extérieure aux deux
   fichiers, qui tranche pour le travail de Muse.
3. **`FACTORY.md` obsolète.** L18 (et L74-75) décrit encore une « lifetime
   licence (€20) » comme offre vendue. Cette offre n'existe plus : le
   produit fantôme `bot-wow-lifetime` 20 € servi par `/api/config` n'est
   appelé par aucune page, et l'offre décidée est Planner 9 € / Studio
   29 €. `FACTORY.md` (2026-10-22) ne doit pas être utilisé comme vérité
   commerciale.
4. **`agents/decisions.md` — lignes périmées marquées « tenue ».**
   - 2026-11-06 « Ne pas rouvrir le CTA ni le checkout » : contredite par
     la vente Planner/Studio (PR #200 fusionnée, puis décision
     propriétaire du 2026-12-07).
   - 2026-11-13 « le site ne propose qu'une liste d'attente », statut
     « tenue sur la branche …, pas encore en production » : contredite
     par PR #200 (`ca9e08c`, Planner et Studio en vente) et par la
     décision du 2026-12-07.
   - 2026-11-04 « ONE CORE OFFER : un seul prix historique 20 EUR » :
     prix historique toujours présent dans `PRICE_TABLE` et `/api/config`,
     ce n'est pas une offre ouverte.
   Ces lignes décrivent l'état à leur date, pas l'état actuel : ne pas
   les citer comme règles en vigueur.
5. **`PRODUCT.md` périmé (2026-11-13).** Il affirme « aucune offre
   payante » et « release commercial du logiciel : toujours bloqué ».
   La décision propriétaire du 2026-12-07 (Option A : vendre Planner
   9 € / Studio 29 €, clé par e-mail après revue manuelle) l'a remplacé.
   `PRODUCT.md` reste la vérité commerciale **de référence** mais doit
   être mis à jour par le travail d'alignement en cours (branche
   `align/offer-planner-9-studio-29-20261207`, non mergée au 2026-12-07) ;
   en attendant, la décision du 2026-12-07 prime.

## Fichiers du contrat

| Fichier | Contenu |
|---|---|
| `README.md` | Ce fichier : architecture, autorité, carte des systèmes, contradictions |
| `agent-contract.md` | Contrat d'agent : rôles, règles de session, statuts, gates, preuves |
| `mission-template.md` | Template de mission (champs obligatoires + bloc machine + rapport) |
| `coordination.md` | Travail parallèle, propriété des fichiers, conflits, QA, reprise |
| `locks.md` | Registre des verrous : pointeur vers `agents/locks.md` + procédure |

## Spécificités métier BOT-WOW (ce dépôt uniquement)

Site statique (HTML/CSS/JS vanilla, sans framework), `bot-wow.com`
(Cloudflare Pages + GitHub Pages), Worker `api.bot-wow.com` (paiement,
licences, télémétrie — déploiement manuel, jamais via CI, HumanGate).

Offre décidée par Yacov le 2026-12-07 17:22 -04 (Option A) : **Planner
9 € une fois / Studio 29 € une fois**, liens Stripe inchangés, **clé
livrée par e-mail après revue manuelle, aucune promesse de délai 24 h**.
La livraison par clé **n'est pas démontrée en production** :
`POST /api/stripe-webhook` répond 404, `/api/config` sert le produit
fantôme `bot-wow-lifetime` 20 € avec `offers[].url = null`, et le compte
Stripe s'affiche sous le nom « bot » avec fiscalité `pending`
(`agents/blockers.md` B-fulfillment-live, B-legal). Ne jamais prétendre
qu'une vente déclenche une livraison automatique. Prix et offres =
HumanGate. Support : `botwow@outlook.com` (adresse cible de
l'unification en cours ; `worker/index.js` sur `main` sert encore
`support@bot-wow.com` — la mise à jour du Worker est HumanGate).
Objectif (cible, pas un état actuel) : 10 Planner + 5 Studio / mois en
90 jours.

Démo : carte SVG interactive à données **explicitement simulées**
(`assets/demo-map.json`, 6 spots simulés Lushwater Oasis) — elle ne
prouve pas le fonctionnement du runtime et ne doit jamais être présentée
comme réelle. Le guide 1-300 n'a **aucun spot réel** dans le dépôt : ne
pas présenter de spots comme vérifiés. Conformité Blizzard (EULA
§1.C.2) : ne jamais vendre ni promouvoir le client qui capture la
fenêtre et envoie des clics, y compris sur serveurs privés ; aucune
promesse d'indétectabilité, d'anti-ban ou de compte protégé ; les
modules `planned` ne sont pas livrés. Ne jamais fabriquer avis clients,
nombres d'utilisateurs, compteurs ou preuves sociales.

Le contrat d'agent est identique entre les deux dépôts ; seules les
instructions métier diffèrent (voir le `.ai/muse/` de `aveca/sargagame`
pour les sargasses : fraîcheur ERDDAP, Pass/Pro, B2B hôtels).

## Lecture obligatoire avant toute mission Muse sur ce dépôt

1. Ce contrat (`.ai/muse/README.md` + `agent-contract.md`)
2. `AGENTS.md` + `AUTONOMY_CONTRACT.md` (doctrine, interdictions produit)
3. `PROJECT_STATE.md` (état réel) et `agents/tasks.md` (backlog)
4. `agents/locks.md` (verrous actifs), `agents/blockers.md`,
   `agents/decisions.md`
5. `PRODUCT.md` (vérité commerciale — en cours de mise à jour, voir §5)
