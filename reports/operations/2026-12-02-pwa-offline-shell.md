# BOT-WOW — PWA offline shell integrity

- task_id: `BOTWOW-PWA-OFFLINE-SHELL-20261202-01`
- repository: `aveca/bot-wow`
- branch: `agent/mobile/botwow-mobile-pwa-20261127`
- current base main: `fca16882b0cbd19198048d05adddf9404d71ac3c`
- synchronized merge commit: `09f1f2a19bfc69b4754f66647ae8a302d639d6b1`
- pre-sync branch head: `5e35af78c471e47ede8c38acfc4edad9a74ff85a`
- status: implementation and regression tests committed; CI pending on the current branch head
- humanGate: true for merge and production deployment; code/test work on the PR branch may proceed without a financial gate
- moneyPath: false

## Defects corrected

1. The service worker pre-cached the document, manifest and icons, but omitted `assets/theme.css` and the favicon. The offline page could therefore lose its shared theme if the user went offline before a controlled reload.
2. The fetch handler cached every successful same-origin GET instead of an explicit shell allowlist, and did not explicitly bypass same-origin `/api/` paths.
3. The activation handler deleted every Cache Storage entry on the origin, including caches owned by unrelated applications.
4. `showApi()` stored an object in localStorage while the shared `load()` helper accepted arrays only. The previous status could not be restored after a reload.
5. The manifest/page copy said nothing left the device even though the page requests public service status from `api.bot-wow.com` when online.

## Correction

- Pre-cache `assets/theme.css` and the current stamped favicon.
- Use network-first with cache fallback for shell assets.
- Cache only the explicit shell allowlist; bypass `/api` and unknown same-origin resources.
- Delete only old caches with the `botwow-mobile-shell-` prefix.
- Bump the shell cache version to v2.
- Add an object loader for the saved public-status state.
- State accurately that spots and journal remain local and only public status is requested online; support email is prepared in the visitor's mail app.

## Regression coverage

- Theme stylesheet and favicon exist in the shell cache.
- A non-allowlisted same-origin resource (`/robots.txt`) is not cached.
- An unrelated origin cache survives activation.
- The PWA remains styled and usable after an offline reload.
- A successful public-status response survives reload and is labelled `Cached` when the next request fails.
- Manifest and page privacy copy match the actual network behavior.

## Exclusions

No checkout, payment, webhook, fulfillment, licence, price, secrets, bindings, D1, R2, DNS, Worker, email or production deployment changes.

## Tests / delivery

- Local runtime: `LOCAL_RUNTIME_UNVERIFIED`; no local machine or browser was accessed.
- GitHub Actions: pending on the synchronized branch HEAD.
- Merge / deploy / live: not performed.
- iOS Safari / Android Chrome: not verified.
- Rollback: revert the targeted PWA correction commit on the PR branch; production unchanged.

Next action: verify Validate and UI quality on the exact branch HEAD `09f1f2a19bfc69b4754f66647ae8a302d639d6b1`. No local runtime was used.
