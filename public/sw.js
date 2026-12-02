const CACHE_NAME = "magarantham-pwa-v3";
const PRECACHE_URLS = [
  "/offline.html",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/assets/brand-logo.png",
];

const NO_CACHE_PREFIXES = [
  "/api/",
  "/admin",
  "/account",
  "/auth",
  "/login",
  "/mfa",
  "/reset-password",
  "/checkout",
  "/orders",
  "/cart",
  "/_next/webpack-hmr",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept or cache API calls, auth endpoints, or HMR.
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/_next/webpack-hmr")) {
    return;
  }

  // Page navigations (including /admin): always network-only, never cached;
  // only show branded offline fallback if the device is completely offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const offline = await caches.match("/offline.html");
        return offline || Response.error();
      }),
    );
    return;
  }

  // Never cache sensitive portals or dynamic resources.
  if (NO_CACHE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    return;
  }

  // Static PWA icons & immutable hashed Next bundles (skip caching bundles on localhost dev)
  const isLocalDev = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (
    url.pathname.startsWith("/icons/") ||
    (!isLocalDev && url.pathname.startsWith("/_next/static/"))
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((res) => {
          if (res && res.ok && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return res;
        });
      }),
    );
  }
});
