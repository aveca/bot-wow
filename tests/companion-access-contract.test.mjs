#!/usr/bin/env node
/**
 * tests/companion-access-contract.test.mjs — contrat exécutable de
 * l'activation Companion (`POST /api/access`).
 *
 * POURQUOI CE TEST
 * ----------------
 * Le 2026-12-08, une sonde GET sur https://api.bot-wow.com/api/access a été
 * interprétée comme « route absente » alors que la route n'accepte que POST :
 * un GET retombe légitimement en 404. La confusion a produit un faux blocage
 * P1 « /api/access est 404 » dans #247. Ce test fige le contrat réel pour
 * qu'il ne repose plus sur une sonde de méthode inadaptée :
 *
 *   - le Worker de `worker/index.js` importé TEL QUEL route POST /api/access
 *     vers handleCompanionAccess (pas de copie du code, pas de mock du routeur) ;
 *   - une clé planner/studio valide rend 200 {ok:true,tier} ;
 *   - une clé inconnue rend 404 invalid_key, une clé révoquée est refusée ;
 *   - clé absente / JSON invalide rend 400 ; dépassement de quota rend 429 ;
 *   - GET /api/access reste 404 (méthode unique) : c'est le comportement
 *     attendu, pas une panne ;
 *   - la page `companion.html` appelle l'URL exacte servie par le Worker
 *     (`https://api.bot-wow.com/api/access`, POST, corps JSON {key}) et
 *     `wrangler.toml` expose bien ce domaine sur `botwow-api`.
 *
 * Aucune donnée réelle, aucune clé réelle, aucun appel réseau : la table D1
 * est simulée en mémoire et toute requête SQL inattendue échoue bruyamment.
 */
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..');

let failures = 0;
let checks = 0;
function check(name, ok, detail = '') {
  checks += 1;
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
}

/* ---------------------------------------------------------- Worker réel */
const workerSource = readFileSync(join(REPO, 'worker', 'index.js'), 'utf8');
const workerPath = join(HERE, '.worker-under-test-access.mjs');
writeFileSync(workerPath, workerSource);
const worker = (await import(pathToFileURL(workerPath).href + '?t=' + Date.now())).default;
try { rmSync(workerPath, { force: true }); } catch {}

/* ------------------------------------------------------------- fixtures */
const LICENSES = {
  'WOW-PLANNER-TEST-0001': 'planner',
  'WOW-STUDIO-TEST-0002': 'studio',
  'WOW-REVOKED-TEST-0003': 'revoked',
};
const IP = '203.0.113.9';

function createEnv({ rateLimited = false, ip = IP } = {}) {
  const store = new Map();
  if (rateLimited) {
    store.set(`ratelimit:access:${ip}`, JSON.stringify({ count: 20, resetAt: Date.now() + 60_000 }));
  }
  const kv = {
    async get(key, opts) {
      const value = store.get(key);
      if (value === undefined) return null;
      return opts && opts.type === 'json' ? JSON.parse(value) : value;
    },
    async put(key, value) { store.set(key, value); },
  };
  const DB = {
    prepare(sql) {
      if (!/^\s*SELECT status FROM licenses WHERE key = \? LIMIT 1\s*$/.test(sql)) {
        throw new Error('requête SQL inattendue : ' + sql);
      }
      return {
        bind(key) {
          return {
            async first() {
              const status = LICENSES[String(key)];
              return status ? { status } : null;
            },
          };
        },
      };
    },
  };
  return {
    DB,
    RATE_LIMIT: kv,
    ASSETS: { fetch: async () => new Response('', { status: 404 }) },
  };
}

function accessRequest(body, { method = 'POST', raw = false, ip = IP } = {}) {
  return new Request('https://api.bot-wow.com/api/access', {
    method,
    headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': ip },
    body: method === 'GET' ? undefined : (raw ? body : JSON.stringify(body)),
  });
}

async function readJson(res) {
  try { return await res.json(); } catch { return null; }
}

/* --------------------------------------------------- contrat exécutable */
console.log('=== CONTRAT API/ACCESS (activation Companion) ===');

{
  const env = createEnv({ ip: '203.0.113.10' });
  const res = await worker.fetch(accessRequest({ key: 'wow-planner-test-0001' }, { ip: '203.0.113.10' }), env, {});
  const body = await readJson(res);
  check('A1 clé Planner valide -> 200', res.status === 200, `status=${res.status}`);
  check('A2 tier planner renvoyé', body && body.ok === true && body.tier === 'planner', JSON.stringify(body));
}

