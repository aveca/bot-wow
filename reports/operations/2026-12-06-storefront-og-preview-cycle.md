# Cycle d'amélioration — aperçu de partage social des pages vitrines EN

**Mission** : `BOTWOW-GROWTH-STOREFRONT-OG-PREVIEW-20261206` (mandat « BOT-WOW AUTONOMOUS GROWTH & SaaS PRODUCT AGENT »).
**Date** : 2026-12-06. **Règle tenue** : une seule amélioration vérifiable par cycle (acquisition : trafic qualifié).

## 1. OBSERVE — défaut mesuré AVANT (LIVE, vrai navigateur)

Méthode : les 7 pages chargées une par une dans Chromium sur `https://bot-wow.com/` (lecture seule, aucune purge, aucun déploiement), base servie stamp `625a9dcd`. Script : `C:\Users\user\AppData\Local\Temp\opencode\ux-harness\live-before-og.js`, sortie JSON `C:\Users\user\AppData\Local\Temp\opencode\live-before-og-result.json`.

| page | HTTP | og:image | twitter:card | og:title |
|---|---|---|---|---|
| index.html (référence) | 200 | 1 | présent | présent |
| features.html | 200 | **0** | **absent** | **absent** |
| faq.html | 200 | **0** | **absent** | **absent** |
| demo.html | 200 | **0** | **absent** | **absent** |
| companion.html | 200 | **0** | **absent** | **absent** |
| product.html | 200 | **0** | **absent** | présent |
| compare.html | 200 | **0** | **absent** | présent |

