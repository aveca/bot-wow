#!/usr/bin/env node
/**
 * tests/legacy-license-recovery.test.mjs - compatibilite retroactive des
 * licences historiques.
 *
 * CONTEXTE PROUVE (D1 production, 2026-12-10) : les 5 licences existantes ont
 * le statut `active`, statut historique defini par la migration 0002
 * (`active | revoked | expired`) pour l'offre unique `bot-wow-lifetime` a
 * 20 EUR (commandes bitcoin_manual). Le Companion (/api/access) n'acceptait
 * que `planner` et `studio` : ces clients valides etaient refuses en 404.
 *
 * REGLE VERIFIEE :
 *   - `active` (historique)  -> acces Planner, jamais Studio par defaut ;
 *   - `planner` / `studio`   -> palier exact ;
 *   - `revoked`, `expired`, statut inconnu, cle inconnue -> refus 404 ;
 *   - cle vide -> 400 ; JSON invalide -> 400 ;
 *   - aucune ecriture D1 : seule la lecture de la licence est autorisee
 *     (idempotence, fail-closed).
 */
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log('  ok   ' + name);
  else { failures += 1; console.log('  FAIL ' + name + (detail ? ' ' + detail : '')); }
}

const workerSource = readFileSync(join(REPO, 'worker', 'index.js'), 'utf8');
const workerPath = join(HERE, '.worker-legacy-recovery.mjs');
writeFileSync(workerPath, workerSource);
const worker = (await import('file:///' + workerPath.replace(/\\/g, '/') + '?t=' + Date.now())).default;
rmSync(workerPath, { force: true });

const SELECT_RE = /^SELECT status FROM licenses WHERE key = \? LIMIT 1$/;
function createEnv(rows, { rateLimited = false } = {}) {
  const reads = [];
  const writes = [];
  return {
    reads,
    writes,
    env: {
      DB: {
        prepare(sql) {
          const s = String(sql).replace(/\s+/g, ' ').trim();
          if (!SELECT_RE.test(s)) {
            writes.push(s);
            throw new Error('ecriture D1 inattendue : ' + s);
          }
          return {
            bind(key) {
              reads.push(key);
              return { first: async () => rows[key] || null };
            },
          };
        },
      },
      RATE_LIMIT: {
        get: async () => null,
        put: async () => {},
      },
    },
  };
}

let accessIpCounter = 0;
async function access(env, body, raw = null) {
  const req = new Request('https://api.bot-wow.com/api/access', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'cf-connecting-ip': `2001:db8::${++accessIpCounter}`,
    },
    body: raw === null ? JSON.stringify(body) : raw,
  });
  const res = await worker.fetch(req, env, {});
  return { status: res.status, body: await res.json() };
}

console.log('=== RECUPERATION DES LICENCES HERITEES (/api/access) ===');

const ACTIVE = 'BOTW-QAAAA-BBBB-CCCC-RCQN';
const PLANNER = 'BOTW-PAAAA-BBBB-CCCC-PLNR';
const STUDIO = 'BOTW-SAAAA-BBBB-CCCC-STRD';
const REVOKED = 'BOTW-RAAAA-BBBB-CCCC-REVK';
const EXPIRED = 'BOTW-EAAAA-BBBB-CCCC-EXPR';
const UNKNOWN_STATUS = 'BOTW-UAAAA-BBBB-CCCC-MYST';
const rows = {
  [ACTIVE]: { status: 'active' },
  [PLANNER]: { status: 'planner' },
  [STUDIO]: { status: 'studio' },
  [REVOKED]: { status: 'revoked' },
  [EXPIRED]: { status: 'expired' },
  [UNKNOWN_STATUS]: { status: 'funded' },
};

{
  const { env, writes } = createEnv(rows);
  const r = await access(env, { key: ACTIVE });
  check('licence historique active : 200', r.status === 200, `(status=${r.status})`);
  check('licence historique active : acces Planner', r.body.ok === true && r.body.tier === 'planner', JSON.stringify(r.body));
  check('licence historique active : marquee legacy', r.body.legacy === true, JSON.stringify(r.body));
  check('licence historique active : JAMAIS Studio par defaut', r.body.tier !== 'studio', JSON.stringify(r.body));
  check('aucune ecriture D1 pendant la lecture', writes.length === 0, writes.join(' | '));
}
for (const [label, key, expectedTier] of [
  ['licence Planner recente', PLANNER, 'planner'],
  ['licence Studio', STUDIO, 'studio'],
]) {
  const { env } = createEnv(rows);
  const r = await access(env, { key });
  check(`${label} : 200 + palier ${expectedTier}`, r.status === 200 && r.body.tier === expectedTier, JSON.stringify(r.body));
  check(`${label} : non legacy`, r.body.legacy === false, JSON.stringify(r.body));
}
for (const [label, key] of [
  ['licence revoquee', REVOKED],
  ['licence expiree', EXPIRED],
  ['statut inconnu', UNKNOWN_STATUS],
  ['cle inconnue', 'BOTW-ZZZZ-YYYY-XXXX-NONE'],
]) {
  const { env } = createEnv(rows);
  const r = await access(env, { key });
  check(`${label} : refusee 404 invalid_key`, r.status === 404 && r.body.error === 'invalid_key', `(status=${r.status} body=${JSON.stringify(r.body)})`);
}
{
  const { env } = createEnv(rows);
  const r = await access(env, { key: '' });
  check('cle vide : 400 missing_key', r.status === 400 && r.body.error === 'missing_key', JSON.stringify(r.body));
  const bad = await access(env, null, '{not json');
  check('JSON invalide : 400 invalid_json', bad.status === 400 && bad.body.error === 'invalid_json', JSON.stringify(bad.body));
  const lower = await access(env, { key: ACTIVE.toLowerCase() });
  check('cle en minuscules acceptee (normalisation)', lower.status === 200 && lower.body.tier === 'planner', JSON.stringify(lower.body));
}
{
  const { env } = createEnv(rows, { rateLimited: true });
  env.RATE_LIMIT.get = async () => ({ count: 99, resetAt: Date.now() + 60000 });
  const r = await access(env, { key: ACTIVE });
  check('rate limit : 429 fail-closed', r.status === 429 && r.body.error === 'rate_limited', JSON.stringify(r.body));
}

console.log('');
console.log(failures === 0 ? 'RECUPERATION LICENCES HERITEES : OK' : 'RECUPERATION LICENCES HERITEES : ' + failures + ' ECHEC(S)');
process.exit(failures === 0 ? 0 : 1);
