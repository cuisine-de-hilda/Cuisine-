const CACHE = 'hilda-v7';
const FICHIERS = ['./', 'index.html', 'app.js', 'hero.svg', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('hilda-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  // Les photos sont gardées sur la tablette pour s'afficher vite, même sans réseau.
  if (e.request.method === 'GET' && new URL(e.request.url).hostname === 'images.pexels.com') {
    e.respondWith(caches.open('photos-v1').then(async c => {
      const garde = await c.match(e.request);
      if (garde) return garde;
      const r = await fetch(e.request);
      if (r.ok || r.type === 'opaque') c.put(e.request, r.clone());
      return r;
    }));
    return;
  }
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
