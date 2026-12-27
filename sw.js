const C = "shifts-v11", F = ["./","index.html","style.css","tokens.css","boot.js","i18n.js","i18n-data.js","fonts/manrope-cyrillic-wght-normal.woff2","fonts/manrope-latin-wght-normal.woff2","app.js","cloud.js","config.js","vendor/supabase.min.js","manifest.json","icons/icon.svg","icons/icon-192.png","icons/icon-512.png","icons/apple-touch-icon.png"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(F.map(u => new Request(u, {cache:"reload"}))))); });
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || /\/admin\.(html|js|css)$/.test(u.pathname)) return;   // API, Stripe, Hebcal — напрямую, без кэша
  // сеть в обход HTTP-кэша браузера (иначе GitHub Pages отдаёт старое до 10 минут), офлайн — из кэша
  e.respondWith(fetch(e.request, {cache:"no-cache"}).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request)));
});
