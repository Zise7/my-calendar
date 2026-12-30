/* 나만의 타임트리 캘린더 — 오프라인 서비스 워커 (v1)
   HTML 문서·매니페스트(manifest.json)는 network-first(cache: 'no-store') + 오프라인 캐시 fallback,
   아이콘 등 정적 자산은 cache-first. Supabase 등 외부 origin 요청은 절대 가로채지 않는다. */
var CACHE_NAME = 'my-calendar-v1';
var ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png',
  './icon.svg'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) { return cache.addAll(ASSETS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) {
        return k.indexOf('my-calendar-') === 0 && k !== CACHE_NAME;
      }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

/* 항상 네트워크에서 최신본을 받는다 — HTTP 캐시도 쓰지 않는다(cache: 'no-store'). */
function fetchFresh(req, url) {
  try {
    return fetch(new Request(req, { cache: 'no-store' }));
  } catch (e) {
    return fetch(url.href, { cache: 'no-store', credentials: 'same-origin' });
  }
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;   /* Supabase 등 외부 API는 그대로 통과 */

  var isDocument = req.mode === 'navigate' || req.destination === 'document';
  var path = url.pathname;
  var isManifest = path.slice(-12) === '.webmanifest' || path.slice(-13) === 'manifest.json' || path.slice(-8) === 'manifest';

  if (isDocument || isManifest) {
    /* HTML·매니페스트: network-first (no-store) — 성공(res.ok)할 때만 캐시 갱신, 오프라인일 때만 캐시 fallback */
    var cacheKey = isManifest ? (url.origin + path) : './index.html';
    var fallbackKey = isManifest ? (url.origin + path) : './index.html';
    event.respondWith(
      fetchFresh(req, url).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            return cache.put(cacheKey, copy);
          }).catch(function () {});
        }
        return res;
      }).catch(function () {
        return caches.match(fallbackKey, { ignoreSearch: true }).then(function (hit) {
          if (hit) return hit;
          if (isManifest) return caches.match('./manifest.json');
          return caches.match('./index.html').then(function (h) { return h || caches.match('./'); });
        });
      })
    );
    return;
  }

  /* 아이콘 등 정적 자산: cache-first, 없으면 네트워크에서 받아 캐시에 채움 */
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); }).catch(function () {});
        }
        return res;
      }).catch(function () {
        return caches.match(req, { ignoreSearch: true });
      });
    })
  );
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
