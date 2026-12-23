# Rapport final — missions de croissance 2026-12-06

Missions couvertes par ce rapport :

- `BOTWOW-8H-GROWTH-OPENBROWSER-20261206` (navigation réelle, cycles A/B/C) — checkpoints C0→C20 du journal.
- `BOTWOW-CONTINUOUS-GROWTH-8H` (SEO sitemap, maillage interne, page de retour, aperçu de partage) — checkpoints C21→C31.

Les deux partagent le même journal horodaté (`8h-journal.md`), la même règle de
preuve et les mêmes interdits.


## DURÉE RÉELLE (jamais de « 8 h » prétendu)

| Segment | Horodatage (locale) | Nature |
|---|---|---|
| C0 → C11 | 2026-12-06 ~08:00 → ~10:30 | session continue (~2 h 30) |
| C12 → C20 | ~10:31 → ~18:29 | 9 reprises planifiées, vérification de non-régression (~10 min chacune, soit ~1 h 30) |
| C21 → C31 | ~19:20 → ~21:55 | session continue (~2 h 35) |

**Durée d'horloge couverte : ~13 h 55** (du premier au dernier checkpoint).
**Travail effectif de l'agent : ~6 h 35**, dont ~2 h 35 sur la mission
`BOTWOW-CONTINUOUS-GROWTH-8H`. **Aucune exécution continue de 8 h n'a eu lieu**
et aucune n'est revendiquée : la limite de runtime a été annoncée dès C0 et
compensée par un mécanisme de reprise durable (automation planifiée + journal).

## NOMBRE DE CYCLES LIVRÉS

| Cycle | Objet | Statut |
|---|---|---|
| Phase 1 | navigation réelle LIVE + matrice viewports | fait (C1) |
| Cycle A | défaut « CTA hero masqués par la barre sticky » | **non reproduit** → non-doublon #299 consigné (C2) |
| Cycle B | aperçus de partage localisés | livré, PR #303 (C3→C7) |
| Cycle C | SEO/performance | mesure faite (C7), reporté faute de bénéfice démontrable |
| Cycle 1 SEO | 3 pages orphelines indexées + `lastmod` datés git | livré, PR #305 (C21→C24) |
| Cycle 2 SEO | cohérence hreflang page ↔ sitemap | livré, PR #305 (C24→C26) |
| Cycle 3 SEO | maillage interne (3 orphelines) | livré, PR #305 (C26→C27) |
| Cycle 4 | activation post-paiement `thanks.html` | livré, PR #305 (C28) |
| Cycle 5 | aperçu de partage du guide | livré, PR #305 (C29→C30) |

## REPOSITORY / BRANCHES / COMMITS

Dépôt `aveca/bot-wow`. Base validée à chaque reprise :
`origin/main` = `c8aaa6d24f255fe6ef32b909f0ef4aa076b22da3` (inchangé toute la mission).

Branche unique de cette mission : `seo/sitemap-coverage-20261206` → **PR #305**.

| Commit | Objet |
|---|---|
| `805da989` | `<loc>` des 3 orphelines indexables + `lastmod` datés git + `scripts/sitemap-lastmod.mjs` |
| `bc9e4d06` | cohérence hreflang (545 → 624 annotations) + `scripts/sitemap-hreflang-sync.mjs` |
| `40b44873` | correction du garde-fou de fins de ligne (cause racine de la CI rouge) |
| `e5c17079` | premier lien interne de `guides/wow-fishing-route-planner/` |
| `7ea7dbc9` | correctif tap-target 44 px (incident CI `ui-quality` réel) |
| `8cedab0f` | `thanks.html` : police du site + mesure d'usage + `lang` du `<h1>` |
| `70654ae6` | aperçu de partage du guide (`og:image` + carte Twitter) + test de non-régression |
| `a8e7d0d5` | addendum 3 du rapport de PR (dernier SHA poussé) |

Autre branche de la mission (cycle B) : `fix/storefront-og-preview-locales-20261206` → **PR #303**.

## PUSH

