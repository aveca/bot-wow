# Cycle de couverture des sitemaps — 2026-12-06

Mission `BOTWOW-CONTINUOUS-GROWTH-8H`, cycle 1 (SEO / découverte).
Branche `seo/sitemap-coverage-20261206`, base `origin/main` (`c8aaa6d24f255fe6ef32b909f0ef4aa076b22da3`).
Périmètre sans aucun chevauchement de fichiers avec les PR ouvertes #299, #301, #303 et #300 (aucune ne touche `sitemap*.xml`, `scripts/sitemap-lastmod.mjs`, `tests/sitemap-coverage.test.mjs`, `package.json`).

## 1. Défauts mesurés (état de base, pas d'invention)

Mesure outillée (`scripts` locaux, comparaison fichiers HTML publiés × `<loc>` des 3 sitemaps) :

- 102 pages HTML publiées vs 88 `<loc>` dans `sitemap.xml` (90 URLs sur les 3 sitemaps) → **11 orphelines**.
- Qualification fichier par fichier (meta `robots` relevé, preuve ci-dessous) :
  - Exclusions **correctes** (`noindex` → hors sitemap volontaire) : `success.html`, `cancel.html`, `thanks.html`, `positionnement.html`, `404.html`, `fr/404.html`, `fr/success.html`, `docs/commercial-reset/qualification.html`.
  - **Orphelines réelles (indexables, découverte impossible)** :
    - `fr/buy.html` — page d'achat FR, aucun meta `robots`, canonical `https://bot-wow.com/fr/buy.html` ; les 7 autres locales `buy.html` sont bien des `<loc>`.
    - `docs/commercial-reset-launcher/index.html` — `index,follow`, canonical `https://bot-wow.com/docs/commercial-reset-launcher/`, **et aucun lien interne entrant dans tout le dépôt** (recherche exhaustive sur tous les `.html`) → le sitemap est son unique chemin de découverte.
    - `docs/mobile/index.html` — `index,follow`, canonical `https://bot-wow.com/docs/mobile/` ; découvert par le nouveau test (absent aussi de la base).
- `sitemap.xml` : **0 `<lastmod>`** sur 88 URLs, alors que `sitemap-commercial.xml` et `sitemap-guides.xml` en portaient (dates figées à 2026-11-28, périmées).

## 2. Sonde LIVE « avant » (Chromium réel, lecture seule)

`ux-harness/sitemap-live-before.js`, sortie `sitemap-live-before.json` :

| URL | Statut | robots | canonical | Dans le sitemap live |
|---|---|---|---|---|
| `/fr/buy.html` | 200 | aucun | `https://bot-wow.com/fr/buy.html` | non |
| `/docs/commercial-reset-launcher/` | 200 | `index,follow` | `https://bot-wow.com/docs/commercial-reset-launcher/` | non |
| `/sitemap.xml` | 200 | — | — | 88 URLs, `lastmod` absent |

Conclusion : les deux pages sont servies, indexables et canoniques, mais absentes du sitemap en production.

## 3. Correctifs (fichiers, aucune date inventée)

- `sitemap.xml` : ajout des 3 `<loc>` orphelins réels (`fr/buy.html`, `docs/commercial-reset-launcher/`, `docs/mobile/`) + `<lastmod>` sur l'ensemble des entrées, chaque valeur étant la date réelle du dernier commit git du fichier source (ex. `fr/buy.html` → `2026-12-03`).
- `sitemap-commercial.xml`, `sitemap-guides.xml` : `<lastmod>` réalignés sur la date git réelle.
- `scripts/sitemap-lastmod.mjs` (nouveau) : synchronisation idempotente `<lastmod>` ↔ date git, mode `--check` (exit 1 si désynchronisé). Aucun autre fichier touché.
- `tests/sitemap-coverage.test.mjs` (nouveau) : 9 assertions (aucune page indexable hors sitemap, aucune page `noindex` listée, aucun `<loc>` sans fichier réel, aucun doublon, `<lastmod>` présents et au format `AAAA-MM-JJ`, régressions ciblées).
- `package.json` : câblage du nouveau test dans `scripts.test` (obligatoire, sinon `tests/test-wiring-coverage.test.mjs` échoue).

