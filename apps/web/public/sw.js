// SSU Online service worker.
// Public pages and brand assets work offline; signed-in pages are NEVER cached (shared / cyber-café computers),
// so after sign-out nobody can reopen another person's results or fees. Offline navigation shows /offline.
const CACHE = "ssu-online-v5";
const PUBLIC_PAGES = ["/", "/login", "/help", "/about", "/sitemap", "/offline"];
// Precache fetches omit cookies so a signed-in visitor still stores the public version (/help redirects them).
// "/" and "/login" redirect a signed-in visitor to their dashboard, so they are cached only from real
// (non-redirected) public responses, never at install.
const PRECACHE = ["/offline", "/help", "/about", "/sitemap", "/brand/ssu-logo.png", "/brand/ssu-iconic-building-360.webp", "/manifest.webmanifest"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE.map((u) => new Request(u, { credentials: "omit" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("message", (e) => {
  // Sent on sign-out: drop everything except the public shell.
  if (e.data === "ssu:signout") e.waitUntil(caches.open(CACHE).then(async (c) => { for (const r of await c.keys()) { const u = new URL(r.url); if (!PRECACHE.includes(u.pathname) && !/\/(brand|icons|_next\/static)\//.test(u.pathname)) await c.delete(r); } }));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (/\/(brand|icons|_next\/static)\//.test(url.pathname)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })));
    return;
  }
  if (req.mode !== "navigate") return;
  const isPublic = PUBLIC_PAGES.includes(url.pathname);
  // "no-cache": always revalidate with the server, so an admin's edit (e.g. the tagline) shows on the next visit
  // instead of a copy the browser's HTTP cache still considers fresh.
  e.respondWith(
    fetch(req, { cache: "no-cache" })
      .then((res) => { if (isPublic && res.ok && !res.redirected) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; })
      .catch(() => (isPublic ? caches.match(req) : Promise.resolve(undefined)).then((hit) => hit || caches.match("/offline"))),
  );
});
self.addEventListener("push", (e) => {
  const data = e.data ? e.data.json() : { title: "SSU Online", body: "You have a new notification" };
  e.waitUntil(self.registration.showNotification(data.title, { body: data.body, icon: "/icons/icon-192.png", data: { url: data.url || "/me" } }));
});
self.addEventListener("notificationclick", (e) => { e.notification.close(); e.waitUntil(clients.openWindow(e.notification.data?.url || "/me")); });
