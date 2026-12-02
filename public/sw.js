// Service worker minimal : met en cache l'habillage (HTML, CSS, JS, polices, icônes) pour un
// démarrage rapide. L'API (/api/…) et l'administration ne sont JAMAIS mises en cache : aucune
// surprise n'est stockée hors ligne.
const CACHE = 'avent-shell-v2';
const SHELL = [
  '/', '/styles.css', '/app.js', '/js/effects.js', '/js/reveal.js', '/manifest.webmanifest',
  '/icons/icon.svg', '/fonts/cormorant.woff2', '/fonts/cormorant-italic.woff2', '/fonts/lora.woff2',
  '/fonts/lora-italic.woff2', '/fonts/pinyon.woff2',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin')) return;
  // Réseau d'abord (toujours la dernière version), cache en secours.
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && SHELL.includes(url.pathname)) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request)),
  );
});
