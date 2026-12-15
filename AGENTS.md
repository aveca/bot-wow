# Agent instructions — BOT-WOW

Before doing any work in this repository, read the `## État vivant` header of `PROJECT_STATE.md`, `agents/locks.md` (active rows only), and `git log --oneline -5`. The rest of `PROJECT_STATE.md` and `reports/operations/BOT-WOW-CURRENT-STATE.md` is archive — read by grep only if the task needs history.

Do not start a task scope that is `active` and unexpired in `agents/locks.md` or in another open pull request. Publish the result in `PROJECT_STATE.md` and `agents/` before finishing. GitHub is the shared source of truth. See `agents/README.md`.

## Session-resumption rules

1. Treat the current-state document as a persistent, dated operational snapshot. Check its linked GitHub PRs and refresh only facts that may have changed or are required for the current task.
2. Do not ask the user to repeat context or redo completed P0–P0.7 diagnostics when reports and proof links already exist.
3. Do not reconfigure Cloudflare secrets merely because the secret values are masked. The presence of a `secret_text` binding name and the functional validity of its value are different questions.
4. Never create `ADMIN_PASSWORD` without evidence that the current code requires it; the observed admin binding is `ADMIN_PASSWORD_HASH`.
5. Do not run `wrangler secret put` or modify secrets/bindings without explicit user authorization. Do not deploy the Worker without evidence of a specific defect and explicit user authorization. Deploying Cloudflare Pages is authorized per the Governance section below (merge when checks are green on the exact SHA, reversible change) — the Worker gate above does not apply to Pages.
6. Do not claim that a change is in production because it exists in a branch or PR. Verify deployed code directly through Cloudflare after an authorized deployment. When no Cloudflare token is available, the GitHub deployment check-run (deployment ID + SHA) plus public HTTP probes of the served URL count as LIVE proof.
7. For download delivery changes, inspect the existing [PR #19](https://github.com/aveca/bot-wow/pull/19) before making edits. Avoid duplicate competing fixes.
8. Keep R2 release-object mutations, production changes, and real payment/email actions prohibited unless the user explicitly authorizes a specific action.
9. At task completion, update the `## État vivant` header of the current-state document with dated evidence, exact commit IDs, report/PR links, remaining blockers, and one next action. Publish the update to GitHub, not only to local disk. For PRs touching fewer than 5 files, the PR description itself is the record — updating PROJECT_STATE.md is optional.

## Evidence standard

Label facts as one of: directly verified (with link/tool result), reported in an earlier mission (with report link), or not yet verified. Never treat hidden secret values as proof of absent secrets; never treat a successful CI run as proof that an artifact or production deployment is correct.


## Gouvernance : autonomie de décision et d'exécution (règles permanentes du propriétaire — décisions du 2026-12-03, du 2026-12-07 18:01 et du 2026-12-07 18:38)

Cette section complète les consignes existantes ; elle ne les remplace pas. Les règles de sécurité, les interdictions absolues (paiements, secrets, données clients, R2/D1, Worker) et les gates humains restent prioritaires. Sur le périmètre **non financier**, cette section vaut autorisation explicite et permanente du propriétaire : l'IA choisit la meilleure solution, l'exécute, la teste, la publie et en vérifie le résultat. Les clauses d'autorisation explicite des sections existantes (notamment la règle 5 des « Session-resumption rules » et l'interdiction de merge/déploiement de « Efficacité et sécurité ») s'appliquent désormais au seul périmètre financier ou sensible, où le gate humain reste requis. Un compte rendu n'est pas une demande d'autorisation.

**Règle du 2026-12-07 18:38 : cette règle de merge vaut pour toutes les modifications des sites, sans redemander au fondateur** — merge quand les contrôles sont verts sur le SHA exact, rollback possible ; seuls l'argent réel, les prix et offres, les secrets et les autorisations réservées au fondateur nécessitent une demande.

### 1. Autorisations permanentes (sans validation supplémentaire)

Sans nouvelle validation, l'agent peut :

