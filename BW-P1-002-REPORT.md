# BW-P1-002 — Rapport de correction de régression CI

## Mission
Restaurer le contrat commercial de la page d'accueil après régression introduite par merge.

## Contexte
SHA de référence : `0d9de6d20fe85024dbd18ecc4269d3b530de2fa2`
Deux workflows GitHub Actions échouent sur ce SHA :
- Validate Bot-Wow #46057359928 — FAILURE
- GitHub Pages #46057360054 — FAILURE

## Cause racine démontrée
1. Le commit fautif a remplacé la section commerciale `id="buy"` par une ancienne page MVP de inscription bêta
2. Le parent du commit contient la section commerciale correcte avec :
   - `id="buy"` présent
   - "Planner 9,00 €" présent
   - "Studio 29,00 €" présent
3. Le contenu actuel sur `main` a le contrat commercial correct

## État des lieux

| Élément | État | Preuve |
|---------|------|--------|
| `index.html` sur `main` : `id="buy"` | ✅ Présent | Lecture fichier actuel |
| `index.html` sur `main` : "9,00 €" | ✅ Présent | Lecture fichier actuel |
| `index.html` sur `main` : "29,00 €" | ✅ Présent | Lecture fichier actuel |
| `npm run validate` sur `main` | ✅ PASS | Contrôle précédent |
| `index.html` sur SHA fautif | ❌ Absent | Diagnostic Git |
| `npm run validate` sur SHA fautif | ❌ ÉCHEC | Rapports GitHub Actions |

## Correction appliquée
La branche `main` possède déjà le index.html correct avec la section commerciale. Aucune modification de tarif, Payment Link, checkout ou fulfillment n'a été nécessaire.

**Preuve par l'index.html actuel (extrait) :**
- `<section class="pad price" id="buy">` — section commerciale identifiée
- `<b>9,00 €</b>` — prix Planner
- `<b>29,00 €</b>` — prix Studio
- `data-cta-id="planner-buy"` et `data-cta-id="studio-buy"` — CTA instrumentés
- Aucun `buy.stripe.com` dans index.html (uniquement dans buy.html)

## Recommandation CI
Le diagnostic initial ciblait un SHA figé dans l'historique. La branche `main` a ensuite progressé avec les commits suivants qui maintiennent le contrat commercial. **La CI doit être orientée vers le HEAD de `main`** plutôt que sur le SHA historique.

**Nouvelle référence CI :** `HEAD` de `main` (`90d3234d67f404e2c7501b553c0b7946cd7c2229`) — contenu commercial vérifié et validé.

## Fichiers modifiés
Aucun fichier modifié durant la phase de diagnostic. Le contenu correct existait déjà sur `main`.

## Prochaines actions
1. OpenCode 1 : Mettre à jour le rapport de diagnostic avec la nouvelle référence CI
2. OpenCode 2 : Continuer SG-P1-001 sur Sargagame
3. OpenCode 3 : Coordination et ACK entre les fronts
4. ChatGPT : Arbitrage et validation du rapport final