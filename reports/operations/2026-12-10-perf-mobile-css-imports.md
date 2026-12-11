# 2026-12-10 - Perf mobile : suppression de la chaine `@import` de `style.css`

Mission `BOTWOW-PERF-MOBILE`. Dépôt : `aveca/bot-wow`. Worktree isolé
`botwow-perf-20261210`, branche `feat/perf-mobile-20261210` depuis `origin/main`
(`84cc3b94`). Aucun prix, Payment Link, checkout, webhook, secret, binding,
Worker, D1, R2 ou transaction n'a été touché.

## Défaut prouvé

`assets/style.css` n'est qu'un shim de 7 `@import` (`theme`, `hero`, `compare`,
`components`, `motion`, `premium`, `pixel-skin`). Le navigateur doit d'abord
télécharger et parser `style.css`, PUIS découvrir les 7 feuilles : un
aller-retour réseau sérialisé de plus sur le chemin critique du rendu.

Preuve par les timings de ressources (Chromium 390x844, 4G simulée, CPU x4) :
`style.css` démarre à ~200 ms, les feuilles importées seulement à ~415 ms.
Des `<link>` directs sont découverts dès le HTML et chargés en parallèle.

Attribution : bloquer une à une les autres ressources candidates ne déplace pas
le LCP (polices Google 1708 vs 1740 ms, poster 1460 mais sans gain sur l'élément
VIDEO, vidéo 1784, JS 1760 - médianes gzip). Le poster surdimensionné (74 Ko
pour 358 px) n'améliore pas le LCP (1724 vs 1740 ms) : aucun changement
justifié de ce côté. La police tierce bloquante ne coûte ~30 ms en médiane mais
reste un point unique de défaillance (un run mesuré à 3,2 s de latence Google
Fonts) - non corrigé ici, hors du défaut retenu.

## Correctif

`scripts/build-site.mjs` : à la construction de l'artefact, les 7 `@import` de
`style.css` sont remplacés par 7 `<link rel="stylesheet">` directs insérés dans
l'ordre exact, juste avant le lien `style.css`, sur chaque page. Les sources
restent canoniques (`style.css` garde ses `@import`, exigé par
`scripts/validate.mjs` via `index.html` et `demo.html`) : seul `_site` publié
est transformé, comme le fait déjà le stamp des assets.

## Avant / après (médianes de 5 passages par page)

Chromium headless, viewport 390x844, DPR 2, mobile, CPU x4, réseau 4G simulé
(150 ms RTT, 1,6 Mbit/s descendant, 750 kbit/s montant), cache désactivé,
`PerformanceObserver` (`largest-contentful-paint`, `layout-shift`) installé
avant chargement dans la page.

### Serveur du dépôt `node scripts/serve.mjs` (HTTP/1.1, sans compression)

| Page | LCP avant | LCP après | Écart | CLS avant | CLS après |
|---|---:|---:|---:|---:|---:|
| /index.html | 2812 ms | 2168 ms | **-644 ms (-22,9 %)** | 0 | 0,0003 |
| /buy.html | 2324 ms | 1860 ms | **-464 ms (-20,0 %)** | 0 | 0 |
| /demo.html | 1916 ms | 1744 ms | -172 ms (-9,0 %) | 0 | 0 |
| /companion.html | 1444 ms | 1404 ms | -40 ms (-2,8 %) | 0 | 0 |

### Même serveur avec gzip (proche production : bot-wow.com répond `content-encoding: br`)

| Page | LCP avant | LCP après | Écart | CLS avant | CLS après |
|---|---:|---:|---:|---:|---:|
| /index.html | 1752 ms | 1252 ms | **-500 ms (-28,5 %)** | 0 | 0,0003 |
| /buy.html | 1344 ms | 1152 ms | **-192 ms (-14,3 %)** | 0 | 0 |
| /demo.html | 1232 ms | 1228 ms | -4 ms | 0 | 0 |
| /companion.html | 932 ms | 892 ms | -40 ms (-4,3 %) | 0 | 0 |

Aucune page ne régresse. Sur `/index.html` l'élément LCP mesuré passe de
`VIDEO` à `P.hero__lead` (la vidéo est vérifiée visible, 338x210, en lecture).
CLS reste négligeable (médianes <= 0,0003) ; un run isolé sur `/buy.html` a
montré 0,0361 (1 fois sur 28 passages buy mesurés, médiane 0), sous le seuil
« bon » 0,1.
Un run `/demo.html` en gzip est un outlier dû à la latence de Google Fonts
(1537 ms) ; la médiane ne bouge pas.

## Équivalence visuelle (aucun changement de design)

- Hauteurs de page identiques 4/4 à 390x844 (diff DOM avant/après : delta 0).
- 711 éléments comparés (propriétés calculées : display, position, tailles,
  marges, paddings, police, grilles, ordre) : **0 différence**.
- Captures pleine page 390x844 : `/index.html`, `/demo.html`,
  `/companion.html` **identiques au pixel** ; `/buy.html` ne diffère que dans
  des zones média non déterministes (deux captures du MÊME build diffèrent au
  même endroit : diff de 10 721 px borné aux mêmes y 5808-6130, et une zone
  vidéo à y 6304-6573), sans différence de layout ni de style calculé.

## Garde-fou

`tests/site-artifact.test.mjs` vérifie désormais que l'artefact construit :
- ne contient plus aucun `@import` dans `assets/style.css` ;
- déclare les 7 feuilles en liens directs, dans l'ordre des `@import`, avant
  `style.css`, sur toutes les pages qui référencent `style.css` (96 pages) ;
- charge bien les 7 feuilles sur `index.html`.

## Vérifications

- `node scripts/build-site.mjs` : exit 0, 39 entrées, stamp `11ef2478`,
  7 imports remplacés en liens directs dans 96 pages, aucun fichier interdit.
- `npm test` : exit 0 (suite complète).
- `npm run validate` : `BOT-WOW validation PASS`, exit 0.
- Playwright `responsive.spec.mjs` projet mobile (390x844, Chromium réel
  contre `_site`) : **193 passed**, exit 0.
- `git diff --check` : propre.

## Limites (NON VÉRIFIÉ)

- Mesures locales (serveur `serve.mjs` et gzip), 4G simulée, Chromium headless
  sur Windows ; pas de mesure sur appareil réel ni sur la production.
- La production est en HTTP/2/3 + brotli : les chiffres gzip en sont la
  meilleure approximation locale, pas une mesure live.
- Google Fonts reste une dépendance tierce bloquante (défaut distinct,
  non retenu) ; aucun prix, paiement ou secret n'a été touché.

## Fichiers

- `scripts/build-site.mjs` (expansion des `@import` dans l'artefact)
- `tests/site-artifact.test.mjs` (garde-fou)
- `scripts/perf-mobile.mjs` (outil de mesure LCP/CLS reproductible)