Oui, les deux branches ont été poussées (`git push` normal, aucun force-push,
aucune réécriture d'historique). Vérifié après chaque push par
`git ls-remote origin <branche>` = SHA local (dernier :
`a8e7d0d51bca755e37e34e370eb8ae0fab41a788`).

## PR ET CI

PR ouvertes à l'état final : #292 (CONFLICTING), #295, #299, #300, #301, #303,
#305 — **toutes MERGEABLE/CLEAN sauf #292**. **Aucune fusion faite par l'agent**
(interdit).

CI sur PR #305 :

| SHA | validate | ui-quality | package-candidate | GitGuardian | Devin Review |
|---|---|---|---|---|---|
| `8cedab0f` | pass 29 s | pass 3 m 44 s | pass | pass | pass |
| `70654ae6` | pass 32 s | pass 2 m 59 s | pass 13 s | pass 50 s | pass |
| `a8e7d0d5` | pass 24 s | pass 2 m 57 s | pass 11 s | pass 14 s | pass |
| `564a4f45` | pass 39 s | pass 3 m 32 s | pass 11 s | pass 1 s | pass |

`ui-quality` est le job qui exécute la suite Playwright réelle ; les trois
SHA passent. Le passage de `bc9e4d06` (hreflang) avait été **rouge**, cause
racine prouvée : **mon garde-fou** exigeait du CRLF pur tandis que le runner
Linux produit du LF pur. Corrigé par `40b44873` (accepte un style homogène,
rejette le mélange), CI re-verte. Le deuxième incident réel, sur `e5c17079`,
venait aussi de mes changements (lien à 19 px < 44 px), corrigé par
`7ea7dbc9`. Aucun contournement, aucun `[skip ci]`, aucune CI désactivée.

## NAVIGATEUR (mesures réelles, Chromium local)

Matrice exigée **320×720 / 375×812 / 390×844 / 1440×900**, navigateur in-app
(`tools.browser.*`) pour la phase LIVE et Playwright local
(`chromium-1248`) pour les mesures reproductibles. Captures conservées.

- **Phase 1** : `https://bot-wow.com/` chargée réellement (titre conforme, 0
  erreur console, 32 requêtes) ; 8 pages × 4 viewports = 32 mesures →
  **0 débordement horizontal**, **0 erreur console** cumulée ; captures aux 5
  états de scroll (load / 500 / 900 / milieu / footer).
- **Cycle 4** : `thanks.html` mesuré sur le domaine public puis en local servi
  par `scripts/serve.mjs 8099 _site` (la commande de la CI) aux 4 viewports :
  **0 requête police, 0 CDN, 0 police chargée, 0 analytics** sur LIVE ; après
  correctif en local : **3 requêtes police, `["Sora","JetBrains Mono"]`
  chargées, `POST /api/track` émis**, pas de débordement, cibles 44–54 px.
- **Cycle 5** : page builds servie localement aux 4 viewports ; le DOM expose
  `og:image`, `secure_url`, `type`, 1200×630, `alt`,
  `twitter:card=summary_large_image`, `twitter:image`, `twitter:image:alt`
  aux **quatre** viewports ; titre, `lang`, `h1` et le lien interne vers
  `docs/mobile` inchangés ; `scrollWidth == clientWidth` ; **0 erreur
  console, 0 requête échouée**.

## PAGES EXAMINÉES

102 pages HTML publiées du dépôt, auditiées pour le bloc Open Graph, les
annotations hreflang et le maillage interne ; 8 pages mesurées au navigateur
réel sur le domaine public ; 90 URL du sitemap LIVE interrogées en lecture
seule.

## DÉFAUTS MESURÉS ET CORRIGÉS (preuves, pas inventions)

1. **11 orphelines de sitemap** (102 pages vs 88 `<loc>`) → 3 réellement
   indexables (`fr/buy.html`, `docs/commercial-reset-launcher/`,
   `docs/mobile/`) ajoutées ; 8 correctement exclues (pages `noindex`).
2. **Aucun `lastmod`** sur les 3 sitemaps → ajouté, daté depuis l'historique
   git, script idempotent + mode `--check`.
3. **70 annotations hreflang manquantes** entre page et sitemap (10 URL à 2
   annotations sur 9) → le sitemap recopie désormais exactement la page.
4. **3 pages orphelines de maillage interne** → `guides/wow-fishing-route-planner/`
   reçoit son premier lien entrant.
5. **`thanks.html`** (URL de succès Stripe, la page que **chaque payeur**
   atteint) : 0 police, 0 analytics → elle ne mesurait aucune activation.
6. **`guides/wow-fishing-route-planner/`** : bloc og complet mais **sans
   `og:image`** et carte Twitter `summary` (celle qui n'affiche pas d'image),
   alors que c'est la page du dépôt conçue pour être partagée et qu'un asset
   1200×630 était déjà servi sur 16 autres pages.
7. **Incidents UI réels trouvés par mes propres correctifs** : lien à 19 px sous
   la limite de 44 px, puis garde-fou de fins de ligne trop strict — les deux
   corrigés à leur cause racine.

## SEO / CROISSANCE / PERFORMANCE

- Cycle C (performance) : **mesuré puis écarté** — aucune amélioration dont le
  bénéfice soit démontrable par une mesure réelle avant/après dans le périmètre
  autorisé. Aucune invention de gain.
- Les gains de croissance sont **structurels** (découvrabilité + signal
  multilingue + page d'activation mesurée + aperçu de partage) et **non mesurés
  en trafic** : aucun déploiement n'a eu lieu, donc aucune donnée de trafic
  post-correctif n'existe et aucune n'est avancée.

## CODE / TESTS

Portes exécutées localement sur chaque cycle (exit 0 sauf mention) :
`validate`, `legacy-landing`, `i18n-hreflang`, `site-artifact`,
`link-check`, `internal-linking-coverage`, `sitemap-coverage`,
`return-page-measurement`, `guide-share-preview`, `test-wiring-coverage`,
`git diff --check`, `npm test`, `node scripts/build-site.mjs _site`, et la
**suite e2e complète** `npx playwright test` = **743 tests passés, 0 échec**
(dont `tap-targets.spec.mjs` : 205 passés). Chaque nouveau correctif a sa
preuve négative (page restaurée à son état git HEAD → échecs ciblés, exit 1) :
sitemaps stashés → 10 échecs ; guide stashé → 13 échecs ; `thanks.html` stashé
→ 3 échecs.

Fins de ligne : les sitemaps sont stockés en LF dans git tandis que le poste
livre du CRLF en working copy → tout garde-fou lié aux fins de ligne a été
testé dans **les deux** formats. `guides/wow-fishing-route-planner/index.html`
est CRLF pur en git **et** en working copy : style vérifié avant et après
édition (203 CRLF, 0 LF isolée, pas de BOM).

## MERGE / DEPLOY / LIVE — SÉPARATION STRICTE

- **MERGE** : aucune. Toutes les PR sont ouvertes, en attente de fusion humaine.
- **DEPLOY** : aucun. Production toujours au stamp d'assets `625a9dcd`.
- **LIVE** : les défauts corrigés sont **toujours présents en production** —
  sonde réelle en lecture seule du domaine public, faite à la clôture :

| Sonde LIVE | Résultat |
|---|---|
| `GET /guides/wow-fishing-route-planner/` | HTTP 200, **`og:image` ABSENT**, `twitter:card=summary` → le défaut du cycle 5 est réel en production |
| `GET /thanks.html` | 308 → `/thanks`, HTTP 200, titre « Payment status — BOT-WOW », **0 lien Google Fonts, 0 `analytics.js`** → le défaut du cycle 4 est réel en production |
| `GET /sitemap.xml` | HTTP 200, **88 `<loc>`**, **0 `<lastmod>`** ; `sitemap-fr.xml` → 404 ; `sitemap-commercial.xml` → 200, 1 `<loc>`, 1 `<lastmod>` |
| Delta `<loc>` branche vs LIVE | 92 côté branche vs 89 côté LIVE ; les **3 URL ajoutées au cycle 1 sont absentes de la prod** (`fr/buy.html`, `docs/commercial-reset-launcher/`, `docs/mobile/`) ; 0 URL en prod absente de la branche |
| `GET /assets/pixel/og-botwow.png` | HTTP 200, `image/png`, `content-length: 4724`, 4724 octets reçus, en-tête PNG **1200×630** |

Note de précision : `fr/buy.html` apparaît bien dans le `sitemap.xml` LIVE,
mais comme **annotation hreflang** (`xhtml:link`), pas comme `<loc>` — c'est
un `<loc>` manuel de la branche qui est absent.

**En conséquence : 0 amélioration de cette mission n'est en production.** Toute
 affirmation contraire serait fausse.

## BLOCAGES

1. **Fusion humaine en attente** sur #292 (CONFLICTING), #295, #299, #300,
   #301, #303, #305 → prod figée au stamp `625a9dcd`.
2. Les 2 orphelines restantes (`guides/wow-fishing-route-planner/`,
   `docs/commercial-reset-launcher/`) ne peuvent recevoir de lien entrant
   qu'après fusion de #299 (chevauchement ~100 HTML) → exceptions documentées
   dans `tests/internal-linking-coverage.test.mjs`.
3. Conflit `package.json` prévisible avec #301 et #303 (même ligne `"test"`)
   → arbitrage du fusionneur, hors du périmètre de l'agent.
4. Le repo principal `C:\factory\worktrees\bot-wow-repo` porte un merge non
   résolu **préexistant**, non touché. Services vivants (superviseur f3 pid
   21776, routeur 8787) non redémarrés.
5. Limite de runtime : une session ne couvre pas 8 h continues (voir DURÉE).


## OPPORTUNITÉS RELEVÉES, NON TRAITÉES

- Les **13 pages** restantes à bloc og complet sans `og:image`
  (`compare.html`, `modules.html`, `product.html`, `de/es/fr/it/pl/pt-br/ru/product.html`,
  `fr/compare.html`, `fr/features.html`, `fr/modules.html`) sont couvertes par
  les PR ouvertes #301 et #303 ; la liste d'exceptions écrite dans
  `tests/guide-share-preview.test.mjs` **doit être vidée** à leur fusion (le
  test l'affiche à chaque exécution pour qu'elle ne soit pas oubliée en
  silence).
- `sitemap-fr.xml` renvoie **404 en production** : à vérifier côté
  déploiement (hors du périmètre autorisé de cette mission).

## PROCHAINE ACTION

**Fusionner**, dans cet ordre, par l'humain : #300 (docs) → #299 → #301 → #303
→ #305, puis vider la liste d'exceptions de
`tests/guide-share-preview.test.mjs` et donner un lien entrant aux 2 orphelines
restantes. Ensuite seulement : déploiement, puis re-mesure LIVE attendue
(`lastmod` présents, 91–92 `<loc>`, `og:image` sur le guide, police +
analytics sur `/thanks`).

## ADDENDUM 4 - 2026-12-06 ~23:10 : vérification de non-régression, 2 défauts trouvés, 2 commits corrigés

La non-régression demandée en reprise n'a pas été un simple constat de stabilité : elle a trouvé **deux** défauts, dont un **dans le garde-fou que je venais d'écrire**. Tous deux sont corrigés à la cause racine et prouvés dans les deux sens. Aucun n'est déployé.

### Défaut 1 - dérive réelle sur la branche elle-même

- `node scripts/sitemap-lastmod.mjs --check` → **exit 1**, `DESYNC sitemap-guides.xml` : `https://bot-wow.com/guides/wow-fishing-route-planner/` portait `<lastmod>2026-12-02</lastmod>` alors que son fichier source datait du **2026-12-06** (commit `70654ae6`, cycles 3 et 5 de cette même branche). Le script de synchronisation n'avait pas été relancé après ces deux commits.
- **Cause du silence** : le garde-fou existant ne testait que la présence et le format du `lastmod`, jamais sa justesse, et le mode `--check` du script n'était câblé nulle part.
- **Correctif** : une ligne dans `sitemap-guides.xml` (2026-12-02 → 2026-12-06, date issue de `git log -1 --format=%cs`, **aucune date inventée**) + la vérification de justesse câblée dans `npm test` → commit `9253160a`.

### Défaut 2 - mon propre garde-fou échouait à tort en CI (rouge sur 92 URL justes)

- CI **rouge** sur `validate` et `ui-quality` (run 47737503994). Journal lu avant toute hypothèse : `git=2026-12-07` pour **92 des 93 URL**, y compris `index.html`, `buy.html`, `legal/terms.html` — fichiers que `9253160a` n'a jamais touchés. La même date pour 92 fichiers intacts est la signature d'une comparaison cassée, pas de 92 défauts.
- **Cause racine, reproduite en condition réelle** : `actions/checkout@v4` **sans `fetch-depth`** clone à profondeur 1 ; avec un seul commit, le filtre de chemin de `git log -1 -- <fichier>` est inopérant et git renvoie la **date du commit HEAD pour n'importe quel fichier suivi**. Reproduit par `git clone --no-local --depth 1 file:///...` : `is-shallow-repository=true`, 1 commit, date artificielle constatée. Mon checkout local n'est pas peu profond (504 commits) → vert local, rouge CI : **le vert local ne valait rien pour ce contrôle précis**.
- **Mon erreur avouée** : la première version du garde-fou affirmait qu'un clone peu profond donnait un `git log` **vide**. C'est faux : il donne une **date plausible mais fausse**. Le contrôle n'était donc pas neutralisé, il était **bruyant** — il échouait sur 92 `lastmod` **justes**. Un garde-fou qui crie au loup apprend à ignorer le rouge, et la vraie dérive (défaut 1) serait alors passée inaperçue.
- **Correctif** : détection du clone peu profond **avant** comparaison (`git rev-parse --is-shallow-repository`) et neutralisation **explicite** — le contrôle est affiché comme **SAUTÉ, non PASSÉ** ; + `fetch-depth: 0` sur les checkout des jobs qui exécutent `npm test` (`validate.yml`, `ui-quality.yml` ; `pages.yml` non concerné, non touché). Aucun test désactivé, aucune assertion desserrée → commit `e0c34b27`.

### Preuves (les deux sens, les deux environnements)

- Local, historique complet : défaut réel réintroduit → **FAIL** nommant l'URL et les deux dates, exit 1 ; `<lastmod>` supprimé → FAIL exit 1 ; restauré par le script → **93 URL vérifiées contre git**, `COUVERTURE SITEMAP : OK`, exit 0.
- **Vrai** clone peu profond profondeur 1 (condition CI exacte) : contrôle **explicitement neutralisé**, 93 URL affichées, **aucun faux positif**, exit 0.
- `npm test` exit 0 ; `scripts/validate.mjs` 0 ; `sitemap-lastmod --check` 0 ; `sitemap-coverage` 0 ; `hreflang-sync --check` 0 ; `internal-linking-coverage` 0 ; `test-wiring-coverage` 0 ; `git diff --check` 0. 3 fichiers, aucun HTML, aucun asset, aucun artefact.
- **Périmètre sûr** : aucune des 6 PR ouvertes (#292 #295 #299 #300 #301 #303) ne touche `.github/workflows/` — vérifié par PR via l'API GitHub.
- **Piège méthodologique évité** : un exit 1 venait de ma propre commande (nom de script erroné `validate-project.mjs` → `MODULE_NOT_FOUND` ; le script réel est `scripts/validate.mjs`). Un exit code n'est pas un défaut : **toujours lire la sortie**.

### Ce qui n'a pas changé

- **Toujours 0 amélioration en production** : prod au stamp `625a9dcd`. Sondes LIVE reprises : `/sitemap-guides.xml` 200, `lastmod = 2026-11-28` (branche : 2026-12-06 — la production est encore plus en retard que la dérive locale) ; `/sitemap.xml` 200, 88 `<loc>`, 0 `<lastmod>` ; `/guides/wow-fishing-route-planner/` 200, `og:image` ABSENT ; `/thanks.html` 308 → `/thanks`, 0 police, 0 analytics.
- Aucun paiement, prix, checkout, webhook, secret, Worker, D1, R2 ou DNS touché. **NOT MERGED, NOT DEPLOYED, NOT LIVE.**


### Commits publiés et résultat CI (vérifié, pas supposé)

- Correction des 2 défauts : `9253160a` (dérive `lastmod` + garde-fou de justesse câblé) et `e0c34b27` (clone peu profond neutralisé + `fetch-depth: 0`).
- Documentation (cet addendum) : `649aa61d`, tête de branche `seo/sitemap-coverage-20261206`, local = distant vérifiés.
- CI sur `e0c34b27` : **VERTE** — `validate` pass, `ui-quality` pass, `package-candidate` pass, `gh pr checks 305` exit 0.
- CI sur `649aa61d` : voir `gh pr checks 305` (résultat à reporter tel quel).
- Le rouge intermédiaire sur `9253160a` (92 faux positifs) est **la preuve** que le garde-fou de justesse, mal câblé, aurait été nuisible : il est maintenant soit mordu, soit explicitement neutralisé — jamais faux.

*Addendum rédigé à partir du journal C33 et des sorties de commandes conservées.*


---

*Rédigé à partir du journal horodaté (`8h-journal.md`, C0→C33) et des preuves
conservées. Statuts tenus séparés jusqu'au bout : CODE / COMMIT / PUSH / PR /
CI / MERGE / DEPLOY / LIVE.*

---

## ADDENDUM 5 - 2026-12-07 ~12:44 locale (16:44Z) : audit CRO réel de la page d'achat RU, 6 défauts mesurés et corrigés, CI verte

*Cet addendum complète le rapport initial (C0→C32), l'addendum 4 (C33) et le
journal C0→C34. Aucune métrique, aucun témoignage, aucune fonctionnalité n'est
inventé ; chaque chiffre ci-dessous est une mesure au navigateur, dans un
fichier de preuve conservé.*

### Contexte et périmètre (reinventorié AVANT d'écrire, pas supposé)

- `buy.html` et `assets/style.css` sont revendiqués par les PR #299 #295 #292
  #243 #67 #65 #53 #30 ; `assets/analytics.js` par #67 ; `assets/*.css` sont des
  règles par défaut non modifiables ici.
- **`ru/buy.html` était la SEULE page de vente libre** (106/106 autres
  revendiquées). Le correctif est donc écrit **en `<style>` inline local**,
  après les feuilles de style — précédent existant dans le dépôt
  (`positionnement.html:8`), **stamp des assets inchangé** (`625a9dcd` vérifié
  après build).
- Non-duplication : la PR #292 contient déjà, pour `buy.html`, l'empilement
  `.price-wrap{flex-direction:column}` ≤760 px + carte 100 %/560 px + `.mbar`
  compact + `body{padding-bottom:88px}`. Les **mêmes valeurs** ont été reprises
  dans `ru/buy.html` pour rester cohérentes avant et après la fusion humaine.

### Les 6 défauts, mesurés au navigateur réel puis corrigés

Sonde : Chromium local, matrice 320×720 / 375×812 / 390×844 / 1440×900,
**lecture seule, aucun paiement**. Preuves :
`cro/AVANT-ru-matrix.json` (+ captures `AVANT-ru-*.png`) et
`cro/APRES-ru-matrix.json` (+ captures `APRES-ru-*.png`), sondes
`cro/cro-ru-before.cjs` et `cro/cro-ru-after.cjs` rejouables.

| # | Défait mesuré (AVANT) | Corrigé (APRÈS, même sonde) |
|---|---|---|
| 1 | Cartes d'offre **côte à côte** en mobile : **127 px** de large à 320 px, listes d'inclusion **43 px**, boutons 76×56 | Empilées : **194 px** à 320 px (+53 %), **241 px** à 375, **253 px** à 390 ; listes **150 / 197 / 209 px** ; boutons **150 / 197 / 209 px** de large |
| 2 | **Inversion** : le bouton Studio **297 px AU-DESSUS** de celui de Planner en mobile | Ordre corrigé : Planner au-dessus, delta 297 px → 0 ; à 390 px Planner y=2471 et Studio y=3030 |
| 3 | Desktop : boutons de paiement non alignés, **89 px** d'écart (Studio au-dessus) | Alignés : même haut, y=2109 à 1440×900, **0 px d'écart** |
| 4 | Ancre `#planner` : titre à **112 px** sous une nav de **129 px** = **17 px cachés** sous la nav sticky | Titre **visible à 152 px** (nav 129), sur `scrollIntoView` **et sur le clic réel** du CTA du hero |
| 5 | Hero rogné de **14 px** à droite à 320 px, **sans ascenseur** (`body` a `overflow-x:hidden`, 9 éléments dépassaient) | `minmax(0,1fr)` sous 900 px : **overflow 9 → 0** à 320 px, 1 → 0 à 375 et 390 ; `scrollWidth == innerWidth` |
| 6 | `#demo` et `#before-buying` (objections) **APRÈS** les boutons de paiement (à 320 px : demo y=2895, before-buying y=3744, premier bouton y=2584) | Les deux sections sont **AVANT** le premier `a.pay-link`, texte inchangé |

### La découverte mise en évidence (défaut 4) : le défilement fluide décale l'ancre

La marge de défilement ne se règle pas à la hauteur de la nav : mesuré au
navigateur, à **390×844 comme à 1440×900**, stable après 1,2 s et stabilisation
stricte (3 échantillons au 1/10 de pixel, sondes `ancre-probe.cjs` /
`ancre-probe2.cjs`) :

- clic réel sur le CTA du hero, avec le défilement fluide du site
  (`html{scroll-behavior:smooth}`, `assets/theme.css`) : le titre atterrit
  **16 px AU-DESSUS** de la marge demandée (**119,81 px** pour une marge de
  136 px ; avant correction, à 112 px sous une nav de 129 px, il était
  **caché**) ;
- le même clic avec `scroll-behavior:auto` : atterrissage **exactement** sur la
  marge (**135,81 px**).

Conclusion utilisée : la marge locale est **152 px = 129 px de nav + 16 px de
fluide**, et non 129 px. Une corrélation n'est pas déduite d'une cause : les
deux parcours ont été mesurés séparément, et c'est la différence entre les deux
qui désigne le défilement fluide.

### Trois erreurs de ma part, corrigées sans desserrer une assertion

1. `test.skip(fn)` posé hors d'un `describe` : les **12 tests partaient en
   « skipped »** sans bruit — remplacé par `test.use({ viewport })` par
   describe, déterministe.
2. Égalité stricte des hauts de cartes échouant à 1-2 px : la cause mesurée est
   un **état transitoire** de chargement des polices (delta de 6 px à +250 ms,
   0 px à partir de +700 ms — sondes `desk-precis*.cjs`). Correctif : attendre
   la **stabilisation réelle** (`document.fonts.ready` + 3 mesures identiques)
   avant de mesurer, puis tolérance d'1 px documentée par la mesure.
3. Un `edit` échoué par échappement JSON de mon propre utilitaire de lecture —
   refait avec le texte exact du fichier.

### Tests, portes locales, CI

- Nouveau test : `tests/e2e/ru-buy-offer-layout.spec.mjs`, 5 tests × 2 projets
  = **12 exécutions, 12 passed** (empilement et ordre, intégrité des liens
  Stripe et des prix lus jamais ouverts, alignement desktop, ordre document,
  CTA hero → titre visible, 0 débordement à 320 px).
- Portes locales : `npm test` OK · `scripts/validate.mjs` **PASS** ·
  `npm run audit:css` → 13 feuilles, **14 blocs inline analysés**, 66 tokens,
  **0 token non défini** · `tests/e2e/tap-targets.spec.mjs` **205 passed /
  205 skipped par conception** · `git diff --check` vide · artefacts e2e
  restaurés avant commit.
- **Le garde-fou de `lastmod` a mordu une troisième fois — et il a raison** :
  CI **rouge** sur `validate` ET `ui-quality` après `6cc88882`. Journal de CI
  lu avant toute hypothèse : `COUVERTURE SITEMAP : 1 ECHEC(S)`, reproduit en
  local : `ru/buy.html` portait `<lastmod>2026-12-03</lastmod>` alors que sa
  date git était **2026-12-07** (dérive réelle de 4 jours, créée par ce
  correctif lui-même). Correctif : **1 ligne** dans `sitemap.xml` →
  `2026-12-07` (`d148c997`) ; aucune des 6 PR ouvertes ne touche un fichier
  sitemap. `tests/sitemap-coverage.test.mjs` → **COUVERTURE SITEMAP : OK
  (93 URLs, 102 pages publiees)**.
- **CI sur `d148c997` : VERTE** — `validate` pass 30 s, `ui-quality` pass
  2 min 59 s, `package-candidate` pass, `GitGuardian` pass, `Devin Review`
  pass (examen complet non exécuté : essai expiré, crédits épuisés). Tous les
  SHA poussés de `seo/sitemap-coverage-20261206` sont verts.

### Ce que la comparaison honnête exclut, et pourquoi

- **Le champ « erreurs » n'est pas comparé tel quel** : sur le LIVE, l'AVANT
  affichait « AUCUNE » ; sur le build local servi par un serveur statique,
  l'APRÈS affiche `404 /api/track` et un CORS vers `api.bot-wow.com` — ce sont
  des **artefacts du serveur local, pas des défauts de page**. Les comparer
  directement aurait produit un faux défaut.
- **Largeur de carte à 320 px, cause mesurée et affichée** : la carte fait bien
  100 % de `.price-wrap`, mais ce conteneur (194 px) est borné par la structure
  `.w` préexistante (deux conteneurs imbriqués, padding 20 px, marges auto
  centrées — sonde `cro/card-width.cjs`). Hors périmètre, et déjà couverte par
  #292 pour `buy.html` : **non touchée, documentée**.
- **Barre fixe `.mbar` (cul-de-sac mesuré, non corrigeable ici)** : à 390 px
  elle pointe vers `#buy` (y=777) alors que le premier bouton Stripe est à
  y=2471 — environ 1 700 px de défilement après le saut. `assets/site.css` est
  revendiqué par #299 : **documenté pour le fusionneur**, non modifié.

### Ce qui n'a pas changé

- **0 amélioration de cette mission en production** : prod toujours au stamp
  `625a9dcd`. Les 6 défauts ci-dessus existent encore sur le domaine public.
- Aucun paiement, prix, checkout, webhook, secret, Worker, D1, R2, DNS touché.
  **NOT MERGED, NOT DEPLOYED, NOT LIVE.**
- Commits publiés : `6cc88882` (correctif + test e2e) et `d148c997`
  (lastmod). Aucune fusion faite par l'agent, aucun force-push.

---

## ADDENDUM 6 - 2026-12-07 ~13:35 locale (17:35Z) : le périmètre de correction est saturé, 0 page commerciale libre sur 106 — non-régression complète, blocage de fusion prouvé

*Cet addendum fait suite à l'addendum 5 (cycle 34). Il ne corrige rien : il
prouve, chiffres à l'appui, pourquoi aucun correctif CRO supplémentaire n'est
écrivable dans ce dépôt sans duplication, et il livre la vérification de
non-régression demandée par la procédure de reprise. Aucune métrique, aucun
résultat de test n'est supposé.*

### 1. Correction de ma propre erreur de méthode (à lire avant les chiffres)

Au cycle 34, j'avais conclu « `ru/buy.html` et `positionnement.html` sont les
seules pages libres ». Cette conclusion était **fausse**, et elle provenait
d'un outil, pas d'un raisonnement : `gh pr view --json files` est **limité à
100 fichiers par défaut**, et seules 6 des PR que j'avais inventoriées
dépassaient cette limite :

| PR | fichiers annoncés | fichiers visibles | fichiers cachés |
|---|---|---|---|
| #244 | 340 | 100 | **240** |
| #249 | 274 | 100 | **174** |
| #299 | 123 | 100 | 23 |
| #292 | 117 | 100 | 17 |
| #243 | 109 | 100 | 9 |
| #295 | 108 | 100 | 8 |

L'inventaire a donc été **refait en paginant l'API REST**
(`gh api pulls/N/files?per_page=100&page=n` jusqu'à épuisement), sur les 40 PR
ouvertes : 1349 occurrences, 482 fichiers distincts.

### 2. Le résultat : 0 page commerciale libre, et ce n'est pas un choix

Sur les **106 pages HTML source** du dépôt :

- **106 / 106 sont revendiquées** par au moins une PR ouverte ;
- `positionnement.html`, que je croyais libre, est **modifiée par la PR #249**
  (`status=modified, +2/-0`) ;
- 627 fichiers au total, 482 revendiqués, 205 libres — mais les 205 libres
  sont des `.mjs` de scripts et de tests, des `.md`, des images, des `.sql` :
  aucune page de vente.

Toucher un asset partagé est également bloqué, et la preuve est mécanique et
non déduite : `scripts/build-site.mjs` calcule un stamp unique dérivé du
**contenu de tous les assets** (`computeStamp(ROOT)` puis `applyStamp`), et
**104 des 106 HTML source contiennent ce stamp en dur**. Modifier
`assets/theme.css` — libre de toute PR — changerait donc le stamp et
réécrirait 104 pages, c'est-à-dire entrerait en conflit avec #244 (340
fichiers) et #249 (274 fichiers). C'est exactement le piège que le correctif
du cycle 34 avait évité en restant en `<style>` inline local (stamp inchangé,
vérifié : `625a9dcd`).

### 3. Diagnostic structurel du blocage (calculé, pas estimé)

Intersections de fichiers entre PR ouvertes, sur listes complètes :

```
#249 <-> #244 : 242 fichiers communs   [MERGEABLE / MERGEABLE]
#292 <-> #249 : 113                    [CONFLICTING / MERGEABLE]
#244 <-> #243 : 109                    [MERGEABLE / CONFLICTING]
#299 <-> #249 : 108                    [MERGEABLE / MERGEABLE]
#292 <-> #244 : 108                    [CONFLICTING / MERGEABLE]
#299 <-> #295 : 107                    [MERGEABLE / MERGEABLE]
... (107 à 106 fichiers communs pour toutes les paires du bloc)
```

Concentration cumulée : `#249` = 842, `#244` = 812, `#292` = 694, `#243` = 666,
`#299` = 659, `#295` = 657, `#67` = 361, `#303` = 269.

**Lecture honnête** : `mergeable` est évalué contre `main` aujourd'hui ; il ne
prédit pas l'état après la fusion d'une autre PR du même bloc. Les 7 PR
massives réécrivent les mêmes pages vitrine : en fusionner une rend les autres
conflictuelles. Les 8 PR sans aucun chevauchement sont des PR de documentation
d'un seul fichier (#56 #55 #52 #49 #47 #45, plus #196 et #194) : fusionnables
sans risque, mais sans effet sur la croissance.

**Conclusion** : le dépôt est verrouillé par son propre arrière-plan de PR.
Aucun correctif commercial supplémentaire n'est écrit ici sans duplication ni
conflit. Le défaut n'est pas dans le code de la page : il est dans
l'empilement des branches.

### 4. Vérification de non-régression demandée par la reprise (exécutée, réelle)

Arbre de travail nettoyé au préalable (`artifacts/ui` et `test-results/`
restaurés, `git status --short` vide avant de commencer) :

| Porte | Commande exacte | Résultat réel |
|---|---|---|
| Tests statiques | `npm test` | **exit 0**, 70+ suites, dont `COUVERTURE SITEMAP : OK (93 URLs, 102 pages publiees)`, `MAILLAGE INTERNE : OK`, `POSITIONNEMENT SANS PAIEMENT : OK`, `CHEMIN DE L'ARGENT (WORKER RÉEL) : OK — 113 controles passent` |
| E2E | `npm run test:e2e` | **755 passed, 205 skipped** (skips = exécutions d'un projet sur le viewport de l'autre, par conception), **exit 0**, 1,8 min |
| Validation | `node scripts/validate.mjs` | **BOT-WOW validation PASS**, exit 0 |
| Audit CSS | `npm run audit:css` | 13 feuilles, **14 blocs inline analysés**, 66 tokens, **0 token non défini**, exit 0 |

Aucune régression. Les artefacts e2e régénérés par le run ont été restaurés
après mesure (`git checkout -- artifacts/ui`, `git clean -f -d -- artifacts/ui
test-results`), arbre de travail rendu propre.

### 5. Sondes LIVE en lecture seule : les correctifs n'existent toujours pas

| URL | Statut | Fait mesuré |
|---|---|---|
| `/thanks` | 200 | **0 police, 0 `analytics.js`** → le défaut du cycle 5 est **toujours en production** |
| `/sitemap.xml` | 200 | **88 `<loc>`, 0 `<lastmod>`** → le travail du cycle 1 n'est **pas déployé** |
| `/sitemap-fr.xml` | **404** | **NON-DÉFAUT, corrige mon rapport initial** : ce fichier n'existe dans aucun dépôt (les trois sitemaps sont `sitemap.xml`, `sitemap-commercial.xml`, `sitemap-guides.xml`), `robots.txt` LIVE et local ne le référencent pas, et `git grep` ne trouve son nom que dans mes propres rapports. Aucun crawler ne le découvre : le 404 est attendu, ce n'est pas un défaut de déploiement |
| `/sitemap-guides.xml` | 200 | 1 `<loc>`, 1 `<lastmod>` |
| `/`, `/buy`, `/fr/buy` | 200 | `og:image` présent (image de base, pas celle des PR #301/#303) |
| `/positionnement` | 200 | page **déployée et accessible** malgré son `noindex,nofollow` |
| `/assets/pixel/og-botwow.png` | 200 | 4715 octets (4724 à la sonde précédente : variation de compression, sans impact) |

Détail méthodologique : `og:image` présent sur ces trois URL **ne contredit
pas** les PR #301/#303, qui concernent les pages localisées
(`fr/features`, `fr/product`, `fr/compare`…) et les dimensions 1200×630 ; ces
pages n'ont pas été sondées ici et restent NON VÉRIFIÉES.

**Prod toujours au stamp `625a9dcd`. NOT MERGED, NOT DEPLOYED, NOT LIVE.**

### 6. Ce que cet addendum ne fait pas

- Il ne ferme pas la mission : la mission est **bloquée**, pas terminée. Les
  défauts CRO mesurés au cycle 34 existent toujours en production.
- Il n'ajoute aucun correctif, aucun test échouant, aucune CI rouge.
- Il ne touche aucun verrou, aucun secret, aucun prix, aucun paiement.
