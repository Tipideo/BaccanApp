/*
 * Baccanapp – service worker. Tiene solo il "guscio" (pagina di avvio, manifest, icone)
 * per aprire l'app anche senza rete. Il codice dell'app (pacchetto) e i dati NON passano di qui:
 * li gestisce il file di avvio come sul computer, quindi gli aggiornamenti arrivano col pacchetto.
 * Le chiamate allo script Google (altro dominio) non vengono toccate.
 * Notifiche: lo script manda un avviso cifrato per questo telefono; il browser lo decifra e qui si mostra.
 * Toccandolo si apre Baccanapp nella pagina giusta (o si porta avanti quella già aperta).
 */
var CACHE = 'baccanapp-guscio-1';
var GUSCIO = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', function (ev) {
  ev.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(GUSCIO); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('baccanapp-guscio-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (ev) {
  var req = ev.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // la pagina: prima la rete (se c'è una versione nuova del guscio la prende), senza rete quella salvata
  if (req.mode === 'navigate') {
    ev.respondWith(fetch(req).then(function (r) {
      if (r && r.ok) { var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put('index.html', copy); }); }
      return r;
    }).catch(function () { return caches.match('index.html').then(function (r) { return r || caches.match('./'); }); }));
    return;
  }
  // icone e manifest: quelli salvati, altrimenti dalla rete
  ev.respondWith(caches.match(req, { ignoreSearch: true }).then(function (r) { return r || fetch(req); }));
});

self.addEventListener('push', function (ev) {
  var m = {};
  try { m = ev.data ? ev.data.json() : {}; } catch (e) { m = { b: ev.data ? ev.data.text() : '' }; }
  var titolo = m.t || 'Baccanapp';
  ev.waitUntil(self.registration.showNotification(titolo, {
    body: m.b || '',
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    tag: m.tag || undefined,
    renotify: !!m.tag,
    data: { u: typeof m.u === 'string' && /^#\/[a-z]+[a-z0-9\/-]*$/.test(m.u) ? m.u : '#/home' }
  }));
});

self.addEventListener('notificationclick', function (ev) {
  ev.notification.close();
  var dove = (ev.notification.data && ev.notification.data.u) || '#/home';
  ev.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cc) {
    for (var i = 0; i < cc.length; i++) {
      if (cc[i].url.indexOf(self.registration.scope) === 0 && 'focus' in cc[i]) {
        cc[i].postMessage({ baccanappVai: dove });
        return cc[i].focus();
      }
    }
    return self.clients.openWindow(self.registration.scope + dove);
  }));
});
