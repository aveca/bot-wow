# Rapport final — mission `BOTWOW-COMPETITIVE-GROWTH-PIXELBUDDY-20261207`

**Objet de la mission** : battre PixelBuddy (pixelwowbot.com) sur le produit et la
conversion, par cycles prouvés (CAPTURE AVANT → DIAGNOSTIC → MODIFICATION →
TESTS → CAPTURE APRÈS → COMPARAISON → PREUVE → COMMIT), un seul objectif par
cycle, navigateur RÉEL obligatoire.

**Dépôt** : `aveca/bot-wow` — site `bot-wow.com`.
**Branche de travail** : `seo/sitemap-coverage-20261206` → **PR #305** (ouverte,
non fusionnée). Le dépôt principal `C:\factory\worktrees\bot-wow-repo` n'a pas
été touché.

---

## DURÉE RÉELLE (aucune durée inventée, aucun « 8 h » prétendu)

Horodatages **objectifs** (horodatages de commit git et horloge de session) :

| Segment | Horodatage (locale, UTC−4) | Nature |
|---|---|---|
| C37 — ouverture de mission | 2026-12-07 15:47 | reprise d'état + benchmark concurrent (2 campagnes navigateur, 19 URL) |
| Cycle 1 | commit `230cae43` à 16:17 | instrumentation de la mesure du guide |
| Cycle 2 | commit `cf96a9cd` à 16:48 | sommaire interne du guide |
| Cycle 3 | commit `6980748c` à 17:03 | CTA de proximité |
| Cycle 4 | commit `78c9c18c` à 18:26 | nouvelle page `guides/fish-without-a-bot/` |
| Clôture | 2026-12-07 18:50 | vérification de non-régression + ce rapport |

**Durée d'horloge de la mission : ~3 h 05** (15:47 → 18:50), mesurée aux
horodatages git, pas à une auto-estimation.

> **Correction anti-récurrence (consignée, pas masquée)** : le journal
> (`8h-journal.md`) portait des auto-estimations par segment totalisant ~5 h 05
> (~1 h 15 + ~1 h 10 + ~0 h 50 + ~0 h 45 + ~1 h 05). Les horodatages de commit
> ci-dessus prouvent que la durée réellement écoulée était plus courte : ces
> auto-estimations étaient gonflées. **Règle retenue : la durée d'une mission se
> dérive des horodatages git, jamais d'une estimation de session.** Aucune
> exécution continue de 8 h n'a eu lieu et aucune n'est revendiquée.

---

## COMPETITOR — PixelBuddy (pixelwowbot.com), mesuré au navigateur RÉEL

Preuves : `pixel2/bench2.json` (8 URL PixelBuddy × 2 viewports 390 et 375,
Chromium local), captures `pixel2/pix-*.png`. Aucun texte, image ou identité
visuelle du concurrent n'a été copié ; seuls des faits observés sont cités.

### Démontré au LIVE (vérifié par le navigateur)

| Fait | Preuve mesurée |
|---|---|
| 7 rôles produits affichés (farming, quester, fish AI, rotation + « Rotation & Portal Seller included », scripter, follower) | page produit `/product/pixelbuddy/`, variantes `attribute_pa_demo|role|duration|sessions` |
| Essai 48 h à 1,99 €, tous rôles, 2 sessions simultanées | page produit : « Starting at 1.99€ », « 48 hours of access », « Run up to 2 bots » ; `/shop/` : « Starting at 1.99€ » |
| 467 avis affichés, note 4,58/5 | `/shop/` et `/product/pixelbuddy/` (« Rated 4.58 out of 5 based on 467 customer ratings ») |
| « Works in background » | FAQ `/questions-before-buying/` : actions clavier en arrière-plan |
| Téléchargement par clé de licence | `/download/` : champ licence → « setup.zip » |
| FAQ avant-achat très franche | `/questions-before-buying/` : « Can I get ban for using this ? YES. » |
| Compte client WooCommerce (login/inscription, reCAPTCHA) | `/my-account/` : 2 formulaires mesurés |

### Défauts du concurrent MESURÉS en production (preuves conservées)