Inventaire concordant sur `origin/main` (`c8aaa6d`) : `og:image` présent sur **16 pages seulement** (8 accueils + 8 pages d'achat des 8 locales). Les 6 pages ci-dessus sont publiques, `index,follow`, autorisées par `robots.txt` et listées dans les sitemaps → enjeu d'acquisition réel.

**Conséquence mesurable** : un lien partagé vers ces 6 pages s'affiche sans visuel (pas de carte), donc moins cliqué.

## 2. IDENTIFY — hypothèse

Un aperçu de partage complet (Open Graph + carte Twitter) sur les pages vitrines qui préparent l'achat augmente le taux de clic depuis les partages sociaux. Indicateur : présence effective des balises + chargement réel de l'image par un robot social.

## 3. VERIFY — cause et non-doublon

- Cause : bloc OG absent (`features`, `faq`, `demo`, `companion`) ou incomplet sans image ni carte Twitter (`product`, `compare`).
- Non-doublon : aucune PR ouverte n'ajoute `og:image` à ces pages (#117 = accueils EN+FR ; #243/#242/#292/#295/#299 ne touchent ces fichiers que pour la resynchronisation `?v=`).
- Asset disponible et **réellement servi en LIVE** : `https://bot-wow.com/assets/pixel/og-botwow.png` → HTTP 200, `image/png`, 4724 o, dimensions lues dans les octets IHDR = 1200×630, `cf-cache-status: HIT`. Rien d'inventé.
- Frictions écartées avec preuve (pas de correction en double) : CTA de prix écrasé à 320 px → #292 ; fr/ hero CTA → #292/#299 ; inputs 19 px des simulateurs → exemptés par décision propriétaire datée du 2026-12-02.

## 4. SPECIFY — contenu exact

`og:title` / `og:description` reprennent **à l'identique** le `<title>` et le `<meta name="description">` existants de chaque page ; `og:url` est toujours égal au `<link rel="canonical">` existant. Bloc ajouté : `og:type=website`, `og:site_name=BOT-WOW`, `og:image` (+ `secure_url`, `type`, `width`, `height`, `alt`), `twitter:card=summary_large_image`, `twitter:image`, `twitter:image:alt`.

## 5. IMPLEMENT

- `features.html`, `faq.html`, `demo.html`, `companion.html` : bloc OG complet + carte Twitter.
- `product.html`, `compare.html` : bloc image + carte Twitter ajoutés aux balises OG existantes.
- `tests/storefront-og-preview.test.mjs` (nouveau) câblé dans `package.json`.

Périmètre laissé au cycle suivant, documenté : pages FR (fr/features, fr/product, fr/compare sans image ; fr/faq, fr/demo sans OG) — pour garder « une seule amélioration par cycle ».

## 6. TEST — commandes exactes et résultats réels (cwd prouvé)

Worktree `C:\factory\worktrees\bot-wow-og-preview-20261206` (branche `fix/storefront-og-preview-20261206` depuis `origin/main` `c8aaa6d`), `Push-Location` + `node -e "process.cwd()"` avant chaque série (correctif anti-récurrence : `workdir` du harnais ne change pas le cwd de `node`).

| commande | résultat |
|---|---|
| `node tests/storefront-og-preview.test.mjs` | 118 contrôles ok, **exit 0** |
| `npm run validate` | `BOT-WOW validation PASS`, **exit 0** |
| `npm ci` | 6 paquets, 0 vulnérabilité, **exit 0** |
| `npm test` | **2957 ok / 0 not ok**, **exit 0** (les 25 lignes contenant « FAIL » sont des noms de tests négatifs `ok fail-closed`) |
| `npm run audit:css` | 0 token non défini, **exit 0** |
| `node scripts/build-site.mjs _site` | **exit 0**, stamp des assets **inchangé `625a9dcd`** |
| `npx playwright test` | **743 passed / 205 skipped / 0 failed**, **exit 0** |
| `git diff --check` | **exit 0** |
| navigateur réel sur l'artefact construit (`_site`) | 6/6 pages avec bloc complet ; `og:image` chargée à **1200×630** depuis le domaine live (comme un robot social) — **OK, exit 0** |

**Non-régression** : les 16 pages déjà conformes (8 accueils + 8 pages d'achat) sont revérifiées par le test (`og:image` conservée partout, `twitter:card` sur les 8 accueils), `npm test` complet vert, stamp des assets inchangé.

## 7. Séparation des statuts (aucune confusion CI / LIVE)

- **CODE** : modifié (6 pages HTML + test + câblage), 174 insertions / 1 suppression.
- **COMMIT** : `cc6241285d75b1bdba4c97a61e59e1796bd8d279` sur `fix/storefront-og-preview-20261206`.
- **PUSH** : oui (branche poussée, distant vérifié `cc62412`).
- **PR** : **#301** (`fix/storefront-og-preview-20261206` → `main`), OPEN.
- **CI** : **SUCCESS sur le SHA `cc62412`** (relevé direct `gh pr checks 301` + `gh pr view 301 --json statusCheckRollup`) : `validate` 32s, `ui-quality` 2m52s, `package-candidate` 9s, GitGuardian `pass` 1s, Devin Review `pass` (revue automatique non exécutée : « trial expired and no credits remaining »). **Une CI verte n'est PAS une preuve de déploiement ni de LIVE** — voir section 9.
- **MERGE** : **non** (interdit à l'agent).
- **DEPLOY** : **non**.
- **LIVE** : **NON VÉRIFIÉ pour le correctif** — la production sert toujours `625a9dcd` ; la mesure « avant » de la section 1 reste l'état live.

## 8. Anti-récurrence (à destination des agents responsables)

- **Symptôme** : aperçu de partage vide ou tronqué sur 6 pages vitrines publiques indexées.
- **Cause prouvée** : bloc OG absent ou sans image ni carte Twitter ; seule une minorité de pages (16) portait `og:image`.
- **Correctif exact** : bloc OG complet + `twitter:card=summary_large_image`, `og:url` aligné sur le canonical existant, image = asset déjà servi (aucune invention de copie ni d'asset).
- **Test de non-régression** : `tests/storefront-og-preview.test.mjs` (balises, unicité, URL absolue https, `og:url` == canonical, octets IHDR 1200×630, non-régression des 16 pages).
- **Gardien** : le test est câblé dans `npm test` (donc dans la CI `ui-quality`) : toute régression d'aperçu échouera la CI.
- **Liens** : PR #301 ; preuve AVANT : `live-before-og-result.json`.

## 9. CI (à compléter après réception du résultat réel)

Relevé direct le 2026-12-06T01:41:26Z (`gh pr checks 301` puis `gh pr view 301 --json statusCheckRollup`), sur le SHA head `cc6241285d75b1bdba4c97a61e59e1796bd8d279` :

| check | statut | durée | run GitHub |
|---|---|---|---|
| `validate` | SUCCESS | 32s | [47594115412/job/145907010906](https://github.com/aveca/bot-wow/actions/runs/47594115412/job/145907010906) |
| `ui-quality` | SUCCESS | 2m52s | [47594115409/job/145907010571](https://github.com/aveca/bot-wow/actions/runs/47594115409/job/145907010571) |
| `package-candidate` | SUCCESS | 9s | [47594115412/job/145907010526](https://github.com/aveca/bot-wow/actions/runs/47594115412/job/145907010526) |
| GitGuardian Security Checks | pass | 1s | dashboard.gitguardian.com |
| Devin Review | pass | — | revue automatique **non exécutée** (« Full review skipped: trial expired and no credits remaining ») |

**Séparation stricte des statuts** : CI SUCCESS sur `cc62412` ne prouve ni un déploiement ni un LIVE. `origin/main` est resté sur `c8aaa6d`, la production sert toujours le stamp `625a9dcd`, et la PR #301 est toujours **OPEN** (`mergeable=MERGEABLE`), **non mergée**. Le résultat live du correctif reste donc **NOT_LIVE** jusqu'à fusion humaine puis déploiement.