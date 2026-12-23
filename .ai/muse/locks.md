# Verrous — registre canonique et procédure

**Dépôt :** `aveca/bot-wow` · **Contrat commun v1.0** · **2026-12-07**

## Registre canonique : `agents/locks.md`

**Ne pas dupliquer le registre.** `.ai/muse/locks.md` (ce fichier) est la
procédure ; le registre lui-même est `agents/locks.md`, au format table
Markdown :

```
| id | scope | agent | branch | status | expires | result |
```

Règle : un scope `active` dont `expires` est dans le futur est pris. Ne pas
le reprendre. Le résultat est publié sur GitHub, pas dans un outil privé.

Ce format est le meilleur existant du dépôt (simple, lisible, avec résultat
publié). Les règles pures sont dans `scripts/agent-lock-gate.mjs`, testées
par `tests/agent-state-locks.test.mjs` ; le format est vérifié par
`node scripts/check-agent-state.mjs` (voir `agents/README.md`).

Contrôle croisé des PR ouvertes (CI, workflow `validate.yml`,
`CHECK_OPEN_PR_LOCKS=1`) : un verrou distant est comparé à l'**identité**
du verrou (`id` + `agent` + `branche`) — même identité ⇒ même verrou
hérité du même base commit ⇒ **pas** de conflit ; identité différente +
statut `active` + expiration future ⇒ **conflit réel**, le gate échoue ;
statut `done`/`released` ou expiration passée ⇒ le scope est libre ;
branche distante sans `agents/locks.md` (404) ⇒ absence, la PR est ignorée
pour cette comparaison.

## Procédure d'acquisition

1. Lire `agents/locks.md` et vérifier qu'aucun scope `active` non expiré ne
   couvre les fichiers de la mission — y compris dans les autres PR
   ouvertes (`agents/README.md` : ne pas démarrer un scope déjà `active`
   et non expiré, ni dans `agents/locks.md` de `main`, ni dans une autre
   PR ouverte).
2. Vérifier aussi `agents/tasks.md` et les PR ouvertes (une mission sans
   ligne de verrou peut exister).
3. Ajouter une ligne `active` avec : `id` (`AAAAMMJJ-<sujet>`,
   `[a-z0-9-]`), `scope` (jetons séparés par des virgules), `agent`,
   `branch`, `expires` (ISO-8601, 24 h par défaut), `result` (mission en
   cours). Jamais de secret dans `result`.
4. Poser le verrou `active` dans la PR avant le gros du travail
   (`agents/README.md`). Un scope `active` non expiré en double fait
   échouer la vérification.

## Procédure de libération

1. Publier les preuves (PR, rapport, mise à jour de `PROJECT_STATE.md`
   et du registre concerné dans `agents/`).
2. Basculer la ligne en `done` (ou `released`) avec le résultat :
   PR / SHA / statut, ou `échec : <raison>`.
3. Ne jamais supprimer une ligne. Un verrou expiré non basculé est une
   dette de registre : le repreneur le bascule avec le motif, il ne
   l'efface pas.

## Verrou expiré

Un scope `active` dont `expires` est passé est libre en pratique, mais le
statut affiché trompe : un agent qui ne lit que la table voit un scope
`active`. Règle : avant de reprendre un scope expiré, vérifier que la
mission est réellement arrêtée (branche, PR, dernière activité), puis
basculer l'ancienne ligne en `done` avec le motif de reprise.

## Cas particuliers

- **Conflit de registre** : deux agents écrivent la même table → résoudre
  par merge, jamais par force-push ; preuve de non-perte exigée
  (comparaison contre les stages git 2 et 3).
- **Mission longue** : prolonger `expires` par une nouvelle entrée datée,
  jamais en effaçant l'ancienne.
- **HumanGate** : un verrou ne contourne jamais un HumanGate. Une mission
  bloquée par un gate reste `BLOCKED`, son verrou est libéré avec le motif.
