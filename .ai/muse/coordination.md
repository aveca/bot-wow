# Coordination — travail parallèle Muse

**Dépôt :** `aveca/bot-wow` · **Contrat commun v1.0** · **2026-12-07**

## 1. Principe

Plusieurs agents simultanés sur des périmètres indépendants (ex. UX, SEO,
conversion, QA, documentation). Une seule amélioration vérifiable par cycle
et par périmètre. GitHub est le bus : branches, PR, fichiers `agents/`,
issues.

## 2. Règles du travail parallèle

- **Une branche isolée par mission** (`muse/<sujet>-<AAAAMMJJ>` ou
  `agent/<rôle>/<task-id>`). Jamais deux missions sur la même branche.
- **Worktree isolé si le runtime le permet** : un worktree par mission
  quand le clone partagé est sale ou occupé par une autre mission. Ne
  jamais écraser ni nettoyer les changements locaux préexistants d'un
  autre agent.
- **Ownership explicite des fichiers** : chaque mission déclare
  `files_owned` dans son en-tête (voir `mission-template.md`). Aucun agent
  ne modifie un fichier hors de son périmètre sans le déclarer et sans
  vérifier le verrou.
- **Locks exclusifs** : un scope `active` dont `expires` est dans le futur
  est pris (voir `locks.md`). Ne pas le reprendre. Le contrôle croisé
  des PR ouvertes est fait en CI par `validate.yml`
  (`CHECK_OPEN_PR_LOCKS=1`, règles dans `scripts/agent-lock-gate.mjs`) :
  même identité (`id` + `agent` + `branche`) ⇒ même verrou hérité, pas de
  conflit ; identité différente + `active` + expiration future ⇒ conflit
  réel, le gate échoue.
- **Dépendances explicites** : une mission dépendante attend que la mission
  dont elle dépend soit `MERGED` ou `BLOCKED` avec décision.
- **Pas de modifications concurrentes sur les mêmes fichiers.** Si deux
  agents ont besoin du même fichier, le second attend ou travaille sur un
  autre périmètre.
- **Pas de merge automatique non autorisé** : merge/deploy uniquement selon
  l'autorisation permanente du 2026-12-07 18:01 -04 (tests + CI verts, avec
  rollback possible), jamais sur un HumanGate sans validation.
- **Revue indépendante avant livraison** : un agent QA distinct de l'auteur
  vérifie le diff, les tests et les preuves. La revue adverse prime en cas
  de conflit.

## 3. Conflit de fichiers

1. Détecter : `git status`, `git fetch`, lecture de `agents/locks.md` et
   des PR ouvertes avant de toucher un fichier.
2. Si le fichier est verrouillé par un scope `active` non expiré : attendre
   ou changer de périmètre. Ne jamais forcer.
3. Si deux branches ont modifié le même fichier : résoudre par merge,
   jamais par rebase destructeur, jamais par force-push. Preuve de non-perte
   exigée pour les fichiers d'état partagés (`PROJECT_STATE.md`,
   `agents/locks.md`, `agents/tasks.md`) : comparer contre les stages git
   2 et 3, 0 ligne perdue, 0 marqueur restant.
4. Les fichiers d'état sont eux-mêmes une zone de conflit connue
   (conflits `PROJECT_STATE.md` résolus par union dans PR #227, avec
   preuve outillée) : numéroter les entrées de journal sans réutiliser
   un numéro déjà pris, et ne jamais déclarer une fusion « réunie » sans
   diff de contrôle (`git diff <base> <fusion> -- <fichier>`).

## 4. Arrêt de session et reprise de checkpoint

- Chaque mission tient son `checkpoint` à jour (branche + dernier commit +
  état + prochaine action) dans son en-tête et dans `PROJECT_STATE.md`.
- À l'arrêt (interruption, crash, fin de session) : la mission reste
  `RUNNING` avec son checkpoint publié ; le verrou reste `active` jusqu'à
  son `expires`.
- À la reprise : relire le checkpoint, vérifier `git status` et le verrou,
  reprendre là où la mission s'est arrêtée. Ne jamais recommencer un travail
  déjà fait et prouvé.
- Verrou expiré + session morte : le repreneur peut reprendre le scope, en
  basculant l'ancienne ligne en `done`/`released` avec le motif, jamais en
  la supprimant silencieusement.

## 5. Échec d'un agent

- Publier `FAILED` ou `BLOCKED` avec la raison exacte, les preuves et le
  checkpoint. Ne jamais masquer l'erreur.
- Après 3 échecs sur la même opération : quarantaine, passer à une tâche
  indépendante.
- Un échec ne libère pas le périmètre sans trace : le verrou passe en
  `done` avec le résultat `échec : <raison>`.

## 6. Absence de double exécution

- Clé d'idempotence : `mission_id + task_id`. Avant de lancer une mission,
  vérifier dans `agents/locks.md`, `agents/tasks.md` et les PR ouvertes
  qu'aucune mission identique n'est déjà `active` ou `PR_OPEN`.
- L'import de missions (ex. `aveca/factory-control`, via
  `scripts/autopilot/multi-repo-bridge.cjs`) doit dédupliquer : clé
  canonique `chatgpt-issue|<dépôt>|<issue>|<task_id>` + clé historique +
  `task_id` seul ; une mission déjà importée n'est jamais réimportée.
- Deux agents ne revendiquent jamais la même tâche : le claim est un commit
  ou une ligne de verrou, pas une déclaration.

## 7. Ce qui est mort — ne pas réutiliser comme système vivant

- Autopilote local : arrêté depuis 2026-10-15. Ne pas le relancer sans
  décision explicite et preuve d'un cycle complet.
- Cloud-runner : neutralisé 2026-10-15.
- Déploiement Worker via CI : aucun workflow ne déploie `botwow-api` /
  `botwow-telemetry` ; les déploiements Worker sont manuels et
  HumanGate. Ne pas inventer un workflow de déploiement Worker.
- La certification de déploiement Sargagame (`status.json`, figée
  2026-10-08) n'existe pas dans ce dépôt : ne pas l'invoquer ici. La
  preuve de déploiement BOT-WOW est l'empreinte servie comparée au SHA
  exact (voir `agent-contract.md` §5).
- Les workflows planifiés du dépôt (validate, ui-quality,
  package-candidate) sont des contrôles, pas une boucle d'agents : la
  surveillance horaire Muse est la seule couverture réelle de
  disponibilité aujourd'hui.
