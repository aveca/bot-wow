# BOT-WOW — préparation Stripe pour la première vente réelle

Date : 2026-12-10 · Repo : `aveca/bot-wow` · main au départ : `ded665f8`
Site : https://bot-wow.com/ · Contact : botwow@outlook.com
Aucune modification Stripe n'a été faite. Document préparatoire uniquement.

## 1. Fiche exacte des réglages Stripe à appliquer (par le propriétaire)

### A. Identité marchande (Dashboard → Paramètres → Branding / Infos entreprise)

| Champ | Valeur recommandée | Source / preuve |
|---|---|---|
| Nom marchand affiché | **BOT-WOW** | nom utilisé partout sur le site (`logo` nav, titres, footer) |
| Icône / logo | `docs/mobile/icons/icon-512.png` (512×512 PNG, rendu depuis `icons/icon.svg`) | logo officiel déjà dans le dépôt ; source SVG versionnée |
| Couleur de marque | **#c9a227** (or BOT-WOW, couleur des boutons d'achat) | `assets/theme.css` `--gold:#c9a227` ; bouton `.btn-gold` |
| Couleur de fond du site | `#0a0c12` (fond) / `#06070a` (fond profond) | `assets/theme.css` `--bg`, `--bg-deep` |
| Accent secondaire | `#5fb4d8` (cyan sonar) | `assets/theme.css` `--cyan` |
| Texte | `#e8ecf2` | `assets/theme.css` `--txt` |
| Nom commercial / site | BOT-WOW · https://bot-wow.com/ | pages publiées |
| Adresse légale / raison sociale | **À saisir par le propriétaire** : aucune identité juridique n'est documentée dans le dépôt. Le footer affiche tantôt « BOT-WOW », tantôt « Casinobabe » (nom de composant produit) : ne pas inventer. | `cancel.html` vs `success.html` |

Lisibilité mobile : l'icône 512×512 est un carré sombre avec sonar cyan et ancre or ; elle reste lisible réduite. Vérifier l'aperçu mobile dans Stripe après téléversement.

### B. Redirections des Payment Links (Dashboard → Produits → Payment Links → [lien] → Après le paiement)

| Payment Link | Succès | Annulation |
|---|---|---|
| Planner `plink_1UbIoJRnrMmUAHDtGYXfbz3m` | `https://bot-wow.com/success.html?session_id={CHECKOUT_SESSION_ID}` | `https://bot-wow.com/cancel.html` |
| Studio `plink_1UbIoKRnrMmUAHDtQnO7HFRk` | `https://bot-wow.com/success.html?session_id={CHECKOUT_SESSION_ID}` | `https://bot-wow.com/cancel.html` |

