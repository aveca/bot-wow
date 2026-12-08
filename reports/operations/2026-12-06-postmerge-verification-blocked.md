# Mission `BOTWOW-P0-POSTMERGE-VERIFICATION-20261205` — rapport (2026-12-06)

## 1. Statuts séparés (jamais fusionnés)

| statut | valeur | preuve |
|---|---|---|
| CODE | fait | PR #299 `e7a05cd` (correctif CTA mobile) |
| COMMIT | fait | `e7a05cd` (code), `3f7234b` (docs — cette branche) |
| PUSH | fait | fast-forward, aucun force-push |
| PR #299 | **OPEN** | `state=OPEN`, `mergedAt=null`, `mergeCommit=null` |
| PR #300 | **OPEN** | `state=OPEN`, `mergedAt=null` ; CI : validate, ui-quality, package-candidate, GitGuardian pass |
| CI | validée sur les deux | runs `47582661127`, `47582661178` (#299), `47587334773`, `47587334815` (#300) |
| MERGE | **non** | — |
| DEPLOY | **non** | `bot-wow.com` sert le stamp `625a9dcd` (build de base `22d02fc`) |
| LIVE | **NOT LIVE** | `origin/main` = `c8aaa6d`, 3 commits CI-only, aucun fichier du site |

**Cause racine du blocage** : pas de merge humain → pas de déploiement → pas de validation live.
Ce n'est pas un défaut de code, de CI ou d'agent.

## 2. Preuve navigateur RÉELLE du correctif (build local du PR)

`npx playwright test tests/e2e/checkout-flow.spec.mjs tests/e2e/responsive.spec.mjs tests/e2e/accessibility.spec.mjs`
sur `_site` du worktree `bot-wow-mobile-hero` (stamp `f09e7327`, commit `e7a05cd`) :

**exit 0 — 394 tests passed, 0 failed (1min30s), vrai Chromium.**

Couvert exactement :

- barre `.mbar` **masquée au repos** puis **visible** une fois le CTA du hero hors écran
  (viewport 390×844, EN + FR) ;
- CTA `.hero__cta` visible, prix honnêtes (`9,00 €`, `29,00 €`) lisibles même barre masquée ;
- `#buyForm`, `#buyBtn`, `input[type="email"]` absents ;
- **0 appel `/api/checkout`** → aucun paiement, aucune action commerciale ;
- **0 overflow horizontal** sur 320 / 375 / 391 / 430 / 768 / 1280 px ;
- desktop 1440×900 : barre attachée (non régressée).

**Étiquette** : navigateur réel, mais **build local du PR**, pas le domaine live. Le site public
sert toujours `625a9dcd`. Les mesures cross-origin sur `bot-wow.com` restent `NOT_VERIFIED`.

Navigateur distant : MCP Playwright en timeout (`browser_navigate` / `browser_tabs` →
`Request timed out`) ; 12 processus `msedge`, aucun port CDP ouvert (9222/9223).

## 3. Factory V3 — aucune action lancée sur la base du chiffre faux

Superviseur `f3.py supervise` vivant pid **21776** (`pythonw.exe`, heartbeat
`2026-12-06T00:00:51`, `alive: true`), mode `AUTONOMOUS`, `claims_allowed: true`,
`concurrency_limit 1`, `_running 0` ; routeur OmniRoute 8787 `/health` **200** `ok:true`
(pid 34636) ; file **26 missions** (14 completed / 12 failed / 0 new / 0 PARKED / 0 parse-error).
Le chiffre publié « 67 tâches » est **réfuté** (voir le correctif `2026-12-06T00:30Z` dans
`PROJECT_STATE.md`). Recherche « Phase 6 » dans les 26 missions : **0 correspondance**.

## 4. §5 — runbook UAC livré

`reports/operations/2026-12-06-sargafactory-supervisor-uac-runbook.md`.

Défaut prouvé : `C:\Users\user\Documents\GitHub\sargagame\scripts\local-factory\supervisor.cjs`
**absent** du dossier (qui contient `factory-runner.cjs`, `factory.cjs`, `handlers.cjs`) →
`node.exe` échoue → `LastTaskResult = 1` → console visible à chaque logon.
XML préparé (`...\tasks-backup\SargaFactory-Supervisor-disabled.xml`, 3 252 o, UTF-16LE + BOM,
`XmlDocument.Load` OK) : **identique à la tâche réelle sur tous les points fonctionnels, seule
différence `<Enabled>true</Enabled>` → `false`**. Double-encodage de la `<Description>`
**réparé** (backup `.backup-mojibake-20261206` conservé). Commande d'élévation, contrôle
post-opération et rollback fournis. **Aucune autre tâche planifiée touchée, aucun service
redémarré.** État au 2026-12-06T02:15Z : tâche toujours `State : Ready` (élévation pas encore
exécutée par l'humain).

## 5. §6 — périmètre Phase 6 : demandé, non inventé

Brief original `P0-Factory-V3-REACTIVATION-20261204` **introuvable sur disque** (balayage de
`C:\factory`, `C:\factory-service`, `C:\factory\control`, `~/.local/share/opencode`,
`Temp\opencode` — 0 hit hors mes propres documents) et 0 correspondance dans la file Factory.
Le périmètre est **demandé au propriétaire**, pas reconstruit.

## 6. Correctif de preuve — défaut de mesure (anti-récurrence)

**Symptôme** : `node scripts/validate.mjs` a renvoyé exit 1 (« assets/app.js syntax check
failed ») dans le worktree docs, alors que `node --check` sur le même fichier rend exit 0.

**Cause prouvée** : le paramètre `workdir` de l'outil shell **ne change pas le cwd du processus
`node`**. Tous les `node ...` précédents s'exécutaient en réalité dans
`C:\factory\worktrees\bot-wow-repo` (repo principal), où un merge en cours **non résolu**
(`MERGE_HEAD` présent, branche `factory/job-cl-f65299340468ab48-1`) a laissé des marqueurs de
conflit `<<<<<<< ours` dans `assets/app.js`. Donc : les valeurs « exit 0 » de `validate.mjs` et
`npm test` obtenues **avant** ce contrôle validaient le repo principal, pas le worktree docs.

**Correctif** : `Push-Location <worktree>` / `Pop-Location` + preuve du cwd
(`node -e "console.log(process.cwd())"`) avant chaque exécution de gate.

**Re-mesure après correctif** (cwd prouvé = `C:\factory\worktrees\bot-wow-docs-20261205`) :
`check-agent-state.mjs` exit 0 (aussi avec `CHECK_OPEN_PR_LOCKS=1`),
`agent-state-locks.test.mjs` exit 0 (**48 contrôles**), `validate.mjs` exit 0 (PASS),
`npm test` exit 0 (0 échec), `git diff --check` exit 0.

**Garde-fou** : dans toute mission ultérieure, afficher `process.cwd()` avant un gate node ;
ne jamais interpréter un exit code sans le répertoire d'exécution prouvé.

**Note** : le merge en cours du repo principal est un état **préexistant**, hors périmètre de
cette mission — il a été laissé intact, aucune résolution de conflit n'a été faite.

## 7. Interdits respectés

Aucun prix, checkout, paiement, secret, credential, binding, Worker, D1, R2, DNS modifié ;
aucune action R2/paiement ; aucun déploiement ; aucun merge ; aucun force-push ; aucun
redémarrage de service (pile 4173/4174/4175/4176/8099/8787 et pid 21776 intacts) ; aucun
commit hors périmètre (3 fichiers docs uniquement).

## 8. Prochaine action unique

Fusion par le propriétaire de #299 puis #300, puis §3 (SHA `main`, workflows, déploiement,
empreinte servie — attendu `f09e7327`) et §4 (mesures live 5 viewports).