# Rapport final — missions de croissance 2026-12-06

Missions couvertes par ce rapport :

- `BOTWOW-8H-GROWTH-OPENBROWSER-20261206` (navigation réelle, cycles A/B/C) — checkpoints C0→C20 du journal.
- `BOTWOW-CONTINUOUS-GROWTH-8H` (SEO sitemap, maillage interne, page de retour, aperçu de partage) — checkpoints C21→C31.

Les deux partagent le même journal horodaté (`8h-journal.md`), la même règle de
preuve et les mêmes interdits.

---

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

---

*Rédigé à partir du journal horodaté (`8h-journal.md`, C0→C31) et des preuves
conservées. Statuts tenus séparés jusqu'au bout : CODE / COMMIT / PUSH / PR /
CI / MERGE / DEPLOY / LIVE.*
