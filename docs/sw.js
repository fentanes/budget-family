// Service worker: deixa o app abrir offline (mostra os últimos dados em cache)
// e mostra os avisos (Web Push) quando a outra pessoa lança algo.
// Estratégia "network-first" para os arquivos do próprio site: online sempre pega a
// versão nova do GitHub Pages; offline usa a cópia salva. Chamadas à API (Apps Script)
// são de outro domínio e não passam por aqui.
const CACHE = 'bf-v15';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/api.js', 'js/money.js', 'js/mock.js', 'js/config.js', 'js/ui.js',
  'js/csv.js', 'js/recurring.js', 'js/recurring-ui.js', 'js/import-ui.js', 'js/receipt.js', 'js/feed.js', 'js/rules.js',
  'js/i18n.js', 'js/help.js', 'js/splitwise.js', 'js/splitwise-ui.js',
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

/* ---------- avisos (Web Push) ----------
 * O servidor manda um push sem conteúdo. Aqui buscamos o texto na "caixa" da pessoa
 * (ação pushInbox, com a sessão que o app guardou no cache 'bf-auth') e mostramos o aviso.
 * O iOS exige mostrar um aviso para cada push, então sempre há um.
 */
self.addEventListener('push', (e) => { e.waitUntil(showPush()); });

async function showPush() {
  let auth = null;
  try {
    const hit = await (await caches.open('bf-auth')).match('auth');
    if (hit) auth = await hit.json();
  } catch { /* sem sessão guardada */ }
  const lang = auth && auth.lang === 'en' ? 'en' : 'pt';
  let items = [];
  if (auth && auth.session && auth.api) {
    try {
      const res = await fetch(auth.api, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'pushInbox', session: auth.session })
      });
      const json = await res.json();
      if (json.ok) items = json.data.items || [];
    } catch { /* offline: mostra o aviso genérico */ }
  }
  if (!items.length) {
    items = [{ [lang]: { title: 'Budget Family', body: lang === 'en' ? 'New entry. Tap to see.' : 'Lançamento novo. Toque para ver.' } }];
  }
  const show = items.length > 3
    ? [...items.slice(-2), { [lang]: { title: 'Budget Family', body: lang === 'en' ? `+${items.length - 2} more updates` : `+${items.length - 2} outras novidades` } }]
    : items;
  await Promise.all(show.map((it, i) => {
    const m = it[lang] || it.pt || it.en;
    return self.registration.showNotification(m.title, {
      body: m.body,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: `bf-${it.id || Date.now()}-${i}`,
      data: { url: './?tab=atividade' }
    });
  }));
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = list[0];
    if (win) {
      win.postMessage({ type: 'open-tab', tab: 'atividade' });
      return win.focus();
    }
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || './');
  })());
});
