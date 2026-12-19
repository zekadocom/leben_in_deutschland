var CACHE = "lid-v14";
var ASSETS = [
  "./",
  "./index.html",
  "./yol/",
  "./yol/index.html",
  "./yol/app.js",
  "./yol/style.css",
  "./words.json",
  "./store.js",
  "./manifest.json",
  "./zindan/",
  "./zindan/index.html",
  "./zindan/game.js",
  "./zindan/style.css",
  "./uzay/",
  "./uzay/index.html",
  "./uzay/game.js",
  "./uzay/style.css",
  "./kart/",
  "./kart/index.html",
  "./kart/game.js",
  "./kart/style.css",
  "./kart/images.json",
  "./kart/emoji.json",
  "./bahce/",
  "./bahce/index.html",
  "./bahce/game.js",
  "./bahce/style.css",
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return cache.addAll(ASSETS);
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key !== CACHE) return caches.delete(key);
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (event) {
  if (event.request.method !== "GET") return;

  event.respondWith(
    fetch(event.request)
      .then(function (response) {
        var copy = response.clone();
        caches.open(CACHE).then(function (cache) {
          cache.put(event.request, copy);
        });
        return response;
      })
      .catch(function () {
        return caches.match(event.request).then(function (cached) {
          if (cached) return cached;
          if (event.request.mode === "navigate") return caches.match("./index.html");
        });
      })
  );
});
