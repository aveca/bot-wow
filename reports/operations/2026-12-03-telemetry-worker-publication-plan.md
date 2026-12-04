# Plan de publication du Worker `botwow-telemetry` — `checkout_abandoned`

**Mission** : `BOTWOW-TELEMETRY-WORKER-20261202-ABANDON` (issue #271)
**Branche** : `p1/telemetry-worker-abandon-20261203`
**Date** : 2026-12-03
**Statut global** : PREPARE — deploiement NON execute (`humanGate=true` maintenu)

---

## 1. Decision recommandee

**PRET A PREPARER ; deploiement soumis a decision humaine explicite.**

Le code source du collecteur est correct et complet : `checkout_abandoned` est
deja accepte par `telemetry-worker/index.js`. L'ecart est un **ecart de
publication** : aucun workflow ne deploie ce Worker, la publication est
manuelle. Aucune modification du collecteur n'est necessaire pour accepter
l'evenement.

En revanche, la revue a prouve un **defaut de mesure cote client** (double
envoi de chaque evenement), corrige dans cette PR, et un ecart de couverture de
tests, comble par un nouveau test de contrat. Le deploiement Worker reste la
seule etape qui exige une autorisation humaine.

---

## 2. Etat actuel — directement verifie aujourd'hui

| fait | preuve |
|---|---|
| `origin/main` = `f0f55649aa83f63166125e0128316187be074c2e` | `git rev-parse origin/main` |
| blob source `telemetry-worker/index.js` = `53ff03279a51bb82ef12126b7fbaec2f4b117e1a` (inchange depuis la revalidation du 2026-12-03T04:03Z) | `git rev-parse origin/main:telemetry-worker/index.js` |
| `checkout_abandoned` present dans `EVENT_SPEC`, ligne 46 | `git show origin/main:telemetry-worker/index.js` |
| Worker publie = `index.js` + `wrangler.toml` uniquement, aucun import, aucun fichier financier | liste du dossier `telemetry-worker/` ; recherche `stripe\|mollie\|payment\|price\|licen\|refund\|secret\|email` : uniquement des commentaires |
| Aucun workflow ne deploie le Worker (3 workflows : `pages.yml`, `ui-quality.yml`, `validate.yml` ; tous lancent `npm run validate` puis `npm test`, aucun `wrangler deploy`) | recherche dans `.github/workflows/*.yml` |
| Chemin de publication documente : `wrangler deploy -c telemetry-worker/wrangler.toml` | `telemetry-worker/wrangler.toml` ligne 13 |
| `wrangler` 4.127.1 disponible localement ; commande de rollback existante : `wrangler rollback [version-id]` (options `-c`, `-m`, `-y`) | `npx wrangler --version`, `npx wrangler rollback --help` |
| `npm test` exit 0 ; `npm run validate` exit 0 ; `git diff --check` exit 0 ; `scripts/check-agent-state.mjs` = `AGENT STATE : OK` | executions locales du 2026-12-03 |

**Fait rapporte (revalidation lecture seule du 2026-12-03T04:03Z, commentaire
#271 — non reverifie aujourd'hui, aucun acces API Cloudflare dans ce cycle) :**

- Worker LIVE `botwow-telemetry` : version **#6**
  `bc13f3bc-0851-4eea-be8b-39053696b65f`, deploiement
  `34e5215a-e433-4bf8-99d5-9b728a4243cf`, 100 %, cree le 2026-10-25T22:01:50Z.
- Bundle LIVE : `checkout_requested` present, `checkout_abandoned` **absent**,
  `invalid_event` present (controle par `GET .../workers/scripts/botwow-telemetry/content/v2`).
- Aucun deploiement posterieur au 25 octobre.
- Client deja en production : `assets/analytics.js?v=7a683337` contient
  l'emission `checkout_abandoned` (sondes live du 2026-12-03) — le navigateur
  emet donc un evenement que le Worker de production refuse (400).

---

## 3. Cause du decalage

Le Worker de telemetrie est publie **manuellement** (`wrangler deploy`), alors
que `checkout_abandoned` a ete ajoute au code source par PR #270 (merge
`31a1380`). Le dernier deploiement (#6, 25 octobre) precede cet ajout. Comme
aucune CI ne publie ce Worker, l'ecart source/production ne se referme jamais
tout seul.

**Ce n'est pas un defaut du code source du collecteur.** C'est un defaut de
processus de publication, plus un defaut de preuve : aucun test automatise ne
verifiait que l'evenement emis par le client est accepte par le Worker.

---

## 4. Donnees fiables / non fiables (apres cette PR)

**Fiables :**

- `checkout_requested`, `cta_click`, `page_view`, `offer_view`, `planner_mode`,
  `ownership_view`, `journey_view`, `checkout_start`, `checkout_error`,
  `demo_open` : evenements acceptes et stockes par le Worker LIVE (version #6),
  avec les bonnes colonnes.
- Le contrat du collecteur (validation fermee, absence de PII, limitation de
  debit, stockage) est verifie par `tests/telemetry.test.mjs` et
  `tests/telemetry-source-allowlist.test.mjs`.

**Non fiables (tant que le Worker n'est pas deploye) :**

- `checkout_abandoned` : **0 ligne en D1**. Le client emet, le Worker refuse.
- Toute statistique d'abandon construite sur la periode courante est fausse
  (elle est nulle, pas faible).

**Non fiables (defaut decouvert et corrige dans cette PR) :**

- **Tous les comptages etaient gonfles x2.** `track()` envoyait l'evenement
  immediatement **et** le conservait dans le tampon ; `botwowTrackFlush()`
  (appele au `pagehide`) renvoyait ensuite **toute la session**. La table D1
  n'a aucune contrainte d'unicite : chaque evenement etait stocke deux fois.
  Preuve locale (sonde, `assets/analytics.js` execute dans un sandbox DOM) :
  avant correctif, une session `page_view + checkout_requested + pagehide`
  produisait **6 emissions** ; apres correctif, **3**.
  Correction : le tampon est vide apres l'envoi immediat.
- `checkout_abandoned` **sur-comptera les abandons** dans deux cas, y compris
  apres deploiement :
  1. paiement sur domaine externe : le clic vers un Payment Link Stripe
     declenche `pagehide` avant le paiement reel — l'abandon est emis meme si
     l'utilisateur paie ;
  2. mobile (Safari iOS notamment) : `pagehide` peut etre emis au changement
     d'onglet.
  Seul l'evenement serveur `payment_confirmed` (ecrit par le Worker de
  paiement apres webhook, jamais par le navigateur) distingue un paiement
  reel d'un abandon. Lecture correcte : `checkout_abandoned` = "sortie de page
  apres intention d'achat", pas "vente perdue".

---

## 5. Ce que contient cette PR (diff exact)

| fichier | nature | detail |
|---|---|---|
| `assets/analytics.js` | correctif | tampon vide apres l'envoi immediat : 2 lignes supprimees, 11 ajoutees (dont 8 de commentaire). Aucune autre modification. |
| `tests/telemetry-checkout-abandoned-contract.test.mjs` | nouveau | 70 controles : contrat serveur (A1–A10) + mini-test d'entonnoir client (B1–B6). |
| `package.json` | cablage | ajout du nouveau test dans `test` et dans `test:telemetry`. |
| 106 fichiers `.html`/`.css`/`.js` | mecanique | regeneration du stamp d'assets (`node scripts/versionne-assets.mjs`), stamp `7a683337` -> `625a9dcd`. Seules les URL `?v=` changent (verifie : aucune autre ligne modifiee). |

Aucun fichier financier, aucun workflow, aucun secret, aucun binding, aucun
Worker de paiement touche.

---

## 6. Resultats de tests — executes localement, aucune production

Commandes et resultats reels :

```
npm test       -> exit 0 (suite complete, 3108 lignes de sortie)
npm run validate -> exit 0 ("BOT-WOW validation PASS")
git diff --check -> exit 0
node scripts/check-agent-state.mjs -> "AGENT STATE : OK", exit 0
```

Tests cibles, un par un :

```
node tests/telemetry.test.mjs                             -> exit 0
node tests/telemetry-source-allowlist.test.mjs            -> exit 0
node tests/telemetry-checkout-abandoned-contract.test.mjs -> exit 0
node tests/funnel-abandonment.test.mjs                    -> exit 0
node tests/funnel-coverage.test.mjs                       -> exit 0
node tests/funnel-dedup.test.mjs                          -> exit 0
node tests/funnel.test.mjs                                -> exit 0
node tests/conversion-path.test.mjs                       -> exit 0 (apres regeneration du stamp)
node tests/test-wiring-coverage.test.mjs                  -> exit 0
```

**Verification exigee : les tests sont-ils reellement executes par `npm test` ?**
Oui, et c'est verifie mecaniquement par `tests/test-wiring-coverage.test.mjs` :
tout fichier `tests/*.test.mjs` doit etre cite dans `scripts.test` (hors
allow-list documentee). Le nouveau test est cable dans la chaine `test` et
dans `test:telemetry` ; le garde-fou passe (exit 0). La CI (`pages.yml`,
`ui-quality.yml`, `validate.yml`) execute `npm test` sur chaque PR.

**Note de precision sur le scenario "evenement incomplet rejete"** : le contrat
reel est l'inverse de l'intitule. Un `checkout_abandoned` incomplet (props
absent, nul ou vide) est **accepte** (202) et stocke avec `step='unknown'` —
c'est volontaire : le client peut emettre sans etape connue. Ce qui est
**rejete** (400, aucune ecriture), c'est une etape *mal formee* : caracteres
interdits, plus de 32 caracteres, type non chaine, ou texte libre contenant un
email. Les deux comportements sont verrouilles par des assertions explicites
(`abandon incomplet (props absent/nul/vide) : accepte 202` et
`abandon : etape invalide refusee (4 cas)`).

---

## 7. Mini-test d'entonnoir — abandon / fermeture normale / onglet / paiement

Verrouille par `tests/telemetry-checkout-abandoned-contract.test.mjs`, section
B, sans reseau :

| scenario | comportement verifie |
|---|---|
| **abandon** | `checkout_requested` puis `pagehide` => **un seul** `checkout_abandoned`, portant l'etape du CTA, emis apres la demande, avec seulement `step` + parcours anonyme + provenance. |
| **fermeture normale** | parcours sans intention d'achat (`cta_click`) puis `pagehide` => aucun `checkout_abandoned`. |
| **changement d'onglet** | le client n'ecoute que `pagehide` (unique ecouteur de fenetre enregistre) : aucun evenement n'est emis sur un `visibilitychange`. |
| **double sortie** | un second `pagehide` ne reemet pas l'abandon (un seul au total). |
| **paiement reellement confirme** | `payment_confirmed` / `payment_failed` / `delivery_sent` / `checkout_created` envoyes par le navigateur sont **refuses** par le collecteur (400, aucune ecriture) : une conversion ne peut pas etre fabriquee depuis le navigateur. |
| **unicite d'emission** | aucun evenement n'est emis deux fois dans une session complete (regression du double envoi). |

---

## 8. Plan de publication — NON EXECUTE (humanGate)

### 8.1 Prerequis

1. Autorisation explicite du proprietaire de publier le Worker (ce rapport +
   l'issue #271 valident la preparation ; l'ordre de deploiement reste humain).
2. `wrangler` authentifie (4.127.1 confirme localement).
3. Aucun secret ni binding a modifier : `TELEMETRY_SALT` et `TELEMETRY_DB`
   (`botwow-analytics`, `935b0632-d712-4266-bece-028c70b545be`) sont deja en
   place et ne changent pas.
4. Relever la version en service AVANT publication :
   `npx wrangler deployments list -c telemetry-worker/wrangler.toml`
   (attendu : version #6 `bc13f3bc-0851-4eea-be8b-39053696b65f`).

### 8.2 Commande exacte

Depuis la racine du depot, sur le SHA merge :

```
npx wrangler deploy -c telemetry-worker/wrangler.toml
```

**SHA a publier** : SHA du merge commit de cette PR sur `main`
(a reporter ici au moment du deploiement). La version creee sera #7.

### 8.3 Version precedente et rollback

- Version precedente (cible de rollback) : **#6**
  `bc13f3bc-0851-4eea-be8b-39053696b65f`
  (deploiement `34e5215a-e433-4bf8-99d5-9b728a4243cf`, 2026-10-25T22:01:50Z).

Rollback :

```
npx wrangler rollback bc13f3bc-0851-4eea-be8b-39053696b65f -c telemetry-worker/wrangler.toml -y
```

ou, si le rollback de version est indisponible, republier la version #6 depuis
son code source d'origine (le blob `53ff032...` est la source actuelle ; la
version #6 correspond au `telemetry-worker/index.js` du 2026-10-25, recuperable
par `git log --before 2026-10-25 -- telemetry-worker/index.js`).

### 8.4 Verifications post-deploiement (dans cet ordre)

1. **Version** : `npx wrangler deployments list -c telemetry-worker/wrangler.toml`
   => nouvelle version #7, 100 % du trafic, deploiement recent.
2. **Bundle** : relire le contenu du script par API Cloudflare (GET seulement)
   et confirmer que `checkout_abandoned` **est present** dans le code servi,
   avec `checkout_requested` et `invalid_event`.
3. **Acceptation reelle, sans polluer les statistiques** : un POST unique
   marque test, avec reference, sur `/api/track` :
   `{"v":1,"event":"checkout_abandoned","page":"/buy.html","lang":"en","props":{"step":"buy_form"},"test":true,"ref":"abandon-postdeploy-001"}`
   => reponse **202** `{"ok":true,"stored":true}` et une ligne en base avec
   `test=1` et `ref='abandon-postdeploy-001'` (donc exclue des statistiques).
4. **Non-regression des refus** : `payment_confirmed` depuis le navigateur =>
   toujours 400 ; evenement inconnu => 400 ; methode GET => 405.
5. **Absence de PII** : `SELECT` des lignes
   `ref='abandon-postdeploy-001'` : aucune colonne ne contient d'email, de nom
   ou d'identifiant de commande.
6. **Cote client** : verifier que la page sert le nouveau stamp `625a9dcd`
   (assets regeneres dans cette PR) et que `analytics.js` ne produit plus de
   double emission.

### 8.5 Criteres de succes / de retour arriere

**Succes** : version #7 a 100 % ; bundle contenant `checkout_abandoned` ;
POST de teste marque accepte (202) et relu en base ; refus des evenements de
conversion navigateur confirmes ; aucune regression sur `checkout_requested`.

**Retour arriere (declencheur)** : 5xx sur `/api/track`, refus d'un evenement
legitime, erreur d'ecriture D1, ou bundle sans `checkout_abandoned`.
Action : `wrangler rollback` vers #6, puis reverifier les points du 8.4.

---

## 9. Hors perimetre / blocages

- **Deploiement Worker** : `humanGate=true`, non execute. Cette PR prepare
  uniquement.
- **Deploiement Pages** : necessaire pour servir le correctif client (double
  envoi) et le nouveau stamp ; declenche normalement par la CI au merge de
  cette PR, sans action humaine supplementaire.
- Chaine de paiement Stripe (0 webhook, cle absente, paiement 9 EUR a
  rembourser) : inchangee, hors perimetre de cette mission.
- Aucun POST vers la production, aucune ecriture D1/R2, aucune lecture de
  secret n'ont ete effectues pendant la preparation.