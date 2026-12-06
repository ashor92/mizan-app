/* Mizan V7.1 Pro — Hardened Offline PWA Service Worker (Same-Origin, Captive-Portal Guard, Sync waitUntil)
 * Copyright © 2026 Eng. Mohamed Ahmed Ashor. All Rights Reserved.
 */
'use strict';

const CACHE_NAME = 'mizan-offline-v7.1-pro-14';
const NAV_NETWORK_TIMEOUT_MS = 1200;
const BG_REFRESH_MAX_MS = 15000;
const PRECACHE_CANDIDATES = [
  './',
  './index.html',
  './mizan_financial_engine_v7.1-pro-glass.html',
  './manifest.webmanifest',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png'
];

function stripHash(rawUrl) {
  try {
    const u = new URL(rawUrl, self.location.href);
    u.hash = '';
    return u.href;
  } catch (_e) {
    return rawUrl;
  }
}

function isSameOriginBasic(res) {
  return Boolean(res && res.ok && (res.type === 'basic' || res.type === 'default'));
}

/* F-05: Captive-Portal Guard — never cache HTML unless it contains Mizan's genuine app signature */
function verifyGenuineHtmlResponse(res) {
  if (!isSameOriginBasic(res)) return Promise.resolve(false);
  const ct = (res.headers && res.headers.get('content-type') || '').toLowerCase();
  if (ct && ct.indexOf('text/html') === -1) return Promise.resolve(false);
  return res.clone().text().then(function (txt) {
    return txt.indexOf('MizanFinancialEngine') !== -1 && txt.indexOf('mizan_v40_state') !== -1;
  }).catch(function () {
    return false;
  });
}

function verifyStaticAssetResponse(reqUrl, res) {
  if (!isSameOriginBasic(res)) return false;
  const ct = (res.headers && res.headers.get('content-type') || '').toLowerCase();
  const p = reqUrl.pathname.toLowerCase();
  if (p.endsWith('.png')) return !ct || ct.indexOf('image/') !== -1;
  if (p.endsWith('.webmanifest') || p.endsWith('.json')) {
    return !ct || ct.indexOf('json') !== -1 || ct.indexOf('manifest') !== -1;
  }
  return ct.indexOf('text/html') === -1;
}