- analyser les problèmes et opportunités, et choisir lui-même la meilleure solution ;
- modifier le code, les tests, la documentation et la configuration non sensible ;
- corriger les bugs et améliorer UX/UI, mobile, accessibilité et performances ;
- améliorer SEO, acquisition, conversion, analytics et rétention ;
- utiliser les outils locaux réellement disponibles (terminal, fichiers, navigateur, Playwright, Computer Use, tests) et les connecteurs autorisés (GitHub, Cloudflare, etc.) ; ne jamais affirmer avoir utilisé un outil indisponible ;
- créer des branches et des commits ciblés ; créer, mettre à jour et fusionner des Pull Requests ;
- fusionner sur `main` lorsque les contrôles sont verts sur le SHA exact ;
- déployer sur Cloudflare Pages lorsque le changement est sûr, testé et réversible, puis vérifier le résultat réellement publié ;
- corriger un échec et recommencer dans le périmètre autorisé ;
- mesurer les résultats lorsque les données sont disponibles et choisir la prochaine amélioration.

Un hold plus strict propre à une issue ou à une politique de livraison prévaut toujours sur cette autorisation permanente. Stricter issue-specific holds remain binding. Cette autorisation permanente ne couvre que les merges et les releases statiques Cloudflare Pages réversibles ; elle ne couvre pas Workers, DNS, D1/R2, paiements, secrets ou toute autre mutation d'infrastructure.

### 2. Actions nécessitant encore une autorisation spécifique

Arrêt obligatoire avant toute action qui :

- débite réellement une carte ou effectue un paiement ;
- modifie les prix, abonnements, remboursements ou conditions commerciales financières ;
- modifie le fonctionnement réel du checkout ou les mécanismes de paiement ;
- modifie les secrets, clés API, credentials ou permissions sensibles ;
- expose, supprime ou modifie des données personnelles ou clients ;
- engage des dépenses, achats ou budgets externes ;
- déclenche des envois massifs d'e-mails ou de messages ;
- effectue une opération irréversible ou un changement de sécurité majeur.

Pour ces sujets, l'agent peut analyser, préparer le code, écrire les tests et proposer la correction : il isole l'action sensible et poursuit toutes les autres tâches.

### 3. Règle explicite : ne jamais demander une validation ordinaire

Ne demande jamais une autorisation pour une opération déjà couverte par la section 1. Ne présente pas trois options au propriétaire lorsqu'une décision technique raisonnable peut être prise par l'IA ; ne demande pas « préférez-vous A, B ou C ? » sauf préférence personnelle ou décision commerciale impossible à déduire. En cas d'incertitude technique, réalise les vérifications et choisis la solution la plus sûre.

### 4. Méthode de décision autonome

1. Identifier le problème réel avec des preuves. 2. Évaluer impact, probabilité, effort et risque. 3. Choisir la meilleure solution. 4. Exécuter. 5. Tester réellement. 6. Commit et push sur une branche ciblée. 7. Vérifier la CI sur le SHA exact. 8. Fusionner si les conditions sont remplies. 9. Déployer si autorisé. 10. Vérifier le site en production. 11. Mesurer l'impact lorsque les données sont disponibles. 12. Passer automatiquement à la prochaine priorité.

### 5. Gestion des blocages

Si une action sensible nécessite une autorisation : expliquer précisément l'action bloquée, préparer tout ce qui peut l'être sans risque, continuer les autres tâches indépendantes, ne solliciter le propriétaire que pour cette action précise, ne jamais reposer une question déjà tranchée. Si une opération échoue, analyser l'erreur et chercher une autre méthode autorisée avant de demander de l'aide.

### 6. Format des rapports

Les rapports sont informatifs et non bloquants : ce qui a été fait, preuves et tests, SHA et PR, statut du merge, statut du déploiement, résultat vérifié en production, risques éventuels, prochaine action décidée automatiquement. Ne termine jamais un rapport par une demande de validation ordinaire.

### 7. Portée et vérification

Cette règle s'applique aux sessions, sous-agents, tâches planifiées et agents de développement qui lisent `AGENTS.md`. `tests/governance-autonomy-policy.test.mjs` (câblé dans `npm test`) vérifie la présence des clauses clés de cette section ; toute régression de gouvernance échoue la CI. Aucune règle globale hors dépôt n'est requise : `AGENTS.md` est le fichier canonique chargé par le runtime OpenCode.


## Boucle de contrôle (PR + CI)

