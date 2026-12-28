// Service worker de la Portería: deja el app disponible sin conexión y se actualiza solo.
// La página (index.html) se pide SIEMPRE primero a la red; si no hay señal, se usa la guardada. Así cada versión nueva que se
// sube a GitHub llega sola, sin desinstalar el app. El app compara APP_VERSION de este archivo con la suya y se recarga en un momento seguro.
const APP_VERSION = '__VERSION__';
const PREFIJO = 'porteria-';
const CACHE = PREFIJO + APP_VERSION;
const FILES = ['./', './index.html', './manifest.webmanifest', './icono-192.png', './icono-512.png', './lector-qr.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
// Varios apps comparten el dominio (ypoti.com/apps/…): se borran solo las copias viejas de ESTE app.
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.indexOf(PREFIJO) === 0 && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('message', e => { if (e.data === 'saltar') self.skipWaiting(); });
function deLaRed(req, ms) { return new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('lento')), ms); fetch(req, { cache: 'no-store' }).then(r => { clearTimeout(t); res(r); }, err => { clearTimeout(t); rej(err); }); }); }
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // fuentes y servidor: siempre a la red
  if (/(sw\.js|config\.json)$/.test(url.pathname) || /\/registro(\/|$)/.test(url.pathname)) return; // la página de autocadastro es aparte: no se mezcla con la copia guardada del app
  const pagina = e.request.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
  if (pagina) {
    e.respondWith(deLaRed(e.request, 6000).then(r => { if (r && r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)); } return r; })
      .catch(() => caches.match('./index.html').then(hit => hit || caches.match(e.request, { ignoreSearch: true }))));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => { if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return res; })));
});
