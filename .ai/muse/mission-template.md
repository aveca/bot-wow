# Template de mission Muse

**Dépôt :** `aveca/bot-wow` · **Contrat commun v1.0** · **2026-12-07**
Une mission = un seul résultat principal vérifiable, un seul périmètre, une
seule branche. Copier ce template pour chaque nouvelle mission (ligne dans
`agents/tasks.md` pour toute mission, rapport dans
`reports/operations/<AAAA-MM-JJ>-<sujet>.md` pour les missions majeures,
ou section dans la PR pour les missions mineures).

## En-tête (champs obligatoires)

| Champ | Valeur |
|---|---|
| `mission_id` | `<MISSION-ID-AAAAMMJJ>` (unique, ex. `BOTWOW-COMMERCIAL-ALIGN-20261207`) |
| `task_id` | `<TASK-ID>` (ex. `BOTWOW-P0-…`, ou `MUSE-<sujet>-<AAAAMMJJ>`) |
| `repository` | `aveca/bot-wow` |
| `issue` | `#<numéro>` ou `aucune` (avec URL) |
| `agent` | `<rôle>` (ex. `coding-agent`, `qa-agent`, `muse`, `opencode`, `cursor-cloud`) |
| `objective` | Une phrase : résultat vérifiable attendu |
| `priority` | `P0` / `P1` / `P2` / `P3` (P0 = bloque une vente) |
| `branch` | `muse/<sujet>-<AAAAMMJJ>` ou `agent/<rôle>/<task-id>` |
| `base_sha` | SHA exact de départ (ex. `c8aaa6d…`) |
| `files_owned` | Liste explicite des fichiers/répertoires que la mission peut modifier |
| `dependencies` | Missions/PRs dont dépend celle-ci (avec statut) |
| `acceptance_criteria` | Critères mesurables, avec commandes de vérification |
| `tests` | Tests à exécuter (commandes exactes) |
| `human_gate` | `aucun` ou la liste des HumanGate concernés + qui valide |
| `rollback` | Commande/procédure exacte de retour en arrière |
| `checkpoint` | Où reprendre si la session s'arrête (branche + dernier commit + état) |
| `next_action` | Prochaine action recommandée (avec rôle suggéré) |

## Bloc machine (format existant, réutilisé)

Pour les missions issues de GitHub `[AUTOPILOT]`, le bloc JSON
`AUTOPILOT_TASK` dans le corps de l'issue reste le contrat machine
(`scripts/autopilot/multi-repo-bridge.cjs`, extraction par marqueur,
validation, sinon issue ignorée). Il contient les mêmes champs que
l'en-tête ci-dessus, en JSON. Cycle de vie publié sur l'issue :
`imported → started → heartbeat → completed` / `blocked` / `failed` /
`retrying`.

Règles du pont BOT-WOW (`scripts/autopilot/README.md`) : allowlist fermée
(`aveca/bot-wow`, `aveca/sargagame`) ; Sargagame strictement en lecture
seule, jamais enfilé localement ni publié à distance ; `humanGate` ou
`moneyPath` ⇒ mission **jamais** exécutée automatiquement (statut
`blocked`) ; publication de statuts ou commentaires sur le dépôt distant
**désactivée en permanence** dans BOT-WOW.

## Journal (obligatoire, pendant la mission)

Numéroter chaque entrée (`#1, #2, …`) : date, agent, action, preuve
(commande + code de sortie), état. Ne pas écraser les entrées des autres
agents. Publier dans `PROJECT_STATE.md` (bloc daté en tête, format
handoff) et dans la ligne `agents/tasks.md` correspondante.

## Rapport de fin obligatoire

```text
MISSION: <nom court>
REPOSITORY: <owner/repo>
BRANCH: <branche>
COMMIT: <SHA complet ou aucun>
PUSH: oui/non
MODIFICATIONS: <résumé + fichiers essentiels>
TESTS: <commandes exactes + résultats réels>
CI: <URL + statut, ou non déclenchée>
TESTS LOCAUX RÉELS: <faits + résultats>
NON VÉRIFIÉ: <limites, ou aucun>
BLOCAGE: oui/non — <raison>
```

Format consolidé (mission P0, à utiliser pour le rapport au propriétaire) :

```text
MISSION_ID / PROBLEM_FOUND / ROOT_CAUSE / IMPROVEMENT_IMPLEMENTED /
FILES_CHANGED / TESTS / BEFORE_AFTER / PR_AND_SHA / CI / LIVE_STATUS /
HUMAN_GATE / NEXT_ACTION
```

## Règles

- Un agent = une tâche à la fois. Une mission = une branche.
- Le verrou est acquis **avant** le travail (voir `locks.md`), libéré
  **après** la publication des preuves (statut `done` + résultat).
- `human_gate` non vide = la mission s'arrête au gate, publie `BLOCKED`
  avec la raison exacte, et passe à une tâche indépendante.
- Après 3 échecs sur la même opération : quarantaine, documenter, passer
  ailleurs. Ne jamais masquer une erreur.
- Le rapport seul n'est jamais une preuve : le vérificateur contrôle le
  diff réel, les commits et la CI sur GitHub.
- À la fin : mettre à jour `PROJECT_STATE.md` et le registre concerné
  (`agents/tasks.md`, `agents/blockers.md`, `agents/decisions.md`,
  `agents/deployments.md`, `agents/test-results.md`) dans la même branche,
  et basculer le verrou en `done`/`released` avec le lien du commit ou de
  la PR (`agents/README.md`).
- Une PR à base ancienne dont la tête supprimerait des tests existant sur
  `main` n'est jamais mergée : sa substance est extraite sur une branche
  neuve depuis `main` (`agents/decisions.md` 2026-12-03, PR #211 → #270).
- Une résolution de conflit ne se déclare jamais « réunie » sans diff de
  contrôle du fichier résolu (`git diff <base> <fusion> -- <fichier>`) :
  une chaîne de tests est du contenu, pas du blanc.
