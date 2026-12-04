# BOTWOW-LIVE-FR-PAGE-CACHE-RECONCILIATION — 2026-12-03

Issue : https://github.com/aveca/bot-wow/issues/131
Mission : `BOTWOW-LIVE-FR-PAGE-CACHE-RECONCILIATION-20261203`
Branche : `agent/live/botwow-live-fr-legacy-verify-20261203`
Base : `origin/main` = `1e6be12f0d250e3a0d836a79de3a4fab5130182f`
Worktree : `C:\factory\worktrees\botwow-live131`
Agent : opencode/aveca
Nature : **lecture seule**. Aucune mutation (aucune purge de cache, aucune règle
`_redirects` modifiée, aucun déploiement, aucun POST, aucun paiement, aucun
secret touché).

## 1. Ce que l'issue demandait et ce qui manquait

L'issue #131 demandait, depuis novembre, des **GET HTTP bruts no-cache** de
`https://bot-wow.com` (routes FR/EN, `/buy`, `/fr/buy`, FAQ, fiche produit,
anciennes routes SEO) confrontés à la source `main`, avec capture des en-têtes
(`cf-cache-status`, `Age`, `ETag`, `Last-Modified`).

Les commentaires #1–#13 de novembre reposaient sur des instantanés de lecteur
web et des comparaisons visuelles. **Le GET brut no-cache demandé n'avait jamais
été produit.** C'est le livrable de la présente mission.

## 2. Méthode (reproductible)

1. Artefact de référence construit depuis `origin/main` (`1e6be12`), sans aucun
   fichier source modifié :
   `node scripts/build-site.mjs _site` → exit 0, 101 fichiers HTML, 157 fichiers,
   stamp d'assets `625a9dcd`, aucune entrée `ab/`.
