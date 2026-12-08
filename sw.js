/* Service worker : met tout en cache pour fonctionner sans réseau.
   Incrémente VERSION_CACHE à chaque mise à jour des fichiers. */
const VERSION_CACHE = 'lbc-v3.0.0-6';
const FICHIERS = ['./', 'index.html', 'style.css', 'config.js', 'calc.js', 'app.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION_CACHE).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(cles => Promise.all(cles.filter(k => k !== VERSION_CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(rep => {
      if (rep) {
        // mise à jour discrète en arrière-plan quand le réseau est là
        fetch(e.request).then(r => { if (r && r.ok) caches.open(VERSION_CACHE).then(c => c.put(e.request, r)); }).catch(() => {});
        return rep;
      }
      return fetch(e.request).catch(() => e.request.mode === 'navigate' ? caches.match('index.html') : Response.error());
    })
  );
});