- `{CHECKOUT_SESSION_ID}` est **compatible** avec les Payment Links : la documentation officielle Stripe (`docs.stripe.com/payment-links/post-payment`) le confirme pour l'URL de redirection « After the payment ».
- `success.html` accepte ce paramètre sans le refléter (aucune injection possible : vérifié avec une charge hostile, rien n'est affiché). Il n'est pas encore exploité pour l'attribution : à instrumenter plus tard si utile.
- Une URL sans `{CHECKOUT_SESSION_ID}` fonctionne aussi ; on perd seulement le lien direct retour ↔ session.
- **Version française** : `fr/success.html` et `fr/cancel.html` existent. Une redirection localisée par visiteur n'est **pas possible** avec un Payment Link partagé : la redirection est statique pour le lien. Solutions possibles (à décider) : garder EN, ou page de retour bilingue (comme `thanks.html`), ou redirecteur lisant un paramètre ajouté au clic. Ne pas casser l'attribution : garder `session_id` dans tous les cas.

### C. Webhook Stripe (Dashboard → Développeurs → Webhooks)

| Élément | Valeur attendue |
|---|---|
| Endpoint | `https://api.bot-wow.com/api/stripe-webhook` |
| Événement principal | `checkout.session.completed` |
| Événements de révocation | `charge.refunded`, `charge.dispute.created`, `charge.dispute.funds_withdrawn` |
| Signature | `Stripe-Signature` vérifiée par le Worker (secret `STRIPE_WEBHOOK_SECRET` présent, valeur jamais lue) |
| Statut | Actif, et événements récents sans erreur |

Contrôles de sécurité **vérifiés dans le code déployé** (`worker/index.js`) :

| Contrôle | Emplacement | Comportement prouvé |
|---|---|---|
| Route POST | L3960 | seule méthode acceptée |
| Secret absent | L503-505 | 500 fail-closed |
| Signature absente / invalide / expirée | L513-517 | 400 |
| Événement dupliqué | L578-593 + PK `webhook_events` | rejeu → `resumeFulfillment` idempotent (L603-607) |
| Montant / devise | L564-569 | 400 si incohérent avec l'offre résolue |
| Offre / palier | L940-957 | `price_key` depuis métadonnées, sinon Payment Link ID |
| Commande unique | L717-735 | `orders.provider_id` UNIQUE |
| Licence | L745-750 | création idempotente, statut = palier |
| E-mail | L1478-1507 | Resend, consigné dans `deliveries` |
| Échec D1 | L590-593 | 500 → Stripe retente |
| Échec Resend | L1500-1506 | livraison « pending » + `delivery_failed`, réponse 200 → reprise par `/api/resend` (jamais de refacturation) |
| `journey_id` | L598 | métadonnées ou `client_reference_id` du Payment Link |

## 2. Logo et couleurs identifiés

- **Logo officiel** : `icons/icon.svg` (512×512, source PWA) → PNG existants `docs/mobile/icons/icon-512.png` (et `icon-192.png`, `apple-touch-icon.png`, `icon-maskable-512.png`). Le petit favicon `assets/favicon.svg` est la variante 32×32.
- **Marque sur le site** : le mot-symbole de la nav est un triangle + croix (SVG inline) ; il n'existe pas de PNG horizontal officiel dans le dépôt.
- **Couleurs** : or `#c9a227` (action), cyan `#5fb4d8` (accent sonar), fond `#0a0c12` / `#06070a`, texte `#e8ecf2`.

## 3. État réel des pages de retour (mesuré en production, 2026-12-10)

| Page | HTTP | H1 réel | noindex | Paramètre hostile reflété | Erreurs console | Débordement 390px |
|---|---|---|---|---|---|---|
| `/success.html` | 200 | Thank you! Your payment is recorded by Stripe | oui | non | 0 | 0 |
| `/thanks.html` | 200 | Thank you! Your payment is recorded by Stripe | oui | non | 0 | 0 |
| `/cancel.html` | 200 | Payment cancelled, nothing was charged | oui | non | 0 | 0 |
| `/fr/success.html` | 200 | Merci ! Votre paiement est enregistré par Stripe | oui | non | 0 | 0 |
| `/fr/cancel.html` | 200 | Paiement annulé, rien n'a été débité | oui | non | 0 | 0 |
| `/buy.html` | 200 | Planner and Studio (2 boutons Stripe) | - | non | 0 | 0 |
| `/fr/buy.html` | 200 | Planner et Studio (2 boutons Stripe) | - | non | 0 | 0 |

`success.html` et `thanks.html` écrivent explicitement que la page ne confirme pas le paiement : une page affichée n'est **jamais** une preuve de paiement. Aucune clé, aucun e-mail, aucun identifiant client n'est affiché ou transmis par ces pages.

## 4. État réel du webhook et des contrôles

- Endpoint en production : HTTPS, `api.bot-wow.com`, POST non signé → **400** (joint et fail-closed), clé d'accès inconnue → **404**, clé absente → **400** : sondé le 2026-12-10.
- Worker déployé : `botwow-api` `89008c86-9141-49df-9e61-9f7ebb014ed2` (main `db1b25ff`, code du webhook identique à main sauf docs).
- Aucun événement Stripe réel reçu à ce jour : `webhook_events` Stripe = 0, commandes Stripe = 0, livraisons = 0 (D1, lecture seule).
- La configuration de l'endpoint côté Stripe (URL, événements, statut) n'est **pas** lisible par l'agent : à contrôler dans le dashboard.

## 5. Résultats des tests

- Vérifications HTTP/navigateur ci-dessus : 7 pages, 0 erreur console, 0 débordement, 0 réflexion de paramètre.
- Correspondance Payment Link ↔ Worker : page Planner = `plink_1UbIoJRnrMmUAHDtGYXfbz3m`, page Studio = `plink_1UbIoKRnrMmUAHDtQnO7HFRk` = constantes du Worker.
- Chaîne de livraison prouvée par fixtures : `tests/stripe-webhook-proof.mjs` (127 contrôles), dont signature invalide, montant/devise faux, doublons, rejeu, erreurs D1/Resend, licence, e-mail, `/api/access`.
- `npm test` exit 0, `npm run validate` exit 0 (dernier état main).

## 6. Correctifs éventuels

**Aucun correctif de code n'est justifié par ce cycle.** Le seul écart relevé est l'incohérence de stamp sur `assets/payment-links.js` (`?v=7c457df1` en EN, `?v=91f5f0fa` en FR) : pre-existant, sans impact fonctionnel prouvé ; à nettoyer lors d'une passe dédiée. Aucun prix, lien, checkout, webhook ni secret modifié.

## 7. SHA déployé

Aucun changement de code dans cette mission. L'état documenté est publié par la PR de documentation associée ; le Worker reste `89008c86`, le site `d8f24187` (`951a38c9`).

## 8. Checklist de vérification après configuration (par le propriétaire puis l'agent)

| # | Contrôle | Méthode non financière | Preuve attendue |
|---|---|---|---|
| 1 | Nom marchand BOT-WOW visible | ouvrir le lien Planner en fenêtre privée | en-tête « BOT-WOW », plus « bot » |
| 2 | Logo et couleurs cohérents | même page, mobile 390 et desktop | icône carrée BOT-WOW, bouton doré |
| 3 | Planner et Studio affichent les bons produits | les 2 liens | « BOT-WOW Planner 9,00 € » / « Studio 29,00 € » |
| 4 | Redirection succès correcte | dashboard : valeur de l'URL ; puis 1 vraie vente | URL = success.html + session_id, page servie 200 |
| 5 | Redirection annulation correcte | sur la page Stripe, action retour/annulation sans payer | atterrissage sur cancel.html |
| 6 | Webhook configuré et actif | dashboard → Webhooks | endpoint listé, statut actif |
| 7 | `checkout.session.completed` sélectionné | détail de l'endpoint | événement coché |
| 8 | Endpoint accessible | `POST https://api.bot-wow.com/api/stripe-webhook` sans signature | **400** (jamais 200) |
| 9 | Signature vérifiée | signature invalide | **400** ; test unitaire déjà vert |
| 10 | Aucun doublon commande/licence/e-mail | après la 1re vente : `node scripts/ops/sales-reconciliation.mjs` | 1 commande, 1 licence, 1 livraison, 0 anomalie |

Rappels honnêtes : une réponse HTTP 200 ne prouve pas un webhook correctement configuré ; seule la 1re vente réelle prouve la chaîne complète. Stripe envoie aussi un e-mail au propriétaire après le premier paiement, et les métriques du Payment Link (vues, ventes, revenus) sont disponibles dans le dashboard.

## 9. Actions en attente du propriétaire (dashboard Stripe)

1. Corriger le nom marchand « bot » → **BOT-WOW** et téléverser `docs/mobile/icons/icon-512.png`, couleur `#c9a227`.
2. Configurer succès/annulation des 2 Payment Links (valeurs du §1.B).
3. Vérifier l'endpoint webhook et les événements du §1.C.
4. Décider de la version FR ou bilingue des pages de retour.
5. Renseigner la raison sociale réelle (non documentée dans le dépôt).
