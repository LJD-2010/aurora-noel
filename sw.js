/* 极光圣诞树 · Service Worker
   只做缓存加速与离线兜底：不拦 /api，不改任何上行业务。
   v3：导航改成"2.2 秒拿不到就先走本地缓存"，跨境线路抖动时不再一直干转圈。 */
var VER = 'an-pwa-v36';

/* 首次安装就把首屏要用的东西抓下来，之后断线也能开门。
   带 ?v= 的地址要和 index.html 里写的完全一致，否则命中不了缓存。 */
var SHELL = [
  '/', '/favicon.svg', '/favicon.png', '/manifest.json', '/config.js', '/three.min.js',
  '/poster.webp', '/icons/icon-192.png', '/icons/icon-512.png',
  '/tree.js?v=FD4C8D96', '/extra.js?v=41BDB7CB', '/extra.css?v=1060FCB9',
  '/enhance.js?v=3AFB21CC', '/enhance.css?v=8727D03B'
];

var NAV_TIMEOUT = 2200;   // 导航时等网络的上限（毫秒），超时先用缓存

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(VER).then(function (c) {
      // 逐个抓，单个失败不影响整体安装（弱网时也别装不上）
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

/* 页面导航：网络与缓存赛跑。网络慢过 NAV_TIMEOUT 就把本地那份先给出去，
   等网络回来再悄悄把新首页写进缓存，下次打开就是最新的。 */
function handleNavigate(e) {
  e.respondWith((async function () {
    var cache = await caches.open(VER);
    var net = fetch(e.request, { cache: 'no-store' }).then(function (r) {
      if (r && r.status === 200 && r.type === 'basic') {
        cache.put('/', r.clone()).catch(function () { });
      }
      return r;
    }).catch(function () { return null; });

    var hit = await cache.match('/');
    if (hit) {
      var raced = await Promise.race([
        net,
        new Promise(function (res) { setTimeout(function () { res(null); }, NAV_TIMEOUT); })
      ]);
      return raced || hit;
    }
    var fresh = await net;
    return fresh || new Response(
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;' +
      'background:#050b14;color:#a8c2dc;font:14px/1.8 -apple-system,sans-serif;text-align:center">' +
      '<div>网络这次没连上<br><span style="opacity:.6">等一会儿再刷新试试</span></div></body>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  })());
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.indexOf('/api/') === 0) return;

  if (req.mode === 'navigate') { handleNavigate(e); return; }

  if (!isAsset(url)) return;

  // 静态资源：先缓存，同时后台更新（stale-while-revalidate）
  e.respondWith(
    caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (r) {
        if (r && r.status === 200 && r.type === 'basic') {
          caches.open(VER).then(function (c) { c.put(req, r.clone()); }).catch(function () { });
        }
        return r;
      }).catch(function () { return hit; });
      return hit || net;
    })
  );
});