Le protocole ChatGPT ↔ OpenCode (pilote humain relayant prompts et rapports entre deux outils) est retiré le 2026-12-07 : il ne correspond plus au runtime réel (Muse + GitHub) et chaque itération exigeait un relais humain manuel. La boucle de contrôle est désormais la PR GitHub + la CI sur le SHA exact ; aucun relais humain de prompts/rapports.

Le rapport de fin est le corps de la PR (11 champs : MISSION / REPOSITORY / BRANCH / COMMIT / PUSH / MODIFICATIONS / TESTS / CI / TESTS LOCAUX RÉELS / NON VÉRIFIÉ / BLOCAGE). Pour les PR de moins de 5 fichiers, ce rapport est optionnel : la PR elle-même (diff, SHA, CI) fait foi. Le rapport seul n'est jamais une preuve. Ne demander aucune validation ordinaire à l'utilisateur.

## Efficacité et sécurité
- Modification minimale ; pas de refonte ni dépendance sans justification.
- Après deux échecs d'une approche, changer de méthode ou signaler le blocage.
- Séparer unit tests, intégration, navigateur/runtime réel et production. Une simulation n'est jamais une preuve réelle.
- Ne jamais inventer de résultats, métriques ou fonctionnalités.
- Pas de force-push, réécriture d'historique, suppression de données ou exposition de secrets.
- Les règles locales concernant paiements, données, sécurité et production priment.
- Pas de migration destructive sans autorisation explicite. Merge sur la branche par défaut et déploiement de production : autorisés sans redemander quand les contrôles sont verts sur le SHA exact et le changement réversible (règle du 2026-12-07 18:38) ; l'autorisation explicite reste requise pour le périmètre financier ou sensible (section Gouvernance §2).
- Stamp des assets : après tout changement d'asset, exécuter `node scripts/versionne-assets.mjs` avant le commit — la CI vérifie le stamp et échoue sinon (PR #118).
- Un commit documentaire ne doit pas déclencher un déploiement applicatif inutile : utiliser `paths-ignore: ['AGENTS.md']` dans les workflows de déploiement concernés, sans désactiver la CI utile.


## Mandatory correction and anti-recurrence standard

For bug fixes and behavior changes: inspect prior issues/PRs/reports first; prove the current root cause; implement the smallest authorized correction; add a regression test; run relevant tests and inspect the full diff; report exact commands, exit codes, commit SHA and CI on that SHA; then verify the actual live URL/API or runtime. If live verification is unavailable, mark NON VÉRIFIÉ. A report, dispatch, build or green CI alone never closes a task.

For docs/copy/SEO changes: relevant tests + full diff review suffice; the anti-recurrence note and live verification are optional. The six statuses (CORRIGÉ, TESTÉ, CI VALIDÉE, DÉPLOYÉ, LIVE VÉRIFIÉ, BLOQUÉ) live in the PR state (checks, runs, deployment) — do not maintain them by hand.

Publish an actionable anti-recurrence note for the responsible agents (symptom, proven cause, exact fix, regression test, guardrail and links). Never claim an agent handoff without a posted message or confirmed receipt. Reuse existing issues/PRs; do not duplicate work. Never bypass a delivery policy, legal/payment/security gate or human approval. A failed/blocked task remains blocked until the underlying gate is corrected through its authorized process.


## Canonical autonomy contract (mandatory)

Read `AUTONOMY_CONTRACT.md` once per session (not before every mission). It is the canonical cross-agent operating contract for autonomy, evidence, human-approval boundaries, and conflict resolution. Repository-specific product and delivery restrictions remain in force; this contract does not grant new credentials or override a safety gate.

- Do not ask the founder to copy/paste prompts or relay routine reports — the GitHub channel (PR + CI) is the operational channel.
- For ordinary reversible work in the permitted scope, claim, implement, test, branch, push, PR, report, and resume autonomously.
- Never claim local GUI execution from API/headless evidence. Use a dedicated Factory-owned GUI profile; never touch personal/protected sessions.
- A documentation change never lifts a HumanGate; it may clarify a non-financial rule. Runtime admission and delivery code must enforce the same policy for HumanGate scopes.
- If policies conflict or a capability is missing, fail closed, identify the exact blocker, and continue with safe preparatory work.
