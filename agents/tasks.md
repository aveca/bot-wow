# Tâches

| id | scope | status | preuve |
|---|---|---|---|
| 20261106-commercial-truth | agent-state, delivery-sandbox, api-route-map | done | https://github.com/aveca/bot-wow/pull/129 |
| owner-beta-reservation | réservation bêta Stripe 20 €, transparence et suivi des paiements | done | Décision propriétaire reçue 2026-11-11 : Payment Link Stripe LIVE actif pour une réservation unique, non livrable immédiatement, livraison manuelle après validation finale, remboursement intégral si impossible. PR #188 fusionnée et déployée. Ne pas demander à nouveau l'autorisation de réservation ; ne pas vendre de licence logicielle tant que les droits runtime restent bloquants. |
| pr-90-mollie-profileid | credential Mollie | open-elsewhere | PR brouillon #90, ne pas dupliquer |
| 20261106-api-head | api-head-readonly | done | https://github.com/aveca/bot-wow/pull/129 — en production, déploiement `6ca34fa3-198a-44b8-a6ed-300e7db37f99` |
| 20261107-legal-draft | legal-draft | done | Verrou expiré 2026-11-10, libéré. Champs juridiques A COMPLETER, achat toujours fermé. Voir agents/locks.md. |
| 20261107-r2-provenance | r2-provenance | done | Verrou expiré 2026-11-10, libéré. PR #124, hash live revérifié. Voir agents/locks.md. |
| 20261107-mollie-prep | mollie-profile-prep | done | Verrou expiré 2026-11-10, libéré. PR #90, profileId encore absent. Voir agents/locks.md. |
| 20261107-checkout-flag | checkout-flag-draft | done | Verrou expiré 2026-11-10, libéré. PR brouillon seulement, checkout fermé. Voir agents/locks.md. |

| 20261107-package-reproducibility | runtime-package-reproducibility | done | Verrou expiré 2026-11-10, libéré. Paquet de distribution reproductible au bit (`F8138F3C…`, 1 344 366 o) + empreinte canonique du contenu ; écart R2 live chiffré (6 fichiers non commités, 2 exécutables hors manifeste) ; aucune écriture R2. Voir agents/locks.md. |
| BOTWOW-P0-PACKAGE-INTEGRITY-PR150-20261108 | package-integrity | done | PR #150 durcie et rebasee sur main 158222e ; CI verte sur e28626d ; preuve sur #151 |
| BOTWOW-PIXELBUDDY-STYLE-STOREFRONT-READINESS-20261107 | storefront-product-sheet | done | Fiche produit PixelBuddy-style EN+FR, registre de modules parite, provenance publiee, pas de checkout ; PR #154 fusionnee dans main c1cbb0a (2026-11-08T10:51:25Z) ; preuve sur #142 |
| BOTWOW-P0-REAL-PAYMENT-TEST-PREP-20261107 | p0-real-payment-test-prep | in-progress | Mission #144 : ACK started publie, produits/licence verifies, PR #150 durcie, PR #154 rebase + empreintes, Mollie non re-verifiable (rapporte) |
| BOTWOW-P0-PACKAGE-INTEGRITY-PR150-20261108 | package-integrity | done | 3 defauts corriges dans la PR #150 (symlinks, digest fail-closed, provenance CLI) + tests negatifs ; CI verte sur e28626d ; https://github.com/aveca/bot-wow/issues/151#issuecomment-6720399057 |
| 20261109-pixel-skin | storefront-pixel-skin | done | https://github.com/aveca/bot-wow/pull/172 commit 2900e3004e02235266eff39207498ddf3b801f67 |
| 20261110-purchase-intent-telemetry | purchase-intent-telemetry | done | PR #176 : `nav-buy` remplacé par `nav-status` sur les accueils EN/FR ; `cta_click` conservé, plus de faux `checkout_requested` ; test du vrai Analytics + HTML EN/FR ajouté |
| 20261111-package-merge-resolution | runtime-package-merge,delivery-coverage | done | `main` = `0774272320a0f811d7cba56cd8def120497d7f6d`. #179 `aa02ad3` (00:39:36Z) → #185 `4a3b657` (00:51:39Z) → #186 `0774272` (01:05:37Z) fusionnées en squash. #182 fermée sans fusion, couverture restituée sur branche neuve depuis `main`. Nouveau paquet réel byte-identique ×2 `7d48c2496c83bbdf12e2beac6aab42d5ba66b7fb3bb65725c746b1c10d89f335` (180 805 o). `--release` refusé : droits client non publiés. Rapport : reports/operations/2026-11-11-package-merge-and-delivery-restitution.md |
| 20261111-ci-pr195-agent-state-locks | agent-state-test-fixture | done | Correction CI de la PR #195 (`factory/corrections-20261111`) : `validate` et `ui-quality` échouaient sur la MÊME assertion de `tests/agent-state-locks.test.mjs` (seuil codé en dur `legacyConflicts >= 5` = nombre de verrous actifs du jour). Test rendu indépendant de l'heure et du cycle de vie des verrous (instant figé `NOW`, scénario construit sur une ligne réelle normalisée) + garde-fou anti-récurrence (section 8). Contrôles 36 → 43. Preuve bac à sable : ancien test FAIL 3/3, nouveau PASS 3/3 ; mutations détectées. Aucun contrôle désactivé, aucun autre test touché. PR #195 (ouverte, non mergée). |
| 20261201-stripe-audit | stripe-fulfillment-audit-20261201 | active | Issue #247 + PR #249 (commit a438e2c, puis 08ac7e1 pour le rapport). Preuves publiees sur https://github.com/aveca/bot-wow/issues/247#issuecomment-7329237983. Prochaine action : P1 conversion, meme worktree. |

