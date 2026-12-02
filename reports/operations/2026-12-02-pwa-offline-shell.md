# BOT-WOW — PWA offline shell integrity

- task_id: `BOTWOW-PWA-OFFLINE-SHELL-20261202-01`
- repository: `aveca/bot-wow`
- branch: `agent/mobile/botwow-mobile-pwa-20261127`
- base_sha: `3f8ed666376e9a659f45cdb4922059cb78c26626`
- previous_head_sha: `6b89d2c2b64e4cfa0a295cf75013e1af9de3e271`
- status: implementation committed to the existing PR branch; CI pending
- humanGate: false
- moneyPath: false

## Cause
The previous service worker pre-cached the document, manifest and icons, but not the theme stylesheet or favicon. Its fetch handler cached every successful same-origin GET instead of an explicit shell allowlist. Its activation handler deleted every Cache Storage entry on the origin, including caches owned by unrelated applications.

## Correction
- Pre-cache `assets/theme.css` and the current stamped favicon.
- Use network-first with cache fallback for shell assets.
- Cache only the explicit shell allowlist; bypass `/api` and unknown same-origin resources.
- Delete only old caches with the `botwow-mobile-shell-` prefix.
- Bump the shell cache version to v2.

## Regression coverage
- Theme stylesheet and favicon exist in the shell cache.
- A non-allowlisted same-origin resource (`/robots.txt`) is not cached.
- An unrelated origin cache survives activation.
- The PWA remains styled and usable after an offline reload.

## Exclusions
No checkout, payment, webhook, fulfillment, licence, price, secrets, bindings, D1, R2, DNS, Worker, email or production deployment changes.

## Tests / delivery
- Local runtime: `LOCAL_RUNTIME_UNVERIFIED`; no local machine or browser was accessed.
- GitHub Actions: pending on the exact new PR head.
- Merge / deploy / live: not performed.
- Rollback: revert the targeted PWA correction commit on the PR branch; production unchanged.

Next action: verify Validate and UI quality on the exact pushed SHA, then update the lock and report with terminal CI results.
