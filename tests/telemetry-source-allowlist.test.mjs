#!/usr/bin/env node
import { validateEvent } from '../telemetry-worker/index.js';

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures++; console.log(`  FAIL ${name} ${detail}`); }
}

console.log('=== TELEMETRIE : allowlist des sources ===');

const known = ['google', 'yt', 'reddit', 'discord', 'forum', 'direct', 'other'];
for (const source of known) {
  const row = validateEvent({
    v: 1,
    event: 'page_view',
    page: '/',
    lang: 'en',
    props: { step: 'load', source }
  });
  check(`source autorisee : ${source}`, row !== null && row.source === source,
    `(row=${JSON.stringify(row)})`);
}

for (const source of ['tiktok', 'forums', 'https://example.com/?email=a@b.com', 'x'.repeat(80), 17]) {
  const row = validateEvent({
    v: 1,
    event: 'page_view',
    page: '/',
    lang: 'en',
    props: { step: 'load', source }
  });
  check(`source non autorisee normalisee en other : ${String(source).slice(0, 24)}`,
    row !== null && row.source === 'other', `(row=${JSON.stringify(row)})`);
}

/* Paywall et choix d'offre (2026-12-09) : noms fermes, jamais de conversion. */
for (const event of ['paywall_open', 'paywall_cta_click', 'plan_selected', 'demo_cta_view', 'demo_cta_click']) {
  const row = validateEvent({ v: 1, event, page: '/companion.html', lang: 'en', props: { step: 'free' } });
  check(`evenement autorise : ${event}`, row !== null && row.event === event, `(row=${JSON.stringify(row)})`);
}
{
  const row = validateEvent({ v: 1, event: 'paywall_hack', page: '/', lang: 'en', props: {} });
  check('evenement inconnu toujours refuse', row === null, `(row=${JSON.stringify(row)})`);
}
{
  const row = validateEvent({ v: 1, event: 'payment_return', page: '/success.html', lang: 'en', props: { step: 'success', ref: 'sid_0123456789abcdef01234567' } });
  check('payment_return accepte avec empreinte courte', row !== null && row.step === 'success' && row.ref === 'sid_0123456789abcdef01234567', `(row=${JSON.stringify(row)})`);
  const raw = validateEvent({ v: 1, event: 'payment_return', page: '/success.html', lang: 'en', props: { step: 'success', ref: 'cs_live_a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2' } });
  check('session_id Stripe brut refuse (jamais stocke)', raw === null, `(row=${JSON.stringify(raw)})`);
  const badStep = validateEvent({ v: 1, event: 'payment_return', page: '/success.html', lang: 'en', props: { step: 'paid' } });
  check('payment_return : etape inconnue acceptee comme step libre valide', badStep !== null && badStep.step === 'paid');
}

/* Affichage de l'offre : le nom et l'etape reels du site (#buy -> step buy)
   restent dans la liste fermee du collecteur. */
{
  const row = validateEvent({ v: 1, event: 'offer_view', page: '/buy.html', lang: 'en', props: { step: 'buy', source: 'direct' } });
  check('offer_view sur /buy.html accepte (etape buy)',
    row !== null && row.event === 'offer_view' && row.step === 'buy', `(row=${JSON.stringify(row)})`);
}

console.log(failures === 0 ? '\nTELEMETRIE SOURCES : OK' : `\nTELEMETRIE SOURCES : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