## 4. Résultats de tests (commandes réelles)

| Commande | Résultat |
|---|---|
| `node tests/sitemap-coverage.test.mjs` (état corrigé) | 9 ok, exit 0 — `COUVERTURE SITEMAP : OK (93 URLs, 102 pages publiees)` |
| `node tests/sitemap-coverage.test.mjs` (sitemaps stashés, preuve négative) | 5 échecs, exit 1 |
| `node scripts/sitemap-lastmod.mjs` puis relance | run 2 : `lastmodEcrits=0` (idempotence prouvée) |
| `node scripts/sitemap-lastmod.mjs --check` | `urls=93 lastmodEcrits=0`, exit 0 |
| `node tests/test-wiring-coverage.test.mjs` | `CABLAGE DES TESTS : OK`, exit 0 |
| `node tests/site-artifact.test.mjs` | exit 0 (garde-fou commercial inchangé : `sitemap-commercial.xml` reste à 1 URL) |
| `node tests/link-check.test.mjs`, `node tests/i18n-hreflang.test.mjs`, `node tests/assets-ignore.test.mjs` | exit 0 chacun |
| `npm run validate` (`scripts/validate.mjs`) | `BOT-WOW validation PASS`, exit 0 |
| `npm test` (chaîne complète) | exit 0 |
| `git diff --check` | exit 0 |

Note de méthode : une première exécution de `npm test` sur le worktree neuf a échoué avec `ERR_MODULE_NOT_FOUND: wasmoon-lua5.1` — **défaut d'environnement (absence de `node_modules` dans un worktree neuf), pas une régression** : le même test sort en exit 0 dans le dépôt principal où `node_modules` est installé.

## 5. Statuts séparés (jamais confondus)