{
  const env = createEnv({ ip: '203.0.113.11' });
  const res = await worker.fetch(accessRequest({ key: 'WOW-STUDIO-TEST-0002' }, { ip: '203.0.113.11' }), env, {});
  const body = await readJson(res);
  check('A3 clé Studio valide -> 200 tier studio', res.status === 200 && body && body.tier === 'studio', `status=${res.status} ${JSON.stringify(body)}`);
}

{
  const env = createEnv({ ip: '203.0.113.12' });
  const res = await worker.fetch(accessRequest({ key: 'WOW-INCONNUE-9999' }, { ip: '203.0.113.12' }), env, {});
  const body = await readJson(res);
  check('A4 clé inconnue -> 404 invalid_key', res.status === 404 && body && body.error === 'invalid_key', `status=${res.status} ${JSON.stringify(body)}`);
}

{
  const env = createEnv({ ip: '203.0.113.13' });
  const res = await worker.fetch(accessRequest({ key: 'WOW-REVOKED-TEST-0003' }, { ip: '203.0.113.13' }), env, {});
  const body = await readJson(res);
  check('A5 clé révoquée -> aucun accès (404)', res.status === 404 && body && body.ok === false, `status=${res.status} ${JSON.stringify(body)}`);
}

{
  const env = createEnv({ ip: '203.0.113.14' });
  const res = await worker.fetch(accessRequest({ key: '' }, { ip: '203.0.113.14' }), env, {});
  const body = await readJson(res);
  check('A6 clé vide -> 400 missing_key', res.status === 400 && body && body.error === 'missing_key', `status=${res.status} ${JSON.stringify(body)}`);
}

{
  const env = createEnv({ ip: '203.0.113.15' });
  const res = await worker.fetch(accessRequest('pas du json', { raw: true, ip: '203.0.113.15' }), env, {});
  const body = await readJson(res);
  check('A7 corps non JSON -> 400 invalid_json', res.status === 400 && body && body.error === 'invalid_json', `status=${res.status} ${JSON.stringify(body)}`);
}

{
  const env = createEnv({ rateLimited: true, ip: '203.0.113.16' });
  const res = await worker.fetch(accessRequest({ key: 'WOW-PLANNER-TEST-0001' }, { ip: '203.0.113.16' }), env, {});
  const body = await readJson(res);
  check('A8 quota dépassé -> 429 rate_limited', res.status === 429 && body && body.error === 'rate_limited', `status=${res.status} ${JSON.stringify(body)}`);
}

{
  const env = createEnv({ ip: '203.0.113.17' });
  const res = await worker.fetch(accessRequest(null, { method: 'GET', ip: '203.0.113.17' }), env, {});
  check('A9 GET -> 404 : méthode unique POST, pas une panne (cause du faux blocage)', res.status === 404, `status=${res.status}`);
}

{
  const env = createEnv({ ip: '203.0.113.18' });
  const res = await worker.fetch(accessRequest(null, { method: 'OPTIONS', ip: '203.0.113.18' }), env, {});
  check('A10 preflight OPTIONS -> 204', res.status === 204, `status=${res.status}`);
  check('A11 CORS limité à bot-wow.com',
    res.headers.get('access-control-allow-origin') === 'https://bot-wow.com',
    String(res.headers.get('access-control-allow-origin')));
}

/* --------------------------------------- cohérence page / Worker / route */
{
  const page = readFileSync(join(REPO, 'companion.html'), 'utf8');
  check('B1 companion.html appelle exactement https://api.bot-wow.com/api/access',
    /fetch\("https:\/\/api\.bot-wow\.com\/api\/access"/.test(page));
  /* `key` peut etre en propriete raccourcie et accompagne de `journey_id`
     (mesure 2026-12-23) : le contrat exige POST + JSON contenant `key`. */
  check('B2 companion.html utilise POST et un corps JSON {key}',
    /method:\s*"POST"/.test(page) && /JSON\.stringify\(\{\s*key\b/.test(page));

  const wrangler = readFileSync(join(REPO, 'wrangler.toml'), 'utf8');
  check('B3 wrangler.toml expose api.bot-wow.com en custom domain du Worker',
    /pattern\s*=\s*"api\.bot-wow\.com"/.test(wrangler) && /custom_domain\s*=\s*true/.test(wrangler));
  check('B4 le Worker servi sur ce domaine est bien botwow-api',
    /name\s*=\s*"botwow-api"/.test(wrangler));
}

console.log('');
console.log(failures === 0 ? 'CONTRAT API/ACCESS : OK' : `CONTRAT API/ACCESS : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
