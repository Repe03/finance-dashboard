// Serve solo a rendere la dashboard installabile come app: non salva nulla, passa sempre dalla rete.
// v2: la pagina si scarica sempre fresca (senza cache), così ogni nuova pubblicazione arriva subito.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request.url, { cache: "no-store" }).catch(() => fetch(e.request)));
  } else {
    e.respondWith(fetch(e.request));
  }
});