- CODE : livré sur `seo/sitemap-coverage-20261206`.
- CI : surveillance après push (à consigner).
- MERGE : **non** (interdit à l'agent).
- DEPLOY / LIVE : **non** — aucun déploiement, donc les `<loc>` et `<lastmod>` ne sont **pas** en production ; la sonde live « après » reste à faire après fusion propriétaire.

## 6. Prochaine action unique

Fusion propriétaire de la PR de ce cycle, puis sonde live « après » : vérifier que `https://bot-wow.com/sitemap.xml` contient les 3 nouvelles URLs et des `<lastmod>`, et rejouer `node tests/sitemap-coverage.test.mjs` sur le `main` fusionné.

## Addendum 2 — 2026-12-06 (nuit) : cycle 2 (hreflang) et cycle 3 (maillage interne), même PR #305

### Cycle 2 — annotations hreflang du sitemap (commit `bc9e4d06`)

- Mesure : 91 entrées du sitemap se résolvent en page locale, 81 recopiaient déjà les annotations de leur page, **10 ne le faisaient pas** (fr/, fr/features, fr/product, fr/faq, legal/terms|privacy|refund en EN et FR). Chacune ne portait que **2 des 9** annotations que sa page déclare, soit **70 annotations manquantes**. Des annotations contradictoires entre la page et le sitemap sont ignorées par les moteurs : le signal multilingue était perdu sur ces pages.
- Correctif : `scripts/sitemap-hreflang-sync.mjs` (nouveau) — le sitemap recopie EXACTEMENT les annotations de la page, dans l'ordre du document ; idempotent ; mode `--check` (exit 1 si écart). La page reste l'unique source de vérité : rien n'est inventé, rien n'est perdu.
- Défaut d'implémentation trouvé et corrigé pendant la vérification d'idempotence : les scripts inséraient des fins de ligne LF dans un fichier CRLF → fichier à fins de ligne mélangées et réécritures sans fin. Les deux scripts détectent désormais le style de fin de ligne du fichier ; les 3 sitemaps ont été normalisés (vérifié : 0 LF isolée).
- Vérification : 106 assertions ok exit 0 ; sitemaps stashés (état du commit précédent) → 10 échecs exit 1 ; `--check` des deux scripts exit 0 ; mesure externe indépendante : 91 cohérentes / 0 écart ; compteurs `sitemap.xml` : url=91, lastmod=91, xhtml:link=624.

### Incident CI réel et cause racine (commit `40b44873`)

- La CI est devenue ROUGE sur `bc9e4d06` : `validate` et `ui-quality` en échec, avec un seul type d'échec — `FAIL fins de ligne homogenes : sitemap.xml (LF=913 CRLF=0)`.
- Cause racine prouvée par les logs (`gh run view --log-failed`) : **toutes** les assertions hreflang passaient, y compris celles des 10 entrées corrigées. Le garde-fou que j'avais ajouté exigeait `lf === crlf`, vrai uniquement pour un fichier **CRLF pur** ; or le checkout du runner Linux produit les sitemaps en **LF pur**. Mon garde-fou rejetait donc le style légitime du dépôt. Le correctif hreflang était bon ; le garde-fou était faux.
- Correctif : un style homogène est accepté (LF pur OU CRLF pur), le mélange est rejeté. Preuves : working copy CRLF → exit 0 ; sitemaps réécrits en LF pur (simulation du checkout runner) → exit 0 ; LF pur + une seule ligne CRLF isolée → FAIL `style=MELANGE` exit 1 ; même injection dans `sitemap-commercial.xml` → exit 1 ; état restauré → exit 0.
- CI re-verte sur `40b44873` : `validate`, `ui-quality`, `package-candidate`, GitGuardian — exit 0.

### Cycle 3 — maillage interne (commit à venir)

- **Bug de mesure trouvé dans mon propre outil** : le premier script de graphe résolvait un href racine-absolu (`href="/"`) comme un chemin relatif au dossier courant. Le guide paraissait avoir 1 lien entrant — c'était son propre `href="/"` mal résolu. Les liens racine-absolus étaient aussi tous perdus. Mesure corrigée sur 102 pages publiées / 93 indexables : **3 orphelines réelles** — `docs/mobile/index.html`, `docs/commercial-reset-launcher/index.html`, `guides/wow-fishing-route-planner/index.html` (aucun lien `<a>` entrant, toutes les 3 listées dans les sitemaps).
- Contrainte : seuls 5 HTML sont vierges de toute PR ouverte (#299 bump de stamp en modifie ~100). Parmi les 3 orphelines, seule la page guide est modifiable sans chevaucher une PR ouverte.
- Correctif : sur le guide, à l'étape « Follow the route manually », lien contextuel vers `docs/mobile/` ; ancre et promesse vérifiées contre la page cible réelle. `fishing.html` écarté : page retirée (« This page is withdrawn »).
- Test : `tests/internal-linking-coverage.test.mjs` (nouveau, câblé dans `package.json`) — pages publiées réelles via `build-site.mjs`, indexabilité lue sur le meta robots, self-liens exclus, exceptions documentées pour les 2 orphelines restantes. 7 assertions ok exit 0 ; preuve négative (lien retiré) → 3 échecs exit 1.

### Statuts séparés (mis à jour)

- CODE : cycles 1-3 livrés sur `seo/sitemap-coverage-20261206`.
- CI : verte sur `40b44873` ; surveillance après le push du cycle 3.
- MERGE : **non** (interdit à l'agent).
- DEPLOY / LIVE : **non**. Sonde live rejouée après le cycle 2 : `/sitemap.xml` = 88 URLs, `lastmod=false`, les 2 URLs corrigées toujours absentes → preuve qu'aucun déploiement n'a eu lieu.

### Prochaine action unique

Fusion propriétaire de la PR #305, puis sonde live « après » : vérifier que `https://bot-wow.com/sitemap.xml` porte les 3 nouvelles URLs, des `<lastmod>` et les annotations hreflang complètes, puis contrôler que `https://bot-wow.com/guides/wow-fishing-route-planner/` contient bien le lien vers `/docs/mobile/`. Reste à faire après fusion de #299 : donner un lien entrant au guide et à `docs/commercial-reset-launcher/`, et retirer les 2 exceptions du test.
