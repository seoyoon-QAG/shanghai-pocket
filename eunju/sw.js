/* 상하이 포켓 · 은주 에디션 – 오프라인 캐시. 배포할 때 CACHE 번호를 올리세요. */
const CACHE = 'eunju-pocket-v5';
const SHELL = ['./', 'index.html', 'styles.css', 'core.js', 'sync.js', 'app.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/qrcode.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('eunju-pocket-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(new URL('./', location.href).pathname)) return;
  // 네트워크 우선: 새 버전을 바로 받고, 끊기면 캐시로 연다
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(req.mode === 'navigate' ? 'index.html' : req, copy))); }
    return res;
  }).catch(() => caches.match(req.mode === 'navigate' ? 'index.html' : req, { ignoreSearch: req.mode === 'navigate' })));
});