function safeCacheUrl(cache, urlStr) {
  const cleanUrl = stripHash(urlStr);
  let parsed;
  try {
    parsed = new URL(cleanUrl);
  } catch (_e) {
    return Promise.resolve();
  }
  const isHtmlCandidate = parsed.pathname.endsWith('/') || parsed.pathname.endsWith('.html');
  return fetch(new Request(cleanUrl, { cache: 'no-cache' })).then(function (res) {
    if (!isSameOriginBasic(res)) return undefined;
    if (isHtmlCandidate) {
      return verifyGenuineHtmlResponse(res).then(function (valid) {
        if (!valid) return undefined;
        return cache.put(cleanUrl, res.clone());
      });
    }
    if (!verifyStaticAssetResponse(parsed, res)) return undefined;
    return cache.put(cleanUrl, res.clone());
  }).catch(function () {
    return undefined;
  });
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(
        PRECACHE_CANDIDATES.map(function (relPath) {
          return safeCacheUrl(cache, new URL(relPath, self.registration.scope).href);
        })
      );
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (k) {
          if (k.indexOf('mizan-offline-') === 0 && k !== CACHE_NAME) {
            return caches.delete(k);
          }
          return Promise.resolve();
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('message', function (event) {
  const data = event && event.data;
  if (!data || data.type !== 'MIZAN_CACHE_URL' || typeof data.url !== 'string') return;
  let targetUrl;
  try {
    targetUrl = new URL(data.url, self.registration.scope);
  } catch (_e) {
    return;
  }
  if (targetUrl.origin !== self.location.origin) return;
  targetUrl.hash = '';

  const work = caches.open(CACHE_NAME).then(function (cache) {
    return fetch(new Request(targetUrl.href, { cache: 'no-cache' })).then(function (res) {
      return verifyGenuineHtmlResponse(res).then(function (valid) {
        if (!valid) return undefined;
        const clone1 = res.clone();
        const clone2 = res.clone();
        return Promise.all([
          cache.put(targetUrl.href, clone1),
          cache.put(self.registration.scope, clone2)
        ]);
      });
    }).catch(function () { return undefined; });
  });

  if (typeof event.waitUntil === 'function') {
    event.waitUntil(work);
  }
});

function findCachedHtmlFallback(cache, req) {
  return cache.match(req, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    return cache.match(self.registration.scope, { ignoreSearch: true });
  }).then(function (hit) {
    if (hit) return hit;
    return cache.match(new URL('./', self.registration.scope).href, { ignoreSearch: true });
  }).then(function (hit) {
    if (hit) return hit;
    return cache.match(new URL('./index.html', self.registration.scope).href, { ignoreSearch: true });
  }).then(function (hit) {
    if (hit) return hit;
    return cache.match(new URL('./mizan_financial_engine_v7.1-pro-glass.html', self.registration.scope).href, { ignoreSearch: true });
  }).then(function (hit) {
    if (hit) return hit;
    return cache.keys().then(function (keys) {
      for (let i = 0; i < keys.length; i++) {
        const u = keys[i].url || '';
        if (u.endsWith('/') || u.endsWith('.html')) {
          return cache.match(keys[i]);
        }
      }
      return undefined;
    });
  });
}

function buildOfflineFallbackResponse() {
  return new Response(
    '<!DOCTYPE html><html lang="ar" dir="rtl"><meta charset="UTF-8"><body style="font-family:system-ui;background:#070B14;color:#F8FAFC;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center;padding:24px;"><div><h2>مِيزان — وضع عدم الاتصال</h2><p>افتح التطبيق مرة واحدة أثناء الاتصال بالإنترنت ليتم حفظه وتشغيله أوفلاين بالكامل.</p></div></body></html>',
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  );
}

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (!req || req.method !== 'GET') return;

  let reqUrl;
  try {
    reqUrl = new URL(req.url);
  } catch (_e) {
    return;
  }

  /* Strictly same-origin only; never cache sw.js itself */
  if (reqUrl.origin !== self.location.origin) return;
  if (reqUrl.pathname.endsWith('/sw.js')) return;

  const isNav = req.mode === 'navigate' ||
    (req.headers && req.headers.get('accept') && req.headers.get('accept').indexOf('text/html') !== -1);

  if (isNav) {
    /* R-03 & P2-3: Synchronous event.waitUntil with 15s safety ceiling against hanging sockets */
    let navBgTimer = null;
    let resolveNavBg = function () {};
    const doneNavBg = function () {
      if (navBgTimer !== null) { clearTimeout(navBgTimer); navBgTimer = null; }
      resolveNavBg();
    };
    const navBgWork = new Promise(function (resolve) {
      resolveNavBg = resolve;
      navBgTimer = setTimeout(function () { navBgTimer = null; resolve(); }, BG_REFRESH_MAX_MS);
    });
    event.waitUntil(navBgWork);

    event.respondWith(
      caches.open(CACHE_NAME).then(function (cache) {
        return findCachedHtmlFallback(cache, req).then(function (cachedFallback) {
          const netFetchAndCache = fetch(req, { cache: 'no-cache' }).then(function (netRes) {
            return verifyGenuineHtmlResponse(netRes).then(function (valid) {
              if (valid) {
                const cleanUrl = stripHash(req.url);
                const c1 = netRes.clone();
                const c2 = netRes.clone();
                return Promise.all([
                  cache.put(cleanUrl, c1),
                  cache.put(self.registration.scope, c2)
                ]).catch(function () {}).then(function () {
                  return { valid: true, res: netRes };
                });
              }
              return { valid: false, res: netRes };
            });
          }).catch(function () {
            return { valid: false, res: null };
          });

          netFetchAndCache.then(doneNavBg, doneNavBg);

          if (!cachedFallback) {
            return netFetchAndCache.then(function (out) {
              if (out.res) return out.res;
              return buildOfflineFallbackResponse();
            });
          }

          let timeoutId = null;
          const timeoutFallback = new Promise(function (resolve) {
            timeoutId = setTimeout(function () { resolve(cachedFallback); }, NAV_NETWORK_TIMEOUT_MS);
          });

          return Promise.race([
            netFetchAndCache.then(function (out) {
              if (timeoutId !== null) clearTimeout(timeoutId);
              return (out.valid && out.res) ? out.res : cachedFallback;
            }),
            timeoutFallback
          ]);
        });
      }).catch(function () {
        doneNavBg();
        return fetch(req).catch(function () { return buildOfflineFallbackResponse(); });
      })
    );
    return;
  }

  /* Same-origin static assets (manifest.webmanifest, apple-touch-icon.png): Cache-First + sync waitUntil + 15s ceiling */
  let staticBgTimer = null;
  let resolveStaticBg = function () {};
  const doneStaticBg = function () {
    if (staticBgTimer !== null) { clearTimeout(staticBgTimer); staticBgTimer = null; }
    resolveStaticBg();
  };
  const staticBgWork = new Promise(function (resolve) {
    resolveStaticBg = resolve;
    staticBgTimer = setTimeout(function () { staticBgTimer = null; resolve(); }, BG_REFRESH_MAX_MS);
  });
  event.waitUntil(staticBgWork);

  event.respondWith(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.match(req, { ignoreSearch: true }).then(function (cached) {
        const netFetch = fetch(req).then(function (netRes) {
          if (verifyStaticAssetResponse(reqUrl, netRes)) {
            const clone = netRes.clone();
            return cache.put(req, clone).catch(function () {}).then(function () {
              return netRes;
            });
          }
          return netRes;
        }).catch(function () {
          return cached || new Response('', { status: 503, statusText: 'Offline' });
        });
        netFetch.then(doneStaticBg, doneStaticBg);
        return cached || netFetch;
      });
    }).catch(function () {
      doneStaticBg();
      return fetch(req).catch(function () {
        return new Response('', { status: 503, statusText: 'Offline' });
      });
    })
  );
});