2. Sweep de **243 chemins** en GET brut, 6 travailleurs, en-têtes imposés :
   `Cache-Control: no-cache`, `Pragma: no-cache`, `Accept-Encoding: identity`,
   `User-Agent: BOTWOW-live-reconciliation/20261203 (read-only GET)`.
   Chemins : chaque page HTML publiée (avec et sans extension), les historiques
   routes SEO, les chemins sensibles, les manifests.
   Variante cache-bust sur chaque chemin : `?cb=<nonce>` (même nonce).
   Aucune redirection n'est suivie : le statut et l'en-tête `location` sont
   enregistrés tels que servis (corps d'une 308 = 0 octet).
3. Confrontation octet puis **par jetons HTML**, après neutralisation des
   transformations de bord Cloudflare (détaillées au §4).

Artefacts de mesure (locaux à la machine, hors dépôt) :
`%TEMP%\opencode\live131\get-results.json`, `%TEMP%\opencode\live131\bodies\`,
scripts `%TEMP%\opencode\live131-{get,compare,delta,final,final2,final3,commercial,
stripe,sec,cb,rollup,diff2,slug,buy}.cjs`.

## 3. Statuts servis (243 GET bruts, no-cache)

| Statut | Nb | Signification vérifiée |
|---|---|---|
| 200 | 105 | 102 HTML + `sitemap.xml` + `robots.txt` + `version.txt` |
| 308 | 113 | normalisation d'URL propres Cloudflare Pages (`/x` → `/x.html`, `/x/` → index), **toutes les cibles existent dans l'artefact**, corps de redirection = 0 octet |
| 302 | 4 | règles de sécurité `_redirects` → `/404.html` : `/migrations/0001_consents.sql`, `/node_modules/left-pad/package.json`, `/scripts/build-site.mjs`, `/wrangler.toml` |
| 404 | 21 | 19 pages 404 HTML + 2 `text/plain` « Not found » (voir §6) |

Routes SEO historiques — **toutes en 404**, aucune ne sert de contenu :
`/wow-wotlk-bot`, `/bot-wow-gratuit`, `/bot-wow-gratuit.html`,
`/wow-leveling-bot`, `/bot-wow-farm`, `/bot-wow-tbc`, `/bot-wow-rotation`,
`/bot-wow-telechargement`, `/telechargement`, `/telechargement-bot-wow`,
`/gratuit`, `/download`, `/buy.php`, `/index.php`, `/fr/index.php`.
Également 404 : `/guides/` et `/legal/` (pages d'index seules) alors que
`/guides/wow-fishing-route-planner/` et `/legal/*.html` existent et répondent 200.

## 4. Réconciliation du contenu — le delta apparent n'était pas du contenu

Comparaison brute initiale : **104 des 105 pages servies faisaient ~700 octets de
plus** que l'artefact local, premier écart à l'offset 15/18 avec contexte
identique. Diagnostiqué en trois causes, aucune n'étant une divergence de build :

1. **Balise Cloudflare Web Analytics** injectée par le bord
   (`static.cloudflareinsights.com/beacon.min.js`, `data-cf-beacon` avec jeton).
2. **Obfuscation d'e-mails Cloudflare** : tout `mailto:` du source est réécrit en
   `<a href="/cdn-cgi/l/email-protection#…">` + `<span class="__cf_email__"
   data-cfemail="…">[email protected]</span>`, complété d'un script
   `email-decode.min.js`. Décodage par clé XOR (premier octet du hexadécimal),
   appliqué aux deux formes d'ancre.
3. **Fins de ligne** : l'artefact CI est en LF, le checkout Windows en CRLF
   (`core.autocrlf`).

Comparaison finale au niveau des **jetons HTML** (ordre des attributs trié,
blancs inter-balises neutralisés, `<script>`/`<style>` écartés, e-mails décodés,
CRLF/LF unifiés) :

> **105 pages servies équivalentes à l'artefact `origin/main`, 0 delta de contenu
> réel.** (104/105 au premier passage ; le dernier résidu,
> `/docs/commercial-reset/qualification`, était un artefact de mon normalisateur :
> le `<span>` obfusqué décodé donne bien `email botwow@outlook.com`, identique à
> la source.)

Fichiers non HTML confrontés :

| Chemin | Verdict |
|---|---|
| `/version.txt` | IDENTIQUE |
| `/robots.txt` | IDENTIQUE |
| `/sitemap-commercial.xml`, `/sitemap-guides.xml` | IDENTIQUE |
| `/assets/site.css`, `/assets/style.css`, `/assets/app.js` | IDENTIQUE |
| `/assets/payment-links.js`, `/assets/lang-suggest.js` | IDENTIQUE |
| `/assets/favicon.svg` | IDENTIQUE |
| `/assets/pixel/og-botwow.png`, `/assets/pixel/buddy.png` | IDENTIQUE (binaire) |

**Preuve d'identité des assets.** `scripts/versionne-assets.mjs`
(`computeStamp`) dérive le stamp du **contenu** des assets, normalisé CRLF→LF,
sans date : `625a9dcd`. Ce stamp est référencé à l'identique par les pages
servies (`?v=625a9dcd`), présent dans `version.txt` servi, et produit par le
build local depuis `1e6be12`. L'égalité du stamp prouve l'identité des assets
au bit près, indépendamment des transformations de bord.

**Conclusion.** Le contenu réellement servi sur l'apexe est **identique** à
l'artefact construit depuis `origin/main` (`1e6be12`). Ce n'est pas la preuve de
l'identité du déploiement Cloudflare (voir §8).

## 5. Réconciliation du cache

Sur les 243 GET :

| Mesure | Valeur |
|---|---|
| `cf-cache-status` | `DYNAMIC` ×240, **absent** ×2 (réponses Worker), `REVALIDATED` ×1 |
| HIT de bord | **0** |
| En-tête `Age` | **0** réponse |
| `ETag` | 3 réponses seulement (`/robots.txt`, `/sitemap.xml`, `/version.txt`) |
| `Last-Modified` | 0 réponse |

- Les pages HTML sont servies `public, max-age=0, must-revalidate` +
  `cf-cache-status: DYNAMIC` → **rien n'est mis en cache de bord pour le HTML**.
  Il n'y a donc **aucun cache de page à réconcilier** : le contenu servi est le
  contenu courant de l'origine, pas une entrée périmée.
- Seul `/robots.txt` est réellement caché : `public, max-age=14400,
  must-revalidate`, `cf-cache-status: REVALIDATED` (→ `MISS` sous cache-bust).
  `sitemap.xml` et `version.txt` : `public, max-age=0, must-revalidate`, `DYNAMIC`.

**Variante cache-bust (`?cb=<nonce>`) sur les 243 chemins :**

- 148 corps identiques au bit.
- 91 corps diffèrent — **uniquement** dans le chiffré de l'obfuscation e-mail
  Cloudflare. Chaque différence est une série de Runs d'exactement **40 octets**
  (2 par ancre obfusquée), longueur totale constante. Cloudflare ré-encode les
  e-mails avec une **clé aléatoire par réponse** : la même page servie deux fois
  produit des chaînes obfusquées différentes. Ce n'est ni un delta de cache, ni un
  delta de contenu.
- 1 seul changement de statut : `/package.json` passe de **404** à **302 →
  `/404.html`** (voir §6).

## 6. Chemins sensibles — trois saveurs de 404, aucune fuite

| Comportement | Chemins | Signature |
|---|---|---|
| 302 → `/404.html` | `/wrangler.toml`, `/scripts/*`, `/tests/`, `/migrations/`, `/node_modules/*`, `/dist/*`, `/.github/*` | `text/plain;charset=UTF-8`, 24 o (`Moved Permanently`-style body), `cf-cache-status: DYNAMIC` |
| 404 `text/plain` « Not found » (9 o), `cache-control: no-store`, **sans `cf-cache-status`** | `/package.json`, `/package-lock.json`, `/worker/*` | même signature que `/api/*` (JSON `{"ok":false,"error":"not_found","message":"Endpoint not found"}`) → **couche Worker en amont de Pages** |
| 404 HTML (2 737 o) | `/.env`, `/.git/config`, `/_redirects`, `/_headers` | `text/html; charset=utf-8`, `cf-cache-status: DYNAMIC` |

Lecture :

- Les règles de sécurité de `_redirects` **sont appliquées côté live** sur
  `/wrangler.toml`, `/scripts/*`, `/tests/`, `/migrations/`, `/node_modules/*`,
  `/dist/*`, `/.github/*`. Ces règles sont **inchangées dans `_redirects` depuis
  `128788a` (2026-10-22)** ; seuls des commentaires ont été ajoutés ensuite
  (`dfc1158`, `3245f0c`, `017882a`). Le `_redirects` déployé porte donc bien les
  règles du dépôt.
- `/package.json`, `/package-lock.json` et `/worker/*` reçoivent une réponse
  **Worker** (« Not found ») avant que Pages ne consulte `_redirects`. Le 404
  observé en GET simple sur `/package.json` **n'est pas l'absence de la règle** :
  sous `?cb=<nonce>`, le même chemin renvoie **302 → `/404.html`**. C'est donc
  une réponse de bord `no-store` (non revalidée) qui masquait la règle.
  La règle existe et le résultat de sécurité est correct dans les deux cas.
- `_redirects` et `_headers` en 404 : ce sont des **fichiers de configuration**
  Pages, pas des assets statiques — comportement attendu, à ne pas interpréter
  comme un déploiement périmé (correction d'une note antérieure de l'historique
  de l'issue).
- `/.404` : `/404.html` renvoie 308 → `/404`, qui sert la page 404 en 200.

**Aucun chemin sensible ne sert de contenu sur l'apexe.**

## 7. État commercial observé (lecture seule, aucune action de paiement)

- Les 8 pages d'achat servies (`/buy`, `/fr/buy`, `/de/buy`, `/es/buy`,
  `/it/buy`, `/pl/buy`, `/pt-br/buy`, `/ru/buy`) portent **exactement** les deux
  liens de paiement connus, identiques à la source :
  - Planner 9,00 € → `https://buy.stripe.com/4gM4gB62W4749MO78C63K01`
  - Studio 29,00 € → `https://buy.stripe.com/eVqdRb8b4dHE6AC50u63K02`
- Un troisième identifiant Stripe apparaît dans les corps servis :
  `00wbJ3gHAdHEf78fF863K00`. Il provient de `assets/payment-links.js`, où il est
  déclaré **`RETIRED_PAYMENT_LINK`** (« lien historique de réservation bêta est
  refusé »), présent à l'identique dans la source. **Ce n'est pas un lien de
  paiement vivant.**
- Les pages déclarent : « The automation client is not for sale » /
  « Le client d'automatisation n'est pas en vente » et « This page cannot take a
  new payment » / « Cette page ne prend pas de nouveau paiement » — cohérent avec
  l'offre unique en vigueur.
- Surface de collecte HTML : `<form>` sur `/companion` (4 formulaires, 15
  champs), `/positionnement` (2/4), `/docs/commercial-reset/qualification`
  (1/1, envoi `mailto:`). **Aucun formulaire HTML ne poste vers un processeur de
  paiement** ; les paiements passent par les liens Stripe.
- Adresses récupérées depuis l'obfuscation servie : `support@bot-wow.com`,
  `botwow@outlook.com`.

## 8. Statuts séparés (ne pas confondre)

- **CONTENU RÉCONCILIÉ** : oui — 105/105 pages + assets + sitemaps + `version.txt`
  identiques à l'artefact `origin/main` après neutralisation des transformations
  de bord.
- **CACHE RÉCONCILIÉ** : oui — 0 HIT de bord, 0 `Age`, HTML en `max-age=0` +
  `DYNAMIC` ; les 91 écarts de corps entre GET simple et cache-bust sont
  intégralement l'obfuscation e-mail à clé aléatoire.
- **DÉPLOYÉ / identité du déploiement** : **NON VÉRIFIÉ**. Ni l'ID du projet
  Cloudflare Pages, ni le SHA source du déploiement, ni l'ID de déploiement n'ont
  pu être lus (pas de jeton Cloudflare disponible). L'identité du contenu servi et
  le stamp `625a9dcd` sont la **preuve par substitution**, pas la preuve de
  l'identité du déploiement.
- **Mécanisme d'aiguillage** `/package.json`, `/package-lock.json`, `/worker/*`,
  `/api/*` vers la couche Worker : **NON VÉRIFIÉ** (route Worker de tableau de
  bord, Redirect Rule, ou Pages Function — non déterminable sans jeton). Seul le
  comportement observé est établi.
- **Fonctionnement des liens Stripe** : **NON VÉRIFIÉ** et hors périmètre — aucune
  action de paiement n'a été faite.

## 9. Note d'anti-récurrence (pour les agents suivants)

- **Symptôme** : « 104 pages live font ~700 octets de plus que le build ; le
  déploiement est périmé / `_redirects` n'est pas appliqué. »
- **Cause** : trois transformations de bord, pas un build divergent — balise
  Web Analytics, obfuscation e-mail à clé aléatoire par réponse, CRLF↔LF. Plus
  une réponse Worker `no-store` en amont de Pages sur `/package.json`,
  `/package-lock.json` et `/worker/*`.
- **Correction de méthode** : comparer au niveau des jetons HTML après
  normalisation (e-mails décodés, beacon retiré, attributs triés, blancs
  inter-balises neutralisés) — jamais comparer des octets bruts ou des corps de
  lecteur web. Le stamp d'assets (`computeStamp`, hash de contenu normalisé
  CRLF→LF) est le raccourci le plus robuste : s'il est égal, les assets sont
  identiques.
- **Contrôle à ne plus refaire** : `?cb=<nonce>` sur un chemin couvert par une
  règle `_redirects` distingue « la règle est absente du déploiement » (le
  cache-bust redonne le même 404) de « une réponse de bord masque la règle »
  (le cache-bust fait apparaître le 302). C'était le deuxième cas ici.
- **Piège de collecte** : ne pas déduire un slug de deux chemins distincts qui se
  confondent (`/x` et `/x/`) — ici la collision est inoffensive (le corps de la
  page 200 est écrit en dernier), mais un contrôle explicite évite de masquer un
  vrai delta. Vérifié : 13 collisions, 0 dangereuse.

## 10. Prochaine action

Publier ces preuves sur l'issue #131 (commentaire), fusionner la présente mise à
jour documentaire, puis — si le propriétaire le souhaite — lire l'identifiant du
déploiement Cloudflare avec un jeton pour clore le statut « DÉPLOYÉ » resté
NON VÉRIFIÉ. Aucune action de cache, de règle, de déploiement ou de paiement
n'est requise par ces conclusions.