// A downloaded file runs directly. This cache serves the separately hosted app
// when it is reopened offline through its original HTTPS address.
const prefix = "perfect-dice:" + self.registration.scope + ":";
const version = prefix + "__CONTENT_HASH__";
const urls = [
  "index.html",
  "manifest.webmanifest",
  "icon-192.png",
  "icon-512.png",
];
const absolute = (path) => new URL(path, self.registration.scope).href;
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version);
      const page = await fetch(
        new Request(absolute("index.html"), { cache: "reload" }),
      );
      if (
        !page.ok ||
        !(await page.clone().text()).includes(
          'name="application-name" content="Perfect Dice"',
        )
      )
        throw Error("Incomplete app shell");
      await cache.put(absolute("index.html"), page);
      await cache.addAll(urls.slice(1).map(absolute));
      await self.skipWaiting();
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== version) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  url.search = "";
  url.hash = "";
  const index =
    url.href === absolute("") || url.href === absolute("index.html");
  if (!index && !urls.some((path) => absolute(path) === url.href)) return;
  const key = index ? absolute("index.html") : url.href;
  event.respondWith(
    (async () => {
      const match = await (await caches.open(version)).match(key);
      return match || fetch(event.request);
    })(),
  );
});
