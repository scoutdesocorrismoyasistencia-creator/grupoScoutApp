/* __SW_CACHE_NAME_START__ */
const CACHE_NAME = 'gs15-shell-dev-v1';
/* __SW_CACHE_NAME_END__ */

/* __SW_PRECACHE_START__ */
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './favicon.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './logo-grupo.png',
];
/* __SW_PRECACHE_END__ */

function resolveFromScope(relPath) {
  return new URL(relPath, self.registration.scope).href;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => {
        const urls = PRECACHE_URLS.map((u) => resolveFromScope(u));
        return cache.addAll(urls);
      })
      .catch(() => {
        // Evita bloquear la instalación si algún archivo opcional falla en dev
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return;
  }

  let requestUrl;
  try {
    requestUrl = new URL(event.request.url);
  } catch {
    return;
  }

  if (requestUrl.origin !== self.location.origin) {
    return;
  }

  if (
    /script\.google\.com|accounts\.google\.com|googleapis\.com|gstatic\.com/i.test(
      requestUrl.hostname
    )
  ) {
    return;
  }

  if (requestUrl.pathname.endsWith('/sw.js')) {
    return;
  }

  const scopeUrl = new URL(self.registration.scope);
  const scopePath = scopeUrl.pathname.endsWith('/')
    ? scopeUrl.pathname
    : `${scopeUrl.pathname}/`;
  const scopeRootHref = resolveFromScope('./');
  const indexHref = resolveFromScope('./index.html');

  const isNavigationOrIndex =
    event.request.mode === 'navigate' ||
    requestUrl.pathname === scopePath ||
    requestUrl.pathname === scopePath.slice(0, -1) ||
    requestUrl.pathname.endsWith('/index.html');

  if (isNavigationOrIndex) {
    event.respondWith(
      fetch(event.request)
        .then(async (networkResponse) => {
          if (networkResponse && networkResponse.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(event.request, networkResponse.clone());
            await cache.put(indexHref, networkResponse.clone());
          }
          return networkResponse;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (
            (await cache.match(event.request)) ||
            (await cache.match(indexHref)) ||
            (await cache.match(scopeRootHref)) ||
            Response.error()
          );
        })
    );
    return;
  }

  const isStaticAsset =
    requestUrl.pathname.includes('/assets/') ||
    /\.(?:js|css|png|jpg|jpeg|svg|webp|ico|json|woff2?)$/i.test(
      requestUrl.pathname
    );

  if (isStaticAsset) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) {
          return cached;
        }
        const networkResponse = await fetch(event.request);
        if (networkResponse && networkResponse.ok) {
          await cache.put(event.request, networkResponse.clone());
        }
        return networkResponse;
      })
    );
  }
});
