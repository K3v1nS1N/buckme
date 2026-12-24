"use strict";

/* Versione 13: gli asset principali sono richiamati con ?v=13 da index.html,
   così un vecchio styles.css/app.js rimasto in cache (service worker o HTTP)
   non può più essere servito al posto di quello nuovo. */
const CACHE = "debiti-v13";
const SHELL = [
  ".",
  "index.html",
  "styles.css?v=13",
  "app.js?v=13",
  "manifest.webmanifest?v=13",
  "favicon.svg?v=13",
  "icons/icon-192.png?v=13",
  "icons/icon-512.png?v=13",
  "icons/icon-maskable-512.png?v=13",
  "icons/apple-touch-icon.png?v=13",
  "icons/favicon-32.png?v=13"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      /* cache:"reload" salta la cache HTTP del browser: gli asset shell
         vengono scaricati freschi dalla rete, mai riciclati da una
         copia vecchia. Se uno fallisce, l'installazione si annulla
         e resta attiva la versione precedente. */
      const responses = await Promise.all(
        SHELL.map(async (url) => {
          const response = await fetch(url, { cache: "reload", credentials: "same-origin" });
          if (!response.ok) throw new Error(`Shell non scaricata: ${url} (${response.status})`);
          return [url, response];
        })
      );
      await Promise.all(responses.map(([url, response]) => cache.put(url, response)));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // Le chiamate a GitHub non vanno mai in cache: contengono dati e token.
  if (url.origin !== self.location.origin || event.request.method !== "GET") return;

  if (event.request.mode === "navigate") {
    event.respondWith(
      /* no-cache: index.html viene rivalidato con il server a ogni apertura,
         così i riferimenti versionati (?v=13) arrivano subito. Offline si
         ricade sulla copia in cache. */
      fetch(event.request, { cache: "no-cache" })
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put("index.html", copy));
          return response;
        })
        .catch(() => caches.match("index.html"))
    );
    return;
  }

  // Stale-while-revalidate: risposta immediata dalla cache, aggiornamento in
  // sottofondo rivalidando con il server (no-cache), mai dalla cache HTTP.
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request, { cache: "no-cache" }).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
