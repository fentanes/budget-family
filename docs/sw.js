// Service worker: deixa o app abrir offline (mostra os últimos dados em cache).
// Estratégia "network-first" para os arquivos do próprio site: online sempre pega a
// versão nova do GitHub Pages; offline usa a cópia salva. Chamadas à API (Apps Script)
// são de outro domínio e não passam por aqui.
const CACHE = 'bf-v10';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/api.js', 'js/money.js', 'js/mock.js', 'js/config.js', 'js/ui.js',
  'js/csv.js', 'js/recurring.js', 'js/recurring-ui.js', 'js/import-ui.js', 'js/receipt.js', 'js/feed.js',
  'icons/icon-192.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(req, { ignoreSearch: true });
        if (hit) return hit;
        if (req.mode === 'navigate') return caches.match('index.html');
        return Response.error();
      })
  );
});
