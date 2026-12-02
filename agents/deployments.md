# Déploiements

Relevé du 2026-11-06T14:48Z. Le Worker `botwow-api` a été déployé depuis `main` `017882a`. Pages, secrets, Mollie, prix et checkout sont inchangés par ce déploiement.

| surface | identifiant | source / version | horodatage | trafic |
|---|---|---|---|---|
| Cloudflare Pages `bot-wow` production | `e1fe25a3-9032-48c5-a5ba-b2433cfc41eb` | commit `ba720c0fce69f4121d5c5b0aa4a168ceac931b70` | 2026-11-06T11:31:08Z | apex `bot-wow.com` (www alias encore attaché, mais la zone redirige). Identifiant relu avant le merge de la PR #129 ; le merge Pages n'a pas été re-listé ici. |
| Worker `botwow-api` | déploiement `6ca34fa3-198a-44b8-a6ed-300e7db37f99` | version `054cd158-4be2-42f8-92a6-ff9c4f059079`, commit `017882a2ba29239801b4e0e6641a54872c4285a3` | 2026-11-06T14:48:17Z | 100 % |
| Worker précédent (rollback immédiat) | `6aecab2d-6545-4c76-a6b3-cfb089372884` | version `1513595c-6a53-4575-b013-9979b696dce3` | 2026-11-06T09:16:54Z | 0 % |
| Worker plus ancien | `36227a4d-00e7-4c9f-94e0-0913b29049bc` | version `c3dcc842-c422-42d3-9828-405f30d70b5f` | 2026-10-27T07:46:28Z | 0 % |
| Redirect Rule zone `bot-wow.com` | règle `3f85f4b6f15546cf98d928b07b597d5b` | `www` → apex, 301 | `last_updated` 2026-11-06T14:16:56Z | observée en HTTP à 14:17:33Z |

Build Pages : `node scripts/build-site.mjs _site`, branche `main`, previews `none`, `path_excludes` vide. Un merge sur `main`, y compris documentaire, reconstruit Pages. Le `paths-ignore` de `.github/workflows/pages.yml` ne couvre que GitHub Actions.

Écart restant : le Worker en service est `017882a`. L'identifiant Pages cité plus haut date d'avant le merge de la PR #129 et n'a pas été relu pendant ce déploiement.

| Pages vitrine (GitHub Pages) | merge `9ed75fd` (PR #255) | run `46933380643` | 2026-12-02T17:27:39Z | stamp servi `b8fceb8c` sur https://aveca.github.io/bot-wow/ ; controles navigateur reels inclus dans le workflow ; apex bot-wow.com NON VERIFIE (stamp f603946a a 17:47Z) |

| Apexe production `bot-wow.com` | 2026-12-02T18:52Z | stamp `b8fceb8c` confirme (etait `f603946a` a 18:05Z, propagation Cloudflare en retard de ~40 min) ; audit 101 pages x 2 viewports contre l'apexe : 0 conflit, 0 debordement ; residus uniquement simulateur (exemption proprietaire) |

| GitHub Pages (source du front apex) | merge `fca16882b0cbd19198048d05adddf9404d71ac3c` (PR #258) | run `46949055345` | 2026-12-02T19:13:41Z | stamp servi `b8fceb8c` ; un dispatch manuel preliminaire `46948335092` a ete annule (doublon du run auto-declenche) |
| Apexe production `bot-wow.com` — 5 locales offres | 2026-12-02T19:20Z (apres propagation) | stamp `b8fceb8c` | /de/buy /it/buy /pl/buy /pt-br/buy /ru/buy : HTTP 200, 2 liens Stripe desservis (Planner + Studio), prix 9,00 EUR / 29,00 EUR rendus, EULA Blizzard affichee, 2 boutons `pay-link`, 0 libelle d'attente ; audit non-recouvrement Chromium 5 pages x 2 viewports : 0 conflit, 0 cible sous le plancher, 0 debordement |

| GitHub Pages (source du front apex) | merge `2408688a3f25b52a4cda546688c3fda2d6316f3a` (PR #260, lot documentaire gouvernance) | run `46970131507` | 2026-12-02 ~21:05Z | stamp servi `b8fceb8c` ; contenu identique au deploiement precedent (merge documentaire). **4 tentatives ont echoue cote GitHub avant succes** : runs `46964307909`, `46965839048`, `46967899462` (+ un rerun) — etapes build/tests/Playwright/upload vertes a chaque fois, seule l'etape `actions/deploy-pages@v4` echouait sur « No artifacts named github-pages were found / Multiple artifacts » (defaut de metadonnees d'artefact cote GitHub, transitoire). Artefacts en double des runs perdus supprimes ; artefact du run gagnant verifie integral (zip → `artifact.tar` → 157 fichiers, `de/buy.html` = 2 liens Stripe, stamp `b8fceb8c`). L'API Pages manuelle (`POST /pages/deployments`) a ete ecartee : elle exige un `oidc_token` de GitHub Actions, impossible hors d'un run. Aucun impact site : le deploiement precedent (`d259ef3`) servait deja ce contenu. |

| GitHub Pages (source du front apex) | merge `3b8cfb7ec318c49294b914ed0e9a865473ff41ba` (PR #262, lot scripts/tests : rapport revenue) | run `46978538811` | 2026-12-02T21:49:43Z → 21:53:45Z | stamp servi `b8fceb8c` ; contenu de site identique au deploiement precedent (le lot ne change que `scripts/revenue-report.mjs`, `tests/revenue-report.test.mjs`, `package.json`). Live verifie apres propagation : /buy /fr/buy /es/buy /de/buy /it/buy /pl/buy /pt-br/buy /ru/buy HTTP 200 ×8, 2 liens Stripe desservis, 2 boutons `pay-link`, prix 9,00 EUR / 29,00 EUR rendus, mention EULA Blizzard, 0 libelle d'attente ; stamp d'accueil inchange `b8fceb8c`. |

| GitHub Pages (source du front apex) | merge `20740666382663323d9d7473c2aaba0a8ba0d0dc` (PR #263, gouvernance post-merge uniquement) | run `46980885652` (dispatch manuel : aucun run auto-livre) | 2026-12-02T22:03:00Z → 22:06:16Z | Contenu de site identique au deploiement precedent (`3b8cfb7`) : le lot ne change que `PROJECT_STATE.md`, `agents/deployments.md`, `agents/test-results.md`. `Validate Bot-Wow` success sur `2074066` (run `46980573462`). |

| GitHub Pages (source du front apex) | merge `e380ccbf9dd0acb6368f096dbf78db0530ea0b0c` (PR #265 : `tests/stripe-webhook-proof.test.mjs` + cablage `package.json` — AUCUN code de production, AUCUN Worker deploye) | run `46988247094` (auto-declenche par le merge) | 2026-12-02T22:46:03Z → 22:49:27Z | `Validate Bot-Wow` success sur `e380ccb` (run `46988246851`). Contenu de site identique au deploiement precedent (lot tests/gouvernance uniquement). Live reverifie apres propagation : /buy /fr/buy /es/buy /de/buy /it/buy /pl/buy /pt-br/buy /ru/buy HTTP 200 ×8, 2 liens Stripe desservis, 0 libelle d'attente ; stamp inchange `b8fceb8c`. |
