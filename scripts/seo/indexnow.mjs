#!/usr/bin/env node
/* indexnow.mjs — soumet les URLs publiees a IndexNow.
 *
 * IndexNow (https://www.indexnow.org/) est un protocole OUVERT : un POST JSON
 * vers https://api.indexnow.org/indexnow, aucun compte ni secret. La cle est
 * PUBLIQUE par conception : elle est servie a la racine du site dans
 * <cle>.txt et n'a aucune valeur secrete.
 *
 * Le script lit les URLs depuis les sitemaps locaux (sitemap*.xml), ne garde
 * que https://bot-wow.com/, deduplique et limite a 10 000 URLs. Par defaut il
 * est en mode --dry-run : il compte les URLs et n'envoie RIEN. L'envoi reel
 * exige --submit.
 *
 * Statuts IndexNow :
 *   200/202 : accepte (202 = en file d'attente)
 *   400     : requete invalide (JSON ou en-tetes)
 *   403     : cle invalide (fichier de cle absent ou contenu different)
 *   422     : URL(s) invalide(s) ou host incoherent
 *   429     : quota depasse (trop de requetes)
 *
 * Usage :
 *   node scripts/seo/indexnow.mjs            # dry-run (defaut)
 *   node scripts/seo/indexnow.mjs --dry-run  # idem, explicite
 *   node scripts/seo/indexnow.mjs --submit   # envoi reel
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..', '..');
export const HOST = 'bot-wow.com';
export const ORIGIN = `https://${HOST}/`;
export const ENDPOINT = 'https://api.indexnow.org/indexnow';
export const MAX_URLS = 10000;
export const DEFAULT_TIMEOUT_MS = 15000;

/* Fichier de cle : 32 caracteres hexadecimaux + .txt, a la racine.
   Format genere par ce depot ; le contenu doit etre EXACTEMENT le nom sans
   extension (exigence du protocole). */
const KEY_FILE_RE = /^[a-f0-9]{32}\.txt$/;
const SITEMAP_RE = /^sitemap.*\.xml$/;

/* Toutes les <loc> d'un document sitemap (urlset ou sitemapindex). */
export function extractLocs(xml) {
  const locs = [];
  for (const m of String(xml).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
    locs.push(m[1].replace(/&amp;/g, '&'));
  }
  return locs;
}

/* Sitemaps locaux : sitemap.xml, sitemap-commercial.xml, sitemap-guides*.xml
   et tout futur sitemap*.xml de la racine. */
export function readSitemapUrls(root = ROOT) {
  const files = fs.readdirSync(root).filter((f) => SITEMAP_RE.test(f)).sort();
  if (files.length === 0) throw new Error(`IndexNow : aucun sitemap*.xml dans ${root}`);
  const urls = [];
  for (const f of files) urls.push(...extractLocs(fs.readFileSync(path.join(root, f), 'utf8')));
  return { files, urls };
}

/* Garde uniquement les URLs du site canonique, deduplique, plafonne.
   L'ordre des sitemaps est conserve (premier vu, premier garde). */
export function normalizeUrlList(rawUrls, { max = MAX_URLS } = {}) {
  const seen = new Set();
  const out = [];
  for (const raw of rawUrls) {
    const url = String(raw).trim();
    if (!url.startsWith(ORIGIN)) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    out.push(url);
    if (out.length >= max) break;
  }
  return out;
}

export function findKeyFile(root = ROOT) {
  const candidates = fs.readdirSync(root).filter((f) => KEY_FILE_RE.test(f));
  if (candidates.length === 0) {
    throw new Error(`IndexNow : aucun fichier de cle <32 hex>.txt a la racine de ${root}`);
  }
  if (candidates.length > 1) {
    throw new Error(`IndexNow : plusieurs fichiers de cle candidats (${candidates.join(', ')}) ; en garder un seul`);
  }
  return candidates[0];
}

/* Lit la cle du fichier public et verifie que son contenu correspond
   exactement au nom du fichier (sinon IndexNow repond 403). */
export function readKey(root = ROOT) {
  const file = findKeyFile(root);
  const key = fs.readFileSync(path.join(root, file), 'utf8').trim();
  const expected = file.replace(/\.txt$/, '');
  if (key !== expected) {
    throw new Error(`IndexNow : ${file} ne contient pas exactement la cle attendue (${expected.length} caracteres hexadecimaux)`);
  }
  return { key, file };
}

export function buildPayload({ key, urls }) {
  return {
    host: HOST,
    key,
    keyLocation: `${ORIGIN}${key}.txt`,
    urlList: urls,
  };
}

/* POST IndexNow avec timeout. fetchImpl est injectable pour les tests.
   Ne jamais inclure la cle dans un message d'erreur : elle est publique,
   mais rien n'exige de la recopier dans les logs. */
export async function submitIndexNow(payload, {
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  endpoint = ENDPOINT,
} = {}) {
  let res;
  try {
    res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new Error(`IndexNow : delai depasse (${timeoutMs} ms) sans reponse de ${endpoint}`);
    }
    throw new Error(`IndexNow : echec reseau vers ${endpoint} (${err && err.message ? err.message : err})`);
  }

  const body = await res.text().catch(() => '');
  const detail = body ? ` - ${body.slice(0, 300)}` : '';
  switch (res.status) {
    case 200:
    case 202:
      return { ok: true, status: res.status };
    case 400:
      throw new Error(`IndexNow : 400 requete invalide (JSON ou en-tetes)${detail}`);
    case 403:
      throw new Error(`IndexNow : 403 cle invalide - le fichier de cle doit etre servi a la racine de ${ORIGIN} et contenir exactement la cle${detail}`);
    case 422:
      throw new Error(`IndexNow : 422 URL(s) invalide(s) ou host incoherent avec la cle${detail}`);
    case 429:
      throw new Error(`IndexNow : 429 quota depasse (trop de soumissions)${detail}`);
    default:
      throw new Error(`IndexNow : statut inattendu ${res.status}${detail}`);
  }
}

export function parseArgs(argv) {
  let submit = false;
  for (const arg of argv) {
    if (arg === '--submit') submit = true;
    else if (arg === '--dry-run') submit = false;
    else throw new Error(`IndexNow : option inconnue « ${arg} » (attendu : --dry-run ou --submit)`);
  }
  return { submit };
}

/* Point d'entree testable : deps permet d'injecter racine, fetch et log. */
export async function main(argv = process.argv.slice(2), {
  root = ROOT,
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  log = console.log,
} = {}) {
  const { submit } = parseArgs(argv);
  const { files, urls } = readSitemapUrls(root);
  const urlList = normalizeUrlList(urls);
  const { key, file } = readKey(root);

  if (urlList.length === 0) {
    throw new Error(`IndexNow : aucune URL ${ORIGIN} dans ${files.join(', ')}`);
  }

  if (!submit) {
    log(`IndexNow (dry-run) : ${urlList.length} URL(s) uniques depuis ${files.length} sitemap(s) [${files.join(', ')}], host ${HOST}, fichier de cle ${file}. Aucun envoi.`);
    return { submitted: false, urlCount: urlList.length };
  }

  const payload = buildPayload({ key, urls: urlList });
  const result = await submitIndexNow(payload, { fetchImpl, timeoutMs });
  log(`IndexNow : ${urlList.length} URL(s) soumises, statut HTTP ${result.status} (accepte).`);
  return { submitted: true, urlCount: urlList.length, status: result.status };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err && err.message ? err.message : err);
    process.exit(1);
  });
}
