## BOT-WOW — Storefront P2 : mesure avant/après (défauts corrigés)

- **Mission** : extension storefront de `BOTWOW-STRIPE-FULFILLMENT-AUDIT-20261201-P0` (issue #247, PR #249)
- **Worktree** : `C:\factory\worktrees\botwow-stripe-v2`
- **Branche** : `feat/growth-storefront-conversion-20261201`
- **Base mesurée « avant »** : export de `HEAD` (`f867e1b9dd2029b5cb802eb7eed265a5e2eb66fe`) via `git archive`, servi sur `http://127.0.0.1:4174/`
- **État mesuré « après »** : worktree (lot P2 non commité au moment de la mesure), servi sur `http://127.0.0.1:4173/`
- **Aucun déploiement, aucun paiement, aucune modification du chemin d'achat** (webhook, prix, Payment Links, secrets, Worker, D1, R2, e-mail intacts).

---

## 1. Méthode (reproductible)

Deux serveurs statiques **identiques** (`serve.cjs`, zéro dépendance, `cache-control: no-store`), même
harnais de mesure, même script injecté, deux tailles de rendu :

| Taille | Réalité mesurée | Pourquoi |
|---|---|---|
| mobile | iframe 390×844 → **viewport 379×844** | la barre de défilement de l'onglet harnais retire ~11 px |
| desktop | iframe 1440×900 → **viewport 1429×900** | idem |

- iframe `#mframe` dans un onglet `about:blank` : c'est la **largeur du document** qui est mesurée, pas l'onglet.
- Lighthouse : audit de l'onglet courant (aucune émulation device, pas de métrique perf — `tools.browser.lighthouse`).
- Console/réseau : capture bornée par `timestampMs` juste avant la navigation.
- 3 pages mesurées : `/`, `/de/`, `/buy.html` (EN + DE couvrent les deux gabarits : accueil 5 liens de nav, page d'achat 4 liens).

**Point de méthode important** : la première capture « après » avait été faite sur un état dont la mise
en forme était défectueuse (le `<link nav-menu.css>` était collé à la balise suivante, faute d'un
retour à la ligne). Le défaut a été corrigé (95 pages) et 8 lignes vides d'origine restituées, puis
**toute la mesure a été rejouée** : les nombres ci-dessous sont ceux de l'état final, et ils sont
identiques à ceux de la capture précédente (changement blanc uniquement, impact de mise en page nul).

---

## 2. Les 7 défauts mesurés : avant → après

| # | Constat mesuré | AVANT (HEAD `f867e1b`) | APRÈS (lot P2) | Preuve |
|---|---|---|---|---|
| 1 | Menu mobile : les 5 liens de nav disparaissaient sous 900 px **sans aucun moyen de les rouvrir** | `navVisible = 0/5` (`/`, `/de/`), `0/4` (`/buy.html`) ; `burger présent = false` | burger 44×44 présent, `aria-label="Menu"`, `aria-expanded false → true` au clic ; `navVisible = 5/5`, `5/5`, `4/4` menu ouvert | `assets/nav-menu.css` + `assets/nav-menu.js` (nouveaux) |
| 2 | Cibles tactiles de la nav et du pied de page sous 44 px | `/` : `footUnder44 = 1` ; `/buy.html` : `footUnder44 = 3` ; desktop idem | `footUnder44 = 0` sur les 3 pages aux 2 tailles | `assets/components.css` (`min-width:44px` + `.langs a`) |
| 3 | Sélecteur de langues : 8 liens sous 44 px de large | mobile `langBox = 35,6×44` (8/8 sous 44 en largeur) ; desktop `35,6×31,2` | `langBox = 44×44`, `langsUnder44 = 0` | `assets/components.css` (règle `.langs a`) |
| 4 | Texte sous 12 px (lisibilité / SC 1.4.4) | desktop : `eyebrow = 10 px`, `under12 = 1` (les 3 pages) | `eyebrow = 12 px`, `under12 = 0` | `assets/theme.css` (`font-size:12px`) |
| 5 | Cartes de prix écrasées à 390 px (`flex-wrap` absent) | `priceCards = [154, 154]` (2 cartes de 154 px) | `priceCards = [309, 309]` | `assets/site.css` (`.price-wrap` `flex-wrap` + `gap:22px`) |
| 6 | Montant qui débordait de sa carte | `amtW = 146,7 px`, `amtOver = +34,4 px` (`/`, `/buy.html`), `+35,8 px` (`/de/`) | `amtW = 200,1 px`, `amtOver = −54,3 px` (marge interne de 54 px, plus de débordement) | idem |
| 7 | Desktop : régression ? | `priceCards = [480, 480]`, `navVisible = 5/5` (`/`, `/de/`), `4/4` (`/buy.html`), `.nav-toggle` `display:none` | **identique** : `priceCards = [480, 480]`, mêmes `navVisible`, burger `44×0` (masqué) | aucune régression desktop mesurée |

Autres constants mesurés, inchangés : `overflowPx = 0` (aucun débordement horizontal) aux 2 tailles
sur les 3 pages, avant comme après.

---

## 3. Lighthouse, console et réseau (aucune régression)

| Audit | AVANT (`/`) | APRÈS (`/`) |
|---|---|---|
| Accessibilité | 100 | 100 |
| Best Practices | 100 | 100 |
| SEO | 100 | 100 |
| Échecs | 0 | 0 |

**Lecture honnête** : Lighthouse était déjà à 100 partout. Les 7 défauts ci-dessus sont des constats
**manuels** (SC 2.5.5 cible 44 px, SC 1.4.4 texte < 12 px, débordement mesuré au `getBoundingClientRect`)
que l'automatisation Lighthouse ne détecte pas : le score identique avant/après ne contredit donc pas
les corrections, il montre seulement que l'audit automatisé ne couvrait pas ces points.

Console, comparée sur la même page `/` :

| | AVANT | APRÈS |
|---|---|---|
| Erreurs | 1 : `GET /api/track` → 404 | 1 : `GET /api/track` → 404 |
| Cause | le serveur statique local n'a pas d'API (artefact local) | idem, **identique** |

Réseau, état après : `assets/nav-menu.css?v=e004fafa` → **200** (1,6 ms),
`assets/nav-menu.js?v=e004fafa` → **200** (6,4 ms). Aucune erreur de code nouvelle.

---

## 4. Périmètre exact du lot

| Fichier(s) | Changement | Vérification |
|---|---|---|
| 105 pages HTML (profondeurs 0/1/2/3) | re-stamp officiel `?v=ab59c212` → `?v=e004fafa` + insertion de `<link nav-menu.css>` (après la dernière feuille de style, cascade préservée) et `<script nav-menu.js defer>` (avant `</body>`) | **105/105 octet pour octet identiques** au résultat attendu reconstruit depuis `git show HEAD:<page>` (`verify-transform.cjs`) ; BOM et CRLF préservés ; EOL mixtes : 0 |
| `assets/site.css` | `.price-wrap` : `flex-wrap:wrap` + `gap:22px` | diff lu ligne à ligne |
| `assets/theme.css` | `.eyebrow` : `font-size:10px` → `12px` | diff lu ligne à ligne |
| `assets/components.css` | `.nav-links a` et `footer li a` : `min-width:44px` ; nouvelle règle `.langs a` 44×44 | diff lu ligne à ligne |
| `assets/nav-menu.css`, `assets/nav-menu.js` | nouveaux (menu mobile : bascule, `aria-controls`/`aria-expanded`, fermeture au clic sur un lien / clic extérieur / Échap, retour desktop, `prefers-reduced-motion`) | nouveaux fichiers |
| `scripts/versionne-assets.mjs` | `nav-menu.css`, `nav-menu.js` ajoutés à `ASSETS` ; stamp global recalculé `e004fafa` | diff lu |
| `tests/mobile-nav-and-targets.test.mjs` | nouveau test de non-régression, 43 assertions, câblé dans `npm test` | voir §5 |
| `package.json` | ajout du test dans `npm test` (après `action-bar.test.mjs`) | diff lu |

**Build de contrôle** : `node scripts/build-site.mjs` → artefact `_site/` (37 entrées de premier niveau),
stamp `e004fafa`, exit 0, « sécurité : aucun fichier interdit dans l'artefact » ;
`_site/assets/nav-menu.css` (4 109 o) et `nav-menu.js` (3 987 o) présents, référéecés dans `_site/index.html`.

---

## 5. Tests et non-vacuité

- `npm test` sur le worktree : **exit 0**, **0 ligne `not ok`**, ~2 577 lignes `ok`, 74 suites.
- Non-vacuité du nouveau test : `mutation-nav.cjs` = **33 mutations, 33/33 attrapées** (chaque mutation
  fait échouer au moins une assertion). Trois vraies faiblesses du test ont été trouvées puis corrigées
  par ce contrôle : (a) `includes()` remplacé par une lecture exacte des `href`/`src`
  (`"../assets/x"` contient `"./assets/x"` en sous-chaîne) ; (b) chaque référence vérifiée
  individuellement au lieu d'un `&&` global ; (c) bascule du menu : il faut **et** `classList.toggle`
  **et** l'inversion `setOpen(!isOpen())` (un `||` masquait la moitié du comportement).
- Contrôles négatifs de la transformation HTML (`verify-transform.cjs`) : retirer le `<link>` **ou**
  le `<script>` rend la comparaison différente sur les 3 profondeurs testées (`404.html`, `de/index.html`,
  `ab/a/fr/buy.html`) — la vérification n'est donc pas tautologique.

---

## 6. Statuts séparés (ne pas confondre)

| Statut | État | Preuve |
|---|---|---|
| CORRIGÉ (local) | oui | diffs §4 + mesures §2 |
| TESTÉ (local) | oui | `npm test` exit 0 ; 33/33 mutations ; build `_site/` exit 0 |
| CI | **non déclenchée sur ce lot** | le commit n'est pas encore poussé au moment de la rédaction |
| DÉPLOYÉ | **non** | aucun déploiement autorisé dans cette mission |
| LIVE VÉRIFIÉ | **non** | pages prod `bot-wow.com` non modifiées ; aperçus Pages désactivés (`preview_deployment_setting = none`) |
| PAIEMENT / LIVRAISON | **non concerné** | aucun code checkout/webhook/licence/e-mail touché |

## 7. Ce qui n'est PAS prouvé / reste ouvert

1. **Écart `*/product.html` non tranché** : `it/product.html` (et les formulaires des autres locales)
   affirment un checkout réservé à certaines langues. En production aujourd'hui c'est **vrai** ; dans
   cette branche les 5 locales sont régénérées, donc c'est devenu faux. Décision owner attendue
   (documenter l'écart vs corriger la copie + `tests/storefront-product-sheet.test.mjs`).
2. Le menu mobile est **neuf et non testé sur appareil réel** (mesures iframe desktop Chromium
   uniquement) ; pas de test de geste tactile réel.
3. Aucune mesure de conversion (clic CTA, événements checkout) avant/après n'est avancée ici : elles
   exigent du trafic réel, et **aucun KPI n'est inventé** dans ce rapport.