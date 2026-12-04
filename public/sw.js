// Only a generic offline fallback; authenticated data and bundles stay network-only.
const CACHE_NAME = "bukzex-shell-redesign-v10";
const PUBLIC_ASSETS = ["/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(PUBLIC_ASSETS.map(async path => {
      const url = new URL(path, self.location.origin);
      const response = await fetch(url, {cache:"reload", credentials:"omit", redirect:"error"});
      const type = response.headers.get("Content-Type") || "";
      if (!response.ok || response.url !== url.href || (path.endsWith(".png") ? !type.includes("image/png") : !/json|manifest/.test(type))) throw new Error("Invalid public PWA asset");
      await cache.put(url.href, response);
    }));
  })());
  // Let existing tabs complete work before the new service worker activates.
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith("bukzex-shell-") && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BukzEx offline</title><body style="margin:0;background:#081b2b;color:#f4f7fb;font:16px system-ui;padding:32px"><h1 style="color:#e0c588">BukzEx.</h1><h2>You’re offline</h2><p>Reconnect to access your account, prices and services. No payment has been submitted by this offline page.</p><a style="color:#e0c588" href="/">Return to BukzEx</a></body></html>`,{status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}})));
    return;
  }
  if (!url.search && PUBLIC_ASSETS.includes(url.pathname)) event.respondWith(caches.open(CACHE_NAME).then(async cache => (await cache.match(url.href)) || fetch(request)));
});
