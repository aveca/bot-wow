/* sw.js — coquille hors ligne du compagnon mobile BOT-WOW.
 *
 * Cache uniquement les ressources explicitement nécessaires au shell.
 * Les feuilles CSS et l'icône de marque sont pré-cachées, puis rafraîchies
 * réseau d'abord avec repli cache pour rester à jour en ligne et utilisables
 * hors ligne.
 *
 * AUCUNE réponse d'API ni ressource arbitraire same-origin n'est mise en cache.
 * Les caches d'autres applications sur bot-wow.com ne sont jamais supprimés.
 */
const CACHE_PREFIX = 'botwow-mobile-shell-';
const CACHE = CACHE_PREFIX + 'v2';
const SHELL = [
  './',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  '../../assets/theme.css',
  '../../assets/favicon.svg?v=b8fceb8c',
];
const SHELL_ASSETS = new Set(
  SHELL.filter((path) => path !== './')
    .map((path) => new URL(path, self.location.href).pathname)
);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigation : réseau d'abord ; hors ligne, vraie page pré-cachée.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .catch(() => caches.match('./').then((hit) => hit || Response.error()))
    );
    return;
  }

  // Défense explicite : même si une API devient same-origin, jamais de cache.
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return;

  // Pas de cache générique : seules les ressources du shell sont éligibles.
  if (!SHELL_ASSETS.has(url.pathname)) return;

  // Ressources du shell : réseau d'abord pour éviter le CSS périmé,
  // repli sur la copie pré-cachée si le réseau est indisponible.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || Response.error()))
  );
});
