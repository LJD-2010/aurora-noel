/* 极光圣诞树 · Service Worker
   只做缓存加速与离线兜底：不拦 /api，不改任何上行业务。 */
var VER = 'an-pwa-v2';
var SHELL = ['/', '/favicon.svg', '/icons/icon-192.png', '/icons/icon-512.png', '/enhance.css'];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(VER).then(function (c) {
      return Promise.all(SHELL.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () { });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (ks) {
      return Promise.all(ks.map(function (k) { return k === VER ? null : caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isAsset(url) {
  return /\.(js|css|png|jpg|jpeg|webp|svg|woff2?|task|wasm|mjs|json)$/i.test(url.pathname) ||
    url.pathname.indexOf('/hand/') === 0 || url.pathname.indexOf('/vendor/') === 0 ||
    url.pathname.indexOf('/icons/') === 0;
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.indexOf('/api/') === 0) return;

  // 页面导航：先网络，失败回落缓存首页（离线也能看到树）
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req, { cache: "no-store" }).then(function (r) {
        var cp = r.clone();
        caches.open(VER).then(function (c) { c.put('/', cp); });
        return r;
      }).catch(function () {
        return caches.match(req).then(function (m) { return m || caches.match('/'); });
      })
    );
    return;
  }

  if (!isAsset(url)) return;

  // 静态资源：先缓存，同时后台更新（stale-while-revalidate）
  e.respondWith(
    caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (r) {
        if (r && r.status === 200 && r.type === 'basic') {
          var cp = r.clone();
          caches.open(VER).then(function (c) { c.put(req, cp); });
        }
        return r;
      }).catch(function () { return hit; });
      return hit || net;
    })
  );
});
