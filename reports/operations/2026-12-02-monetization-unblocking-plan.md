# BOT-WOW — Plan de déblocage monétisation (2026-12-02)

**Dépôt :** https://github.com/aveca/bot-wow
**Branche de travail :** `agent/docs/botwow-monetization-unblocking-plan-20261202`
**Base :** `origin/main` @ `d259ef3`
**Périmètre :** établir, dans l'ordre, comment obtenir des paiements puis des visites — **sans** toucher aux prix, au checkout public, aux secrets, aux déploiements ni aux dossiers verrouillés (`legal/`, `docs/`, `tests/` hors ajout de tests de régression).

> Convention de preuve (AGENTS.md) : **[V]** = directement vérifié (commande et sortie citées) · **[R]** = rapporté par une mission antérieure (lien fourni) · **[N]** = non encore vérifié.
> **Aucune action de ce plan n'est déclarée exécutée.** Il liste des décisions à prendre et les preuves attendues de chacune.

> **Rectification 2026-12-03T18:55Z (mission `BOTWOW-PWA-WORKER-20261203`, issue #247 — `issuecomment-7388528615` puis `issuecomment-7388670063`) :** deux conclusions de ce plan sont **méthodologiquement fausses** et sont corrigées sur place dans le tableau ci-dessous. (1) Un `404 not_found` obtenu sur une route POST-only (ex. `/api/stripe-webhook`) est la réponse **attendue** par le code de `main` pour une requête non conforme : il ne prouve pas l'absence de la route. La preuve valable de présence reste le `POST` documenté renvoyant 400 sur signature invalide. (2) Le Worker de télémétrie `botwow-telemetry` **est déployé** en production (version #6 du 2026-10-25, publication manuelle) sur `bot-wow.com/api/track` ; ce qui n'est pas déployé est la **nouvelle version** porteuse de `checkout_abandoned`. Les formulations « Worker de télémétrie non déployé » sont littéralement inexactes pour la version #6.

---

## 1. État de l'argent, mesuré aujourd'hui

Mesures directes du 2026-12-02T20:18Z (lecture seule : aucune session, aucun paiement, aucun e-mail créé) :

| Fait | Valeur | Preuve |
|---|---|---|
| Pages d'achat | 8 locales servent les 2 Payment Links LIVE | sondes `GET /xx/buy` HTTP 200, 2 liens, prix rendus **[V]** |
| Bouton d'achat | lien Stripe direct, pas de formulaire, pas de checkout applicatif | `tests/live-offers.test.mjs` + sondes **[V]** |
| Route `/api/checkout` | existe en production mais **n'est appelée par aucune page** | `POST {}` → **400 `invalid_email`** **[V]** |
| Route `/api/stripe-webhook` (livraison automatique) | **présence non prouvée par la méthode utilisée** — *rectification 2026-12-03T18:55Z, voir #247* | `POST {}` → **404 `not_found`** ; ce 404 est **indistingable** de la réponse attendue par `main` pour un `GET`/`POST` non conforme sur une route POST-only (`jsonError2`), donc il **ne prouve pas l'absence** de la route **[V pour la mesure, NON VÉRIFIÉ pour l'absence]** |
| `/api/config` | produit fantôme `bot-wow-lifetime` 20 € qu'aucune page n'appelle | `GET` → `{"product":"bot-wow-lifetime","priceEur":20,"currency":"eur","bitcoin":{"enabled":true,"address":null}}` **[V]** |
| Worker en service | `version 1.0.0` ; **routes POST-only non prouvées absentes** (une sonde `GET` renvoie leur 404 attendu) — *rectification 2026-12-03T18:55Z, voir #247* | `GET /health` **[V]** ; « dérive source/LIVE » **non établie par cette méthode** **[R à revérifier]** |
| Paiements confirmés BOT-WOW | **0** ; 6 sessions Checkout ouvertes non payées, sans e-mail client ; 0 clic CTA sur 24 h | contrôle Stripe LIVE + D1 du 2026-11-11, blocage B-revenue **[R]** |
| Nom de compte affiché sur Stripe | « bot » (« Payez en toute sécurité sur bot ») | sondes Stripe CHECKOUT du 2026-11-14 **[R]** — à revérifier |
| Profil fiscal Stripe | `pending` (siège social manquant) | blocage B-legal **[R]** |

**Lecture :** le fait de vendre est en place (liens LIVE, prix cohérents). Ce qui empêche l'argent d'entrer n'est pas un bouton manquant :

1. **Confiance du paiement** : compte affiché « bot », fiscalité `pending`, identité légale du vendeur non publiée.
2. **Livraison non automatisée** : le webhook Stripe n'est pas déployé → chaque vente se ferait manuellement (les pages le disent honnêtement).
3. **Aucune mesure du tunnel** : impossible aujourd'hui de savoir si des visiteurs cliquent (PR #220 de reporting D1 existe mais est en conflit avec `main`).

---

## 2. Ordre des actions

### Étape 1 — Prouver le chemin de l'argent une fois, de bout en bout (propriétaire, 0 code)

- **Action :** acheter une fois l'offre réelle via une des pages (ou se la rembourser), puis livrer honnêtement la clé par e-mail — exactement ce que la copie promet.
- **Pourquoi en premier :** c'est la seule action qui transforme « 0 paiement » en « 1 paiement livré » et valide d'un coup le bouton, le prix affiché, la relance manuelle et le délai de réponse.
- **Preuve attendue :** référence de paiement côté Stripe (dashboard propriétaire) + copie de l'e-mail de livraison. Aucune écriture D1/R2, aucun déploiement.
- **Statut :** [N] — non fait.

### Étape 2 — Réparer la confiance autour du paiement (propriétaire, dashboard Stripe uniquement)

- **A1 — Compte Stripe :** nom d'affichage (« bot »), description d'activité, politique de remboursement affichée.
- **A2 — Fiscalité :** renseigner le head office (Stripe Tax `pending` → actif). Bloque la facturation propre dès que le volume monte.
- **A3 — Identité légale du vendeur :** publiée sur les pages légales (dossier `legal/` verrouillé : intervention dédiée, avec autorisation).
- **Preuve attendue :** capture/réglage Stripe Tax `active` ; page de paiement réaffichée avec un nom de compte compréhensible (sonde GET du lien de paiement, lecture seule).
- **Statut :** [N] — blocages B-legal existants.

### Étape 3 — Automatiser la livraison après paiement (propriétaire : autorisation de déploiement Worker)

- **A4 —** Déployer le Worker depuis `main` (le code source contient la route webhook Stripe signée ; la production a répondu 404 à un `POST {}` — *rectification 2026-12-03T18:55Z : ce 404 ne prouve pas l'absence de la route, car un `GET`/`POST` non conforme sur une route POST-only renvoie exactement cette réponse ; la preuve de présence reste le `POST` documenté renvoyant 400 sur signature invalide*). Requis côté propriétaire : secret `STRIPE_WEBHOOK_SECRET` configuré et décision sur `RELEASE_STATUS` (B-release-status).
- **A5 —** Aligner `/api/config` sur la réalité commerciale (aujourd'hui un produit fantôme `bot-wow-lifetime` 20 € qu'aucune page n'appelle **[V]**) : soit l'offre réelle (Planner/Studio), soit aucune offre — jamais une offre fantôme.
- **Vérification demandable :** `POST /api/stripe-webhook` sans signature → 400 signature invalide (route présente) ; test sandbox existant `tests/delivery-replay.test.mjs` (Mollie/Resend/D1/R2 simulés) ; **puis** un paiement réel unique et remboursé, autorisé explicitement par le propriétaire.
- **Statut :** [N].

### Étape 4 — Lever les blocages produit (propriétaire, décisions écrites)

- **A6 — Droits de redistribution du runtime** `aveca/Casinobabe` (B-licence : aucune licence dans la source) : décider ce que Planner/Studio livrent réellement. C'est la limite de fond du modèle actuel : aujourd'hui le site vend des outils d'information (pas d'automatisation, EULA Blizzard affichée), ce qui est conforme — mais le produit ne peut pas grandir au-delà sans droits écrits.
- **A7 — Artefact R2** (B-r2-live) : remplacer l'objet « not verified » par le paquet reproductible **après** A6, avec autorisation d'écriture R2.
- **A8 — Build release** (B-release-terms) : `--release` reste refusé tant que les droits et la police DejaVu ne sont pas prouvés.
- **A9 — Mollie dédié** (B-mollie) : profil BOT-WOW dédié + revue de la PR #90, seulement si un second rail de paiement est souhaité.

### Étape 5 — Mesurer (code, autorisable, à faire avant toute action « visites »)

Sans chiffres, toute action d'acquisition est un tir à l'aveugle. Dans l'ordre :

- **A10 — PR #220** (`fix(revenue-report): read-only D1 reporting and verified revenue funnel`, `scripts/revenue-report.mjs` + test) : rapports D1/Stripe en lecture seule ; elle est `CONFLICTING` avec `main` aujourd'hui **[V]** → à rebaser. Livrable : `page_view`, `cta_click`, `checkout_requested`, paiements confirmés, licences/demandes séparées.
- **A11 — PR #226** (`docs(buy): clarify delivery`) : copie de livraison honnête → rebase et vérification.
- **A12 — PR #219 / #211** (SEO canonique/OG, détection d'abandon de tunnel) : rebase ; sans dépendance nouvelle.
- **Preuve attendue :** CI verte sur le SHA rebasé + un rapport réel exécuté en lecture seule, sans donnée client affichée.

### Étape 6 — Visites (seulement après les étapes 1-3)

- **A13 — ContenuSEO existant** : pages déjà multilingues (8 locales), sitemaps présents. Travail utilitaire : guides (dossier `guides/`), angles « route planner / marges », titres/métas déjà suivis par `tests/i18n-hreflang.test.mjs`.
- **A14 — Acquisition payante : explicitement hors périmètre** — dépense publicitaire non autorisée dans les missions (cf. `AGENTS.md`, interdits sans autorisation explicite du propriétaire). À décider par le propriétaire avec un budget.
- **Contraintes de copie à respecter dans toute page modifiée** (garde-fous existants, à repasser en CI) : `tests/release-availability.test.mjs` (aucune promesse de livraison immédiate, automatisation refusée, pas de formulaire e-mail, liens présents), `tests/live-offers.test.mjs` (aucun libellé d'attente), `tests/commercial-consistency.test.mjs` (invariants EN/FR), `tests/e2e/tap-targets.spec.mjs` (non-recouvrement des cibles).

---

## 3. Séquence recommandée (résumé)

| # | Action | Qui | Code ? | Preuve de sortie |
|---|---|---|---|---|
| 1 | Achat réel unique (remboursable) + livraison honnête | propriétaire | non | référence paiement Stripe + e-mail livré |
| 2 | A1-A3 confiance paiement (nom compte, Tax, identité vendeur) | propriétaire | non (sauf `legal/` dédié) | Tax `active`, checkout réaffiché |
| 3 | A4-A5 déploiement Worker + webhook + config réalignée | propriétaire (autorisation) | oui (branche PR) | webhook 400 signée, sandbox OK, paiement test remboursé |
| 4 | A6-A9 blocages produit (licence, R2, release, Mollie) | propriétaire | selon décision | décisions écrites puis builds/tests verts |
| 5 | A10-A12 mesure (rebaser #220/#226/#219/#211) | agent | oui | rapports D1 réels + CI verte |
| 6 | A13 visites (contenu SEO) ; A14 payant hors périmètre | agent / propriétaire | oui (contenu) | trafic + clics mesurés dans D1 |

## 4. Interdits rappelés (sans autorisation explicite du propriétaire)

Prix, checkout public, profil ou compte Mollie, secrets, déploiement Worker, écriture D1 ou R2, e-mail réel, DNS, suppression de données. Aucun tunnel de ce plan ne contourne la posture de conformité (l'EULA Blizzard reste affichée, l'automatisation refusée avant tout contact).

## 5. Prochaine action

Attendre les décisions propriétaire des étapes 2 et 3 (confiance + livraison automatisée) : ce sont les deux seules qui transforment le trafic existant en revenus. Côté code, la prochaine action autorisable est A10 (rebase de la PR #220) dès que le propriétaire donne son feu vert.