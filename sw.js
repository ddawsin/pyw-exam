// network-first for the app's own files so updates arrive at once; cached copy when offline
const C = 'pyw-v3';
const SHELL = ['./', 'index.html', 'app.js', 'fb.js', 'omr.js', 'tpl.js', 'icon-192.png', 'manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).catch(() => { })); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const mine = u.origin === location.origin, lib = /gstatic\.com\/firebasejs|cdnjs\.cloudflare\.com|fonts\.(googleapis|gstatic)\.com/.test(u.href);
  if (!mine && !lib) return;
  e.respondWith(fetch(mine ? new Request(e.request, { cache: 'no-cache' }) : e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: mine })));
});