| Défaut | Preuve |
|---|---|
| `/support/` **cassé** : le shortcode brut `[supportcandy]` est affiché à l'écran | texte extrait de `/support/` (200, 466 caractères) |
| `/settings-tutorial/` (« Documentation », titre SEO « Setup Tutorial ») = simple renvoi vers Discord, aucune doc sur le site | page 200, 585 caractères : « This section have moved on our discord ! » |
| `/pricing/` renvoie **404** alors que la navigation du site le lien | sonde de statut |

### Non vérifiable / non vérifié

- Les avis (467) ne sont pas indépendamment confirmés ; ils sont **affichés** par
  le concurrent, ce qui est un fait, pas une validation de leur authenticité.
- Le fonctionnement réel en jeu n'est pas testé ici (hors périmètre, aucun jeu).
- Aucune page de comparaison publique n'a été trouvée côté concurrent — son
  absence est un fait d'observation, pas la preuve qu'elle n'existe pas.

---

## BOTWOW — mesuré au navigateur RÉEL et vérifié dans le CODE

Preuves : `pixel2/bench2.json` (10 URL bot-wow.com × 2 viewports) ; mesures
locales `_site` (serveur 8123) pour les pages modifiées.

### Démonstration honnête existante (état AVANT mission)

| Page | Fait mesuré |
|---|---|
| `/demo` | planificateur interactif, « simulated demonstration only », « SIMULATED DATA · NO LIVE GAMEPLAY » |
| `/product` | FREE 0 € / Planner 9,00 € / Studio 29,00 €, « One-time payment · no subscription », « No game connection or control » |
| `/compare` | page de comparaison publique datée « CHECKED 2026-11-06 », mention « Competitor claims on this page have not been independently tested » |
| `/getting-started` | page « unavailable » : « No verified package is available; checkout is closed » |
| `/compatibility` | matrice « Untested = unsupported », **aucune date de test** |
| `/modules` | registre interne v1.2.0 : « 1 module is unverified, 3 modules are in development and 4 are planned » |
| `/roadmap` | « Project history — archived » |
| `/fr/buy` | liens de paiement Stripe, « La clé est envoyée par e-mail après traitement manuel du paiement confirmé », 0 formulaire |

### Vérification faite AVANT toute affirmation

Conformément à la consigne de mission, chaque écart concurrent supposé a été
vérifié dans le code/dépôt avant d'être affirmé. Résultat : **BOT-WOW ne propose
aucune fonctionnalité fictive** — les pages annoncent l'indisponibilité
(checkout fermé, paquet non vérifié, module non livré). Aucune affirmation
d'infériorité fonctionnelle n'a été portée sans preuve.

---

## CONVERSION — matrice comparative (faits mesurés, pas d'opinion)

| Critère | PixelBuddy (LIVE mesuré) | BOT-WOW (LIVE mesuré) | Écart factuel |
|---|---|---|---|
| Prix d'entrée | essai 48 h à 1,99 € tous rôles | 0 € (4 spots), puis 9 € / 29 € une fois | BOT-WOW : entrée à 0 €. PixelBuddy : essai du vrai produit |
| Preuve sociale | 467 avis, 4,58/5 affichés | aucun avis affiché, **aucun inventé** | PixelBuddy devant (BOT-WOW ne peut pas en inventer) |
| Livraison | téléchargement immédiat par clé de licence (setup.zip) | clé par e-mail après traitement manuel | PixelBuddy devant |
| Rôles / fonctions | 7 rôles annoncés | registre honnête : 1 module non vérifié, 3 en dev, 4 planifiés | PixelBuddy devant sur le catalogue annoncé |
| Documentation | `/settings-tutorial/` = renvoi Discord (585 caractères) | 2 guides complets + FAQ + pages d'état | **BOT-WOW devant** |
| Support | `/support/` cassé (shortcode brut affiché) | `support@bot-wow.com`, pages d'état honnêtes | **BOT-WOW devant** |
| Cohérence navigation | `/pricing/` 404 alors que lié dans la nav | toutes les pages liées mesurées en 200 | **BOT-WOW devant** |
| Transparence du risque | « Can I get ban ? YES. » | « Untested = unsupported », EULA affichée, « BOT-WOW ne propose pas de bot » | équivalence de franchise, registres différents |
| Comparaison publique | aucune page de comparaison observée | `/compare` publiée et datée | **BOT-WOW devant** |
| Mesure d'usage | non mesurée dans ce benchmark (hors périmètre) | 0 mesure AVANT mission (défaut corrigé, cycle 1) | — |

