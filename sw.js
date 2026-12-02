/* SkyWatch 24 service worker: makes the app installable and lets it open offline.
   App files: network first (so edits show up), cache as fallback.
   Libraries & fonts: cache first. Weather data/tiles: always live (the app keeps its own last-forecast copy). */
const CACHE = 'sw24-v27';
const SHELL = ['./', 'index.html', 'css/style.css', 'js/cities.js', 'js/icons.js', 'js/music.js', 'js/extras.js', 'js/extras2.js', 'js/extras3.js', 'js/app.js', 'manifest.webmanifest', 'icon.svg'];
const STATIC_HOSTS = ['cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && !k.startsWith('sw24-snow')).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === location.origin){
    if (url.pathname.includes('/music/')) return; // audio streams, don't cache
    e.respondWith(fetch(req, { cache:'no-cache' }).then(res => {   // always ask the server whether the file changed
      if (res.ok){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
    return;
  }
  if (STATIC_HOSTS.includes(url.hostname)){
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque'){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
  }
});
