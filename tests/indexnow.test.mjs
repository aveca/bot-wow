#!/usr/bin/env node
/**
 * indexnow.test.mjs — contrat de scripts/seo/indexnow.mjs (fetch mocke).
 *
 * Verifie : URLs dedupliquees, host filtre, cle lue du fichier public,
 * 200/202 acceptes, 403/422 explicites, timeout gere, et AUCUN envoi sans
 * --submit (mode dry-run par defaut).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extractLocs,
  readSitemapUrls,
  normalizeUrlList,
  findKeyFile,
  readKey,
  buildPayload,
  submitIndexNow,
  parseArgs,
  main,
  MAX_URLS,
  HOST,
} from '../scripts/seo/indexnow.mjs';
import { FILES } from '../scripts/build-site.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) console.log(`  ok   ${name}`);
  else { failures += 1; console.log(`  FAIL ${name} ${detail}`); }
}
async function checkRejects(name, promise, pattern, detail = '') {
  try {
    await promise;
    check(name, false, `(aucune erreur${detail})`);
  } catch (err) {
    check(name, pattern.test(String(err && err.message)), `(message : ${err && err.message})`);
  }
}

console.log('=== INDEXNOW (soumission sitemap) ===');

const KEY = '0123456789abcdef0123456789abcdef';
const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'botwow-indexnow-'));
fs.writeFileSync(path.join(fixture, `${KEY}.txt`), KEY);
fs.writeFileSync(path.join(fixture, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://bot-wow.com/</loc></url>
  <url><loc>https://bot-wow.com/page-a.html</loc></url>
  <url><loc>https://bot-wow.com/page-a.html</loc></url>
  <url><loc>https://bot-wow.com/fr/page.html</loc></url>
  <url><loc>https://example.com/foreign</loc></url>
  <url><loc>http://bot-wow.com/insecure</loc></url>
  <url><loc>https://www.bot-wow.com/other</loc></url>
  <url><loc>https://bot-wow.com.evil.test/spoof</loc></url>
</urlset>`);
fs.writeFileSync(path.join(fixture, 'sitemap-commercial.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://bot-wow.com/page-b.html</loc></url>
</urlset>`);
fs.writeFileSync(path.join(fixture, 'sitemap-guides.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://bot-wow.com/page-a.html</loc></url>
  <url><loc>https://bot-wow.com/guides/wow-fishing-route-planner/</loc></url>
</urlset>`);
fs.writeFileSync(path.join(fixture, 'robots.txt'), 'Sitemap: https://bot-wow.com/sitemap.xml\n');

try {
  // 1. Lecture des sitemaps
  {
    const locs = extractLocs('<urlset><url><loc>https://bot-wow.com/a</loc></url><url><loc> https://bot-wow.com/b </loc></url></urlset>');
    check('extractLocs lit toutes les <loc>', locs.length === 2 && locs[0] === 'https://bot-wow.com/a' && locs[1] === 'https://bot-wow.com/b', `(${locs.join(', ')})`);

    const { files, urls } = readSitemapUrls(fixture);
    check('readSitemapUrls lit tous les sitemap*.xml',
      files.join(',') === 'sitemap-commercial.xml,sitemap-guides.xml,sitemap.xml', `(${files.join(', ')})`);
    check('readSitemapUrls ignore robots.txt', !files.includes('robots.txt'));
    check('readSitemapUrls collecte toutes les <loc>', urls.length === 11, `(${urls.length})`);
  }

  // 2. Filtre host + deduplication
  {
    const { urls } = readSitemapUrls(fixture);
    const list = normalizeUrlList(urls);
    check('host filtre : uniquement https://bot-wow.com/',
      list.every((u) => u.startsWith('https://bot-wow.com/')), `(${list.join(', ')})`);
    check('host filtre : domaines etrangers, http et sous-domaine exclus',
      !list.some((u) => /example\.com|insecure|www\.bot-wow\.com|evil\.test/.test(u)));
    check('URLs dedupliquees', new Set(list).size === list.length && list.filter((u) => u === 'https://bot-wow.com/page-a.html').length === 1);
    check('ordre preserve, doublon garde une fois',
      list.join(',') === [
        'https://bot-wow.com/page-b.html',
        'https://bot-wow.com/page-a.html',
        'https://bot-wow.com/guides/wow-fishing-route-planner/',
        'https://bot-wow.com/',
        'https://bot-wow.com/fr/page.html',
      ].join(','), `(${list.join(', ')})`);
    check('limite a 10000 URLs',
      normalizeUrlList(Array.from({ length: MAX_URLS + 5 }, (_, i) => `https://bot-wow.com/p${i}`)).length === MAX_URLS);
  }

  // 3. Cle lue du fichier public
  {
    const { key, file } = readKey(fixture);
    check('cle lue du fichier', key === KEY && file === `${KEY}.txt`, `(${file})`);
    check('findKeyFile retourne le fichier unique', findKeyFile(fixture) === `${KEY}.txt`);
    const payload = buildPayload({ key, urls: ['https://bot-wow.com/'] });
    check('payload IndexNow complet',
      payload.host === HOST && payload.key === KEY &&
      payload.keyLocation === `https://bot-wow.com/${KEY}.txt` &&
      payload.urlList.join(',') === 'https://bot-wow.com/');

    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'botwow-indexnow-nokey-'));
    let missing = '';
    try { readKey(empty); } catch (err) { missing = err.message; }
    check('fichier de cle absent : erreur explicite', /aucun fichier de cle/.test(missing), `(${missing})`);
    fs.rmSync(empty, { recursive: true, force: true });

    const bad = fs.mkdtempSync(path.join(os.tmpdir(), 'botwow-indexnow-badkey-'));
    fs.writeFileSync(path.join(bad, `${KEY}.txt`), 'deadbeefdeadbeefdeadbeefdeadbeef');
    let mismatch = '';
    try { readKey(bad); } catch (err) { mismatch = err.message; }
    check('contenu different du nom : erreur explicite', /ne contient pas exactement la cle/.test(mismatch), `(${mismatch})`);
    fs.rmSync(bad, { recursive: true, force: true });
  }

  // 4. Reponses HTTP mockees
  {
    const payload = { host: HOST, key: KEY, keyLocation: `https://bot-wow.com/${KEY}.txt`, urlList: ['https://bot-wow.com/'] };
    const ok202 = await submitIndexNow(payload, { fetchImpl: async () => ({ status: 202, text: async () => '' }) });
    check('202 accepte', ok202.ok === true && ok202.status === 202);
    const ok200 = await submitIndexNow(payload, { fetchImpl: async () => ({ status: 200, text: async () => '' }) });
    check('200 accepte', ok200.ok === true && ok200.status === 200);

    await checkRejects('403 : cle invalide explicite',
      submitIndexNow(payload, { fetchImpl: async () => ({ status: 403, text: async () => 'Forbidden' }) }),
      /403 cle invalide/);
    await checkRejects('422 : URL invalide explicite',
      submitIndexNow(payload, { fetchImpl: async () => ({ status: 422, text: async () => 'Unprocessable' }) }),
      /422 URL\(s\) invalide\(s\)/);
    await checkRejects('429 : quota explicite',
      submitIndexNow(payload, { fetchImpl: async () => ({ status: 429, text: async () => '' }) }),
      /429 quota/);
    await checkRejects('echec reseau explicite',
      submitIndexNow(payload, { fetchImpl: async () => { throw new Error('ECONNRESET'); } }),
      /echec reseau/);

    // Timeout reel : le mock respecte le signal d'abandon fourni par le script.
    // Le setTimeout ref' garde la boucle d'evenements vivante : le minuteur de
    // AbortSignal.timeout est unref' et ne se declencherait pas dans un
    // process sans autre handle.
    const hangingFetch = (url, opts) => new Promise((resolve, reject) => {
      const keepAlive = setTimeout(() => {}, 5000);
      opts.signal.addEventListener('abort', () => {
        clearTimeout(keepAlive);
        reject(opts.signal.reason);
      }, { once: true });
    });
    await checkRejects('timeout gere',
      submitIndexNow(payload, { fetchImpl: hangingFetch, timeoutMs: 50 }),
      /delai depasse \(50 ms\)/);
  }

  // 5. Aucun envoi sans --submit
  {
    check('--dry-run explicite', parseArgs(['--dry-run']).submit === false);
    check('--submit explicite', parseArgs(['--submit']).submit === true);
    let unknown = '';
    try { parseArgs(['--force']); } catch (err) { unknown = err.message; }
    check('option inconnue refusee', /option inconnue/.test(unknown), `(${unknown})`);

    let calls = 0;
    const forbiddenFetch = async () => { calls += 1; throw new Error('fetch interdit sans --submit'); };
    const logs = [];
    const dry = await main([], { root: fixture, fetchImpl: forbiddenFetch, log: (m) => logs.push(m) });
    check('defaut = dry-run : aucun appel fetch', calls === 0 && dry.submitted === false);
    check('dry-run affiche le nombre d\'URLs', /5 URL\(s\) uniques/.test(logs.join('\n')), `(${logs.join(' | ')})`);
    await main(['--dry-run'], { root: fixture, fetchImpl: forbiddenFetch, log: () => {} });
    check('--dry-run : aucun appel fetch', calls === 0);
  }

  // 6. Envoi reel (mocke) avec --submit
  {
    let captured = null;
    const mockFetch = async (url, opts) => {
      captured = { url, opts, body: JSON.parse(opts.body) };
      return { status: 202, text: async () => '' };
    };
    const logs = [];
    const result = await main(['--submit'], { root: fixture, fetchImpl: mockFetch, log: (m) => logs.push(m) });
    check('--submit appelle fetch une fois', captured !== null);
    check('--submit poste vers api.indexnow.org/indexnow', captured.url === 'https://api.indexnow.org/indexnow');
    check('--submit : POST JSON', captured.opts.method === 'POST' && /application\/json/.test(captured.opts.headers['Content-Type']));
    check('--submit : payload host/cle/keyLocation/urlList',
      captured.body.host === HOST && captured.body.key === KEY &&
      captured.body.keyLocation === `https://bot-wow.com/${KEY}.txt` &&
      captured.body.urlList.length === 5);
    check('--submit : 202 rapporte comme accepte', result.status === 202 && /statut HTTP 202/.test(logs.join('\n')));
    check('--submit : la cle n\'est pas recopiee dans le log',
      !logs.join('\n').includes(KEY));
  }

  // 7. Publication de l'artefact : le fichier de cle doit etre deploye,
  //    sinon IndexNow repond 403 et l'automatisation ne sert a rien.
  {
    const { key, file } = readKey(REPO);
    check('fichier de cle reel present a la racine', fs.existsSync(path.join(REPO, file)));
    check('fichier de cle reel publie par build-site.mjs (FILES)', FILES.includes(file), `(${file})`);
    check('fichier de cle reel : contenu = nom sans extension',
      fs.readFileSync(path.join(REPO, file), 'utf8').trim() === key);
  }
} finally {
  fs.rmSync(fixture, { recursive: true, force: true });
}

console.log(failures === 0 ? '\nINDEXNOW : OK' : `\nINDEXNOW : ${failures} ECHEC(S)`);
process.exit(failures === 0 ? 0 : 1);
