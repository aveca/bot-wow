# BOTWOW-P0-PAYWALL-USER-JOURNEY-20261209 — rapport

Date : 2026-12-09 · Repository : `aveca/bot-wow` · Site : https://bot-wow.com/
Worktree : `botwow-kit-20261209` · Branche : `kit/ux-purchase-20261209` (PR #322)
Aucun paiement réel n'a été effectué. Aucune donnée client n'a été lue.

## 1. État de `main`, des PR et de la production

| Élément | Valeur mesurée |
|---|---|
| `origin/main` | `773d3943` (fetch du 2026-12-09 ; merge #321) |
| PR #322 (ce chantier) | OPEN, MERGEABLE/CLEAN, base `main`, tête `0068ef91` après ce rapport |
| PR #323 (Worker) | OPEN **brouillon**, MERGEABLE/CLEAN, un commit `c39bee6d` |
| CI #322 | VERTE sur `25268b7f` (validate, ui-quality, package-candidate, GitGuardian) ; re-run sur les commits suivants |
| CI #323 | 4/4 pass |
| Production | `https://bot-wow.com/` HTTP 200 (Cloudflare) ; Worker `api.bot-wow.com` HTTP 200 |

**PR ouvertes qui possèdent les mêmes fichiers** (achat/accueil/compagnon/CSS/JS) : #316 (nav mobile), #295 (bannière langue), #292 (prix mobile + CTA sticky), #314 (muse), #243, #242, #117, #67, #53, #65 ; côté Worker : #138, #90, #61, #60, #30. Aucune nouvelle PR n'a été créée par cette mission : les corrections vont dans #322 (déjà propriétaire de ce périmètre) et #323 (Worker, brouillon).

**Distinction des environnements** :
- **Production** = `bot-wow.com` + `api.bot-wow.com`, déployée depuis `main` ; le Worker en service est **antérieur** au code de `main` (`/api/config` sert encore l'ancien produit et l'ancien contact).
- **Branche de travail** = `kit/ux-purchase-20261209` (#322), corrections testées mais **NON déployées**.
- **Environnement de test** = build local `_site/` sur `http://localhost:8811` + Chromium Playwright.

## 2. Matrice des parcours testés par langue et appareil

Langues réellement disponibles : **EN, FR, DE, ES, IT, PL, PT-BR, RU** (8). **JA et ZH n'existent pas** dans le site.

| Parcours | Langues | Résolutions |
|---|---|---|
| A. Accueil → CTA → offres → Stripe | 8/8 | 390x844 (toutes) |
| B/C. Compagnon : limite gratuite → offre | EN | 390x844 |
| D. Page d'achat directe → Planner/Studio → Stripe | 8/8 (clics réels EN/FR, href vérifiés 8/8) | 390x844 |
| E. Retour success/thanks | EN + FR | 390x844 |
| F. Annulation | EN + FR | 390x844 |
| G. Titulaire de licence → accès | EN | NON VÉRIFIABLE (aucune licence réelle disponible) |
| Accueil + achat (mesures) | EN | 320x568, 360x800, 390x844, 430x932, 768x1024, 1440x900 |

Captures : `artifacts/ui/paywall-2026-12-09/` (10 captures), données brutes `artifacts/ui/paywall-audit*.json`, `paywall-companion.json`, `stripe-read.json`.

## 3. Résultat du test paywall (Compagnon)

**Il n'existe aucun composant `PremiumModal.jsx` ni de modale de paywall dans ce dépôt** (vanilla HTML/JS). Le paywall réel est un plafond par palier sur `companion.html` :

| Situation | Résultat mesuré |
|---|---|
| Nouvel utilisateur sans compte | `Current access: free. Spot cap: 4.` ; export, listes et journal désactivés |
| Atteinte de la limite gratuite | 4 spots acceptés, 5e et 6e refusés : **avant** `Cap reached (4).` sans offre ni lien ; **corrigé dans #322** : le message cite Planner 12 spots + export (9,00 €) et Studio 40 spots + listes + journal (29,00 €) avec « See the offers » |
| Clé invalide (prod) | « Key not accepted. No access was granted. » — honnête, aucun accès accordé |
| `/api/access` sans clé / clé inconnue | `400 {"error":"missing_key"}` / `404 {"error":"invalid_key"}` (fail-closed) |
| Rechargement de page | palier, spots et clé **perdus** (`free`, 0 spot, champ vide) : un client payant doit ressaisir sa clé à chaque session |
| Réapparition excessive | non : le paywall ne se déclenche qu'à la soumission, pas de pop-up |
| Erreurs JS | aucune sur le Compagnon (hors ressource 404 en prod) |

## 4. Résultat du parcours Planner

- 8/8 langues : accueil → 1 tap → `buy.html#buy` → bouton Planner à **y = 933 px** (390x844) → page Stripe.
- Clic réel vérifié EN/FR : `https://buy.stripe.com/4gM4gB62W4749MO78C63K01`.
- Page Stripe réellement rendue (lecture seule, sans payer) : **« BOT-WOW Planner 9,00 € », mode Live, e-mail demandé**.
- 2 taps au total. Premier bouton de paiement : 931-1128 px selon la largeur (320→430), 1005 px à 768, 1112 px à 1440.

## 5. Résultat du parcours Studio

- Même chemins : bouton Studio à **y = 1570 px** (390x844), sous Planner.
- Clic réel vérifié EN/FR : `https://buy.stripe.com/eVqdRb8b4dHE6AC50u63K02`.
- Page Stripe réelle : **« BOT-WOW Studio 29,00 € », mode Live**.
- En production (avant déploiement de #322) : Studio est **au-dessus** de Planner (1903 vs 2084 px) et les deux sont à plus de 2 écrans.

## 6. Résultat des retours success et cancel

| Page | Local (#322) | Production mesurée |
|---|---|---|
| `success.html` | H1 « Thank you! Your payment is recorded by Stripe », 3 étapes (reçu Stripe, clé sous `[DELAY TO BE DECIDED]`, ouvrir le Companion), bouton « Open the Companion », contact | H1 « Payment status — not confirmed here », **aucun bouton**, cul-de-sac |
| `thanks.html` | Même contenu EN + FR, 6 étapes, deux boutons | Contenu de statut bilingue, sans étapes |
| `cancel.html` | H1 « Payment cancelled, nothing was charged » + « Back to the offers » + réserve honnête si un débit apparaît malgré tout | Ancien statut sans retour aux offres |

La redirection post-paiement des Payment Links (`success_url`) reste **NON VÉRIFIÉE** : elle se règle dans le dashboard Stripe, non lisible sans le MCP Stripe.

## 7. Vérification technique paiement → webhook → licence

| Maillon | Preuve | Statut |
|---|---|---|
| 1. Offre affichée | `buy.html` + 7 langues : Planner 9,00 € / Studio 29,00 € | DIRECTEMENT VÉRIFIÉ |
| 2. Produit/montant au checkout | pages Stripe réelles : Planner 9,00 €, Studio 29,00 €, Live mode | DIRECTEMENT VÉRIFIÉ (rendu) ; configuration Stripe (prix, metadata, success_url) NON VÉRIFIÉE |
| 3. Webhook reçu/validé | `handleStripeWebhook` : 400 sans signature, 400 signature invalide, 500 sans secret ; filtre des événements ; `amount_total`/devise contrôlés contre l'offre | VÉRIFIÉ EN CODE + tests unitaires ; aucun événement réel prouvé |
| 4. Licence créée | `INSERT INTO licenses` dans `fulfillOrder`, idempotence par événement, `license_created` émis | VÉRIFIÉ EN CODE + tests ; aucune licence réelle prouvée |
| 5. Livraison e-mail | Resend, fail-closed sans `RESEND_API_KEY`, `delivery_sent`/`delivery_failed` | VÉRIFIÉ EN CODE + tests ; aucune livraison réelle prouvée |
| 6. Activation / accès | `/api/access` lit `licenses.status` → tier ; aucune activation comptée, aucun événement `license_activated` | VÉRIFIÉ EN CODE ; accès d'un vrai client NON VÉRIFIÉ |

**Aucun `checkout.session.completed` payé, aucune licence et aucune livraison Stripe ne sont prouvés en production.** Les rapports antérieurs (PR #290, #312, #315) établissent 0 commande Stripe, 0 événement webhook Stripe, 0 livraison ; ils sont **rapportés**, non re-mesurés ici (pas d'accès D1/Stripe). Un clic Stripe ou une session créée n'est **pas** une vente.

## 8. Funnel analytique et données réellement disponibles

Événements réellement implémentés :

- Client (`assets/analytics.js`) : `page_view`, `cta_click`, `checkout_start`, `checkout_requested`, `checkout_error`, `checkout_abandoned`.
- Serveur (`worker/index.js`) : `checkout_created`, `checkout_failed`, `checkout_expired`, `payment_failed`, `payment_confirmed`, `payment_success`, `license_created`, `entitlement_granted`, `delivery_sent`, `delivery_failed`.

Demandés mais **absents** : `paywall_open`, `paywall_close`, `paywall_cta_click`, `plan_selected`, `license_activated`.
- `journey_id` existe côté serveur mais **ne traverse pas les Payment Links directs** (il n'est posé que sur les sessions créées par `/api/checkout`) : le pont navigateur → webhook est perdu sur le chemin principal.
- Déduplication client présente ; les événements serveur portent `journey_id` quand disponible.

**Volumes indisponibles** : aucun accès D1 dans cette session, GA4/Search Console non connectés. Étapes non mesurables : visite → engagement → paywall → choix d'offre → checkout → paiement confirmé → licence → activation. Le tableau des volumes ne peut pas être rempli sans accès aux données ; ne pas l'inventer.

## 9. Défauts prouvés

| # | Défaut | Gravité | Preuve | Fichier |
|---|---|---|---|---|
| D1 | Achat mobile : bouton Stripe à 1903/2084 px, Studio avant Planner | P0 conversion | prod 390x844, captures `prod_buy_mobile.png` | `buy.html` + 7 langues, CSS `price-wrap` |
| D2 | `success.html` prod : aucun bouton, aucune étape | P0 post-paiement | capture `prod_success_mobile.png` | `success.html` |
| D3 | Accueil : 1re phrase négative + encadré EULA au-dessus de l'offre | P1 conversion | capture `prod_home_mobile.png` | 8 `index.html` |
| D4 | En-tête mobile 183 px, 8 liens de langue à 23 px | P1 UX | mesure audit | `assets/site.css`, `premium.css` |
| D5 | Retour annulation sans chemin vers les offres | P1 | prod | `cancel.html` |
| D6 | Paywall à la limite gratuite sans offre ni lien | P1 conversion | capture `local_companion_cap_mobile.png` | `companion.html` |
| D7 | Clé et spots perdus au rechargement du Compagnon | P1 | `afterReload` | `companion.html` |
| D8 | Aucun événement d'activation de licence | P2 mesure | code | `worker/index.js` |
| D9 | `journey_id` non transmis par les Payment Links | P2 mesure | code | Stripe dashboard / metadata |
| D10 | Live : `/api/config` sert `bot-wow-lifetime` 20 € et `support@bot-wow.com` | P1 cohérence | sonde HTTP | Worker déployé (PR #323 prépare) |
| D11 | Nom de compte Stripe « bot » | P2 confiance | pages Stripe | Dashboard Stripe |
| D12 | `success_url` des Payment Links inconnu | P1 post-paiement | MCP Stripe absent | Dashboard Stripe |

Corrections : D1-D6 corrigés dans #322 (branche, non déployé) ; D10 préparé dans #323 (brouillon) ; D7-D9, D11, D12 non corrigés (décision ou accès requis).

## 10. Corrections effectuées, commits et PR

- **PR #322** (`kit/ux-purchase-20261209`) : `5b9dc21d` (achat mobile, en-tête, retours, contact, test C9), `b9e733a6` (état), `c73bbab0` (CTA hero 2 taps + tests e2e), `25268b7f` (câblage du test C9), `aec5ae9f` (état), `0068ef91` (paywall Compagnon : offre + lien).
- **PR #323** (`kit/worker-config-20261209`, brouillon) : `c39bee6d` (contact unique indépendant de l'env). Non mergée, non déployée.
- **Convergence** : PR #312 fermée comme doublon de #315. #313 et #314 laissées ouvertes (revue propriétaire).
- Aucune modification de prix, Payment Link, webhook, secret, binding ni déploiement.

## 11. Tests exécutés

| Commande | Résultat |
|---|---|
| `npm test` | **exit 0** (après les derniers changements) |
| `npm run validate` | **exit 0** |
| `node scripts/build-site.mjs _site` | exit 0 |
| Playwright tap-targets + responsive | **579 passed** |
| Playwright demo-quality | **66 passed** |
| Playwright mobile-companion | **30 passed** |
| Playwright complet | 741 passed / 0 failed après corrections (échec initial 6 = tests épinglant l'ancien CTA) |
| Audit 8 langues → Stripe | 8/8 langues, 2 taps, URLs Planner/Studio correctes |
| Audit 6 résolutions | 0 débordement horizontal, 0 erreur de page |

## 12. Défauts non vérifiés ou bloqués

- Montant/redirection/20 dernières sessions Stripe : **NON VÉRIFIÉS** (MCP Stripe absent de la session). Les montants ont toutefois été lus sur les pages Stripe rendues.
- Webhook réel, licences, livraisons, activations : **NON VÉRIFIÉS** (accès D1/Worker live limité ; aucune vente réelle).
- Parcours G (client titulaire) : **NON VÉRIFIABLE** sans licence réelle.
- GA4/Search Console : non connectés.
- JA/ZH : inexistants.
- Version exacte du Worker déployé : non relue via l'API Cloudflare dans ce cycle (MCP Cloudflare partiel).

## 13. Trois prochaines actions (par impact commercial)

1. **Merger #322 puis vérifier LIVE sur mobile** (2 taps accueil → Stripe, en-tête, page de retour) : c'est le plus gros levier de conversion, et la prod actuelle reste sur l'ancien parcours. Merge = propriétaire.
2. **Trancher B1 (délai d'envoi de la clé) et déployer #323** (B3), puis exercer **un vrai achat 9 €** de bout en bout et prouver la réception de la clé par e-mail : sans cette preuve, le dernier maillon (paiement → licence → livraison) reste une hypothèse.
3. **Rendre l'accès persistant dans le Compagnon** (session signée ou stockage local explicite) **et relier `journey_id`** entre navigateur, Stripe et webhook, puis émettre `license_activated` : sinon la mesure du tunnel restera aveugle après l'achat.