**Conclusion de mission, factuelle** : sur les axes où une action était
autorisée dans le périmètre libre (documentation, support, honnêteté de la
navigation, mesure d'usage, couverture d'intention de recherche), BOT-WOW est
devant sur pièces. Sur les axes **interdits sans autorisation** (prix, offre
d'essai, paiement, checkout, avis), aucun rattrapage n'a été tenté : ces
leviers sont notés comme verrouillés, pas comme perdus.

### Les 4 cycles livrés (défauts mesurés, puis corrigés)

| Cycle | Objet unique | Diagnostic mesuré AVANT | Résultat mesuré APRÈS | Commit |
|---|---|---|---|---|
| 1 | mesure de la seule page HTML possédée | 0 `analytics.js`, 0 favicon, 0 CTA suivi, 0 événement | 3 CTA suivis à identifiants distincts + `page_view` réel (`events=1`, `apresClic=2` après clic réel) | `230cae43` |
| 2 | navigabilité d'une page de 5 500 px | 0 sommaire, 0 ancre (`h2=7 dont id=0`) | sommaire 7 entrées, 7 ancres atteintes **par vrais clics** aux 2 viewports | `cf96a9cd` |
| 3 | rapprocher le CTA du lecteur | 1 seul bloc de CTA à 81 % du document, 3 846 px de défilement avant le premier bouton (375 px) | premier CTA à 2 265 px (**−41 %**) ; 1 836 → 823 px à 1440 (**−55 %**) ; 5 CTA suivis | `6980748c` |
| 4 | couvrir l'intention « pêcher sans bot » | `GET /guides/fish-without-a-bot/` = **404** aux 3 viewports | 200 aux 3 viewports, page instrumentée dès la naissance, 8 ancres, 5 CTA distincts, 0 erreur JS | `78c9c18c` |

**Défaut trouvé par le test, pas par l'œil** (cycle 4) : un lien inline mesurait
21 px de haut, sous le minimum WCAG 2.5.8 → refus de `tap-targets` aux 2
viewports. Corrigé par la règle déjà utilisée par le dépôt (`p > a:only-child`).

---

## BROWSER — méthode et preuves

- Navigateur RÉEL : Chromium local Playwright
  (`ms-playwright/chromium-1248`), aucune simulation de DOM.
- Viewports : 375×812, 390×844, 1440×900.
- Sondes réutilisables : `sonde-mesure.cjs`, `sonde-toc.cjs`,
  `sonde-cta-pos.cjs`, `sonde-page.cjs`, `sonde-ancre.cjs` (lecture seule).
- Mesures JSON conservées : `AVANT-local.json`, `APRES-local.json`,
  `AVANT-toc.json`, `APRES-toc.json`, `AVANT-nobot.json`, `APRES-nobot.json`,
  `guide/avant.json`, `guide/apres.json`, `pixel2/bench2.json`.
- Captures avant/après conservées : `guide/APRES-{375,390,1440}-full.png` (+
  paliers de défilement), `captures-cycle4/APRES-fish-without-a-bot-{375,390,1440}.png`,
  `pixel2/*.png`.
- **Les mesures des pages modifiées ont été faites sur build local** (`_site`
  servi sur 8123), parce que le correctif n'est pas déployé : voir la section
  LIVE. Les mesures concurrentes, elles, sont LIVE.

## TESTS — commandes exactes et résultats réels

| Commande | Résultat |
|---|---|
| `npm test` | 0 échec (suite statique complète) |
| `node scripts/validate.mjs` | PASS |
| `npm run audit:css` | PASS (66 jetons, 0 jeton utilisé non défini) |
| `npx playwright test` (suite complète, cycle 4) | **773 passés, 207 ignorés, 0 échec** |
| `npx playwright test tests/e2e/fish-without-a-bot.spec.mjs tests/e2e/guide-instrumentation.spec.mjs` | **16 passés** (8 + 8, desktop + mobile) |
| `node scripts/build-site.mjs _site` | stamp d'artefact **`625a9dcd` inchangé** (aucun `assets/` touché) |
| `git diff --stat c8aaa6d2..78c9c18c` | 24 fichiers, +2 778 / −144 |
| `git diff --check` | aucun problème d'espaces |
| `git status --short` | arbre propre au commit (`test-results/` et `artifacts/ui` régénérés restaurés/nettoyés) |

Deux échecs transitoires d'environnement ont été **écartés après rejeu** et ne
sont pas comptés comme des défauts : `ERR_NO_BUFFER_SPACE` sur la nouvelle spec
(passe 8/8 en isolé) et un débordement horizontal sur `/fr/` (homepoint non
touchée par le commit, repassé sur la suite complète suivante).

## CI — statut par SHA (vérifié sur chaque commit poussé)

| SHA | validate | ui-quality | package-candidate | GitGuardian |
|---|---|---|---|---|
| `230cae43` | success | success | success | success |
| `cf96a9cd` | success | success | success | success |
| `6980748c` | success | success | success | success |
| `78c9c18c` | success | success | success | success |

**4/4 succès sur chacun des 4 commits.** Une CI verte n'est pas un déploiement :
voir les sections suivantes.

---

## MERGE / DEPLOY / LIVE / REVENUE — statuts SÉPARÉS (jamais confondus)

| Statut | État | Preuve |
|---|---|---|
| MERGE | **NON** — PR #305 ouverte, MERGEABLE/CLEAN, 24 fichiers, non fusionnée | `gh pr view 305` ; aucune fusion faite par l'agent (interdit) |
| DEPLOY | **NON** — aucun déploiement, aucun secret, aucun binding touché | aucune commande de déploiement exécutée |
| LIVE | **NON VÉRIFIABLE pour les correctifs** — sondes en lecture seule le 2026-12-07 | voir ci-dessous |
| REVENUE | **0 €** — aucun paiement, aucun prix modifié, aucun checkout, aucun e-mail | aucune action de ce type |

### Sondes LIVE en lecture seule (preuve que rien n'est en production)

| Sonde LIVE | Résultat | Attendu |
|---|---|---|
| `GET https://bot-wow.com/guides/fish-without-a-bot/` | **404** | 200 seulement après fusion + déploiement |
| `GET https://bot-wow.com/sitemap-guides-fish-without-a-bot.xml` | **404** | idem |
| `GET https://bot-wow.com/guides/wow-fishing-route-planner/` | 200 mais **sans** analytics, sans sommaire, sans CTA de proximité | la version servie est l'ancienne |
| `GET https://bot-wow.com/sitemap.xml` | 88 `<loc>`, **0 `<lastmod>`** | lastmod ajoutés en branche seulement |
| `GET https://bot-wow.com/robots.txt` | sans la ligne du sitemap dédié | idem |
| Stamp d'artefact en production | `625a9dcd` | inchangé : **0 amélioration de cette mission n'est en production** |

---

## BLOCKERS

1. **Fusion humaine en attente.** Backlog de PR massives chevauchantes :
   `#249` ↔ `#244`, et `#292` en **CONFLICTING**. Tant que rien n'est fusionné,
   aucun correctif de croissance n'est servi — c'est la cause racine prouvée du
   « 0 correctif en production » observé sur les deux missions précédentes.
2. **Périmètre writable saturé.** 105/106 pages HTML du dépôt sont revendiquées
   par des PR étrangères ouvertes (mesuré par sonde d'API paginée). Seule
   `guides/wow-fishing-route-planner/index.html` était libre en HTML ; le canal
   « fichier neuf sous `guides/` » et « `tests/e2e/*.spec.mjs` » étaient ouverts.
3. **Fichiers d'état du dépôt non writables** (mesuré le 2026-12-07 :
   `agents/locks.md` 9 PR étrangères, `agents/tasks.md` 6, `PROJECT_STATE.md` 11,
   `reports/operations/BOT-WOW-CURRENT-STATE.md` 12). Conformément à la règle de
   périmètre, ils n'ont pas été modifiés : ce rapport est publié en fichier neuf
   sous `reports/operations/` (0 PR étrangère sur ce chemin). **Demande au
   propriétaire : relayer cette mise à jour dans les fichiers d'état lors de la
   fusion.**
4. **LIVE non vérifiable pour les mesures du guide** : le correctif n'étant pas
   déployé, les mesures avant/après ont été faites sur build local. La
   vérification LIVE attend une fusion.

## NEXT PRIORITY (une seule action)

**Fusion humaine de PR #305, dans l'ordre proposé `#300` (docs) → `#299` →
`#301` → `#303` → `#305`**, puis vérification LIVE (analytics/sommaire/CTA de la
page guide, nouvelle page `guides/fish-without-a-bot/` en 200, sitemap dédié
servi). Ensuite seulement : purge des exceptions de
`tests/guide-share-preview.test.mjs` et liens entrants des orphelines restantes.

---

## NOTE ANTI-RÉCURRENCE (à l'attention des agents responsables)

- **Symptôme** : une mission de croissance se clôt avec 0 correctif en production,
  alors que le code, les tests et la CI sont verts.
- **Cause prouvée** : (1) la fusion est humaine et le backlog de PR
  chevauchantes la bloque ; (2) le périmètre writable est saturé (105/106 HTML
  revendiqués) ; (3) les durées étaient auto-estimées et gonflées (~5 h 05
  annoncées pour 3 h 05 d'horloge réelle).
- **Correctif exact** : un objet unique par cycle, mesuré avant écrit ;
  publication par fichier neuf dans le canal libre ; durée dérivée des
  horodatages git ; statuts CODE / CI / MERGE / DEPLOY / LIVE tenus séparés.
- **Tests de non-régression ajoutés** : `tests/e2e/guide-instrumentation.spec.mjs`
  (8 tests), `tests/e2e/fish-without-a-bot.spec.mjs` (8 tests), extensions de
  `tests/sitemap-coverage.test.mjs` et `tests/internal-linking-coverage.test.mjs`.
- **Garde-fous** : sonde de périmètre AVANT toute édition (0 PR étrangère sur le
  fichier) ; contrôle du stamp `computeStamp` inchangé ; restauration des
  artefacts régénérés avant chaque commit ; `gh api .../files?per_page=100&page=n`
  (jamais `gh pr view --json files`, tronqué à 100).

---

## INDEX DES PREUVES (chemins)

| Preuve | Chemin |
|---|---|
| Benchmark concurrent (18 entrées × 2 viewports) | `C:\Users\user\AppData\Local\Temp\opencode\pixel2\bench2.json` + captures `pixel2\*.png` |
| Mesures avant/après locales (guide) | `...\opencode\AVANT-local.json`, `guide\avant.json`, `guide\apres.json` |
| Mesures sommaire / CTA | `...\opencode\AVANT-toc.json`, `APRES-toc.json`, `sonde-cta-pos.cjs` |
| Mesures nouvelle page | `...\opencode\AVANT-nobot.json`, `APRES-nobot.json`, `captures-cycle4\*.png` |
| Journal horodaté de la mission | `C:\Users\user\AppData\Local\Temp\opencode\8h-journal.md` |
| Sondes LIVE lecture seule | `...\opencode\live-probe-reprise.cjs` |
| Vérification CI par SHA | `...\opencode\ci-check.cjs` |
| Sonde de périmètre writable | `...\opencode\scope-probe-reprise.cjs` |

*Rapport publié le 2026-12-07 sur `seo/sitemap-coverage-20261206` (PR #305).
Aucune métrique, aucun témoignage, aucune fonctionnalité n'a été inventé ;
chaque affirmation ci-dessus est soit mesurée au navigateur, soit lue dans le
code, soit marquée NON VÉRIFIÉE.*