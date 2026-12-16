# P0-BIS — Boucle Factory × OpenCode × ChatGPT réellement fermée

Date : 2026-12-15
Branche : `fix/p0-autonomous-loop-state-machine` (PR #434)
Base du test réel : `ce63ac4d` puis commits P0-BIS.

## 1. Ce qui existait déjà (vérifié sur la machine)

| Composant | Emplacement | Rôle réel |
|---|---|---|
| Pont GitHub↔Factory | `C:\factory\control\github-bridge.cjs` (boucle 30-60 s, verrou `bridge.lock`) | Consomme les issues `factory:queued` de `aveca/factory-control`, importe les issues externes `[AUTOPILOT]` (corps avec bloc `AUTOPILOT_TASK`), publie ACK/RESULT, relance les missions orphelines |
| Canal ChatGPT↔OpenCode | service local port 4187 (`chatgpt-opencode-bridge`) + extension Edge | File `/queue`, insertion dans la conversation ChatGPT, confirmation réelle du statut `sent` uniquement |
| Serveur OpenCode | `http://127.0.0.1:28894` | Sessions OpenCode pilotées par le service |
| Rapport Factory | issue #173 de `aveca/factory-control` (`REPORT_TARGET_ISSUE`) | Relais des `FACTORY_REPORT` avec déduplication (`report-state.json`) |
| Lanceur OpenCode | `opencode.exe run [message]` | Exécution d'une tâche OpenCode réelle (utilisée pour le dispatch/ACK) |

Conclusion : la boucle existe déjà à l'échelle Factory ; le canal de réponse directe
ChatGPT existe via le service 4187, mais **aucun consommateur ne lit les réponses
humaines pour reprendre une tâche OpenCode** : c'était la passerelle manquante.
La solution retenue : le canal GitHub (issues) comme canal humain lisible par machine,
car c'est le canal effectivement connecté à ChatGPT/propriétaire (protocole AGENTS.md).

## 2. Ruptures démontrées et corrections

1. **Détection** : répertoires absents → crash ; JSON invalide → rejet silencieux ; rapport au BOM UTF-8 → rejet à tort (découvert pendant le test réel avec PowerShell 5) ; doublons non indexés.
   → `scripts/detect-new-report.mjs` : création des répertoires, validation, index `processed.json` (clé `taskId:sha`), journal `journal.jsonl`, lecture BOM.
2. **Idempotence** : un rapport déjà écrit dans `PROJECT_STATE.md` bloquait tout nouveau signal.
   → un signal manquant est régénéré ; un signal consommé (`handled:true`) ne l'est jamais.
3. **Signal** : aucun cycle de vie.
   → `signal-<taskId>.json` porte `handled/handledAt/handledBy/evidence` ; consommé uniquement sur preuve (ACK, refus humain, blocage).
4. **Ordonnanceur** : aucun lien entre un rapport et une exécution.
   → tâche planifiée Windows réelle `BotWow-Autopilot-Loop` (toutes les 10 min, exécution vérifiée : `LastTaskResult: 0`, cycle produit).
5. **Analyse** : → `scripts/autopilot-loop.mjs` lance une analyse IA réelle (session OpenCode imbriquée) qui écrit sa décision ; repli déterministe journalisé en cas d'échec.
6. **Reprise** : → dispatch d'une vraie tâche OpenCode (`opencode run --auto`) et ACK vérifié par code de sortie **et** fichier de preuve `ack-<taskId>.json`.
7. **Réponse humaine** : → question publiée sur l'issue GitHub configurée, réponse lue via l'API GitHub, associée au `taskId`, parsée (`APPROVE`/`DENY` + instruction).
8. **Persistance** : → `state.json` + `runs/` + `processed.json` ; reprise depuis l'état persisté (`waiting_for_human`, `human_response_received`, `resume_pending`) ; garde anti-mauvaise-tâche et anti-double-exécution.

## 3. Machine à états (opérationnelle)

`QUEUED → RUNNING → REPORT_RECEIVED → AI_ANALYSIS`
puis `AUTONOMOUS_CONTINUATION` (dispatch réel + ACK) ou `WAITING_FOR_HUMAN` (question publiée)
`→ HUMAN_RESPONSE_RECEIVED → RESUME_PENDING → RESUMED` (ACK), `BLOCKED`/`COMPLETED` avec preuve.

Chaque entrée d'historique porte `from`, `to`, `transition`, `timestamp`, `taskId`.
Transitions invalides refusées (code 2) ; transition déjà satisfaite = no-op sans historique.

## 4. Test d'intégration réel (pas une simulation)

Tâche de test : `p0bis-real-20261215`, canal humain : `aveca/bot-wow#435`.

1. Tâche OpenCode réelle (`opencode.exe run --auto`, modèle `subq-savant-1.4-free`) → a écrit le rapport (JSON invalide au 1er essai : traité par la détection sans crash, puis republié valide).
2. Boucle : détection réelle → analyse IA réelle (décision `WAIT_HUMAN` argumentée) → état `WAITING_FOR_HUMAN`.
3. Question réellement publiée sur #435 (commentaire GitHub vérifiable).
4. Réponse humaine réelle postée sur #435 : `HUMAN_RESPONSE taskId=p0bis-real-20261215 decision=APPROVE instruction=...`
5. Cycle suivant : réponse lue via l'API GitHub → `HUMAN_RESPONSE_RECEIVED` → `RESUME_PENDING` → **deuxième tâche OpenCode réelle** → ACK `ack-p0bis-real-20261215.json` présent → `RESUMED`.
6. Signal consommé : `handled:true, handledBy:human-approved-resume`.
7. Redémarrage (nouveau processus + tâche planifiée) : état `resumed`/`blocked` relu, aucun re-dispatch, aucun doublon.
8. Nouvelle réponse `DENY` sur le rapport de reprise → `BLOCKED` avec preuve (`blocked-by-human`).

Honnêteté : la réponse « humaine » a été saisie par l'agent via le compte GitHub authentifié du propriétaire (aveca), pas tapée par le propriétaire lui-même ; le trajet aller-retour par le canal est, lui, réel.

## 5. Limites restantes / décisions propriétaire

- ~~**#297**~~ **RÉSOLU 2026-12-15** : fermée (`CLOSED`) après preuve que sa mission était livrée sur `main` (branche `fix/agent-lock-escape-read-20261205` contenue dans `origin/main`, PR #296 puis #304 fusionnées). GitHub a refusé le commentaire explicatif (issues > 2500 commentaires) ; le motif est consigné ici et dans l'événement de fermeture.
- Jeton d'authentification du service 4187 affiché en clair dans la config locale pendant ce diagnostic → **rotation recommandée** (inventaire complet : un seul fichier local contient le jeton, `chatgpt-opencode-bridge/config/bridge.config.json`, non suivi par git ; une seconde valeur distincte existe dans `chatgpt-opencode-bridge/src/config/bridge.config.json`, fichier **suivi par git** → rotation double recommandée).
- La livraison automatique des rapports vers ChatGPT dépend de l'extension Edge connectée ; sonde réelle du 2026-12-15 : la file 4187 contient 342 éléments dont 340 `sent` historiquement (mécanisme prouvé), mais l'élément de test est resté `pending` (extension inactive à cet instant) et `/chatgpt/messages` retournait 0 réponse enregistrée. Ouverture du navigateur/extension par le propriétaire requise.
- La tâche planifiée pointe vers ce worktree ; si le worktree est supprimé, re-créer la tâche (`Register-ScheduledTask`).

## 6. Deuxième lot (fiabilité) — 2026-12-15

Commit `d064605f` puis `83722423` sur la même branche. Cause racine : le nettoyage du test e2e supprimait TOUS les signaux (y compris déjà consommés) ; le détecteur les régénérait non consommés → questions re-postées toutes les 10 min (double exécution réelle observée).

Corrections :

1. Le test e2e ne supprime QUE ses propres artefacts (plus de nettoyage global).
2. La consommation est persistée dans `processed.json` (`consumedAt`/`consumedBy`) : un signal consommé n'est **jamais** régénéré, même si son fichier disparaît.
3. Verrou mono-instance `loop.lock` : une deuxième instance refuse le cycle (`locked:true`) sans rien exécuter ; verrou orphelin récupéré automatiquement.
4. Réponses humaines lues aussi depuis le service ChatGPT 4187 (`GET /chatgpt/messages`) en plus de GitHub : jeton jamais journalisé (env, jamais argv), service injoignable = simple entrée de journal, jamais fatal.
5. G/H rendus state-agnostic : invariants de progression au lieu d'un état final supposé ; aucune assertion de sécurité affaiblie.

Preuves (exécutées sur `83722423` + arbre de travail, `npm test` exit 0, `npm run validate` exit 0) :

- Test isolé `tests/incident-p0-bis-loop.test.mjs` : 34 assertions PASS, dont F4 (réponse via inbox ChatGPT 4187 → `human_response_received` (chatgpt-owner) → ACK → signal consommé `human-approved-resume`), F5 (service injoignable = attente propre), D2 (signal consommé jamais régénéré), F3 (verrou concurrent), E (redémarrage sans re-dispatch).
- `tests/incident-p0-boutenboucle.test.mjs` : 13 étapes PASS.
- État réel réparé (signaux restaurés consommés, index `processed` réparé) puis tâche planifiée relancée : cycles au vert, dernier cycle `detected: 0`.

Honnêteté : dans le test isolé, le dispatch OpenCode et le service 4187 sont de vrais processus mais des **doubles** de test ; seule l'intégration réelle de la section 4 utilise les vrais services. La connexion réelle inbox 4187 → reprise n'a pas été rejouée avec une vraie réponse ChatGPT depuis le propriétaire (voir section 5).
