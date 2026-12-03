// A downloaded file runs directly. This cache serves the separately hosted app
// when it is reopened offline through its original HTTPS address.
const prefix = "perfect-dice:" + self.registration.scope + ":";
const version = prefix + "baf85b0b8aec261c";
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
      // An authenticated host can return a redirected response. Cache a clean
      // document so its redirect metadata never leaks into an offline navigation.
      await cache.put(
        absolute("index.html"),
        new Response(await page.arrayBuffer(), {
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }),
      );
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
  const root = url.href === absolute("");
  // Let the browser handle normal online entry, including hosting sign-in.
  // Installed apps start at index.html. A disconnected root can use the same shell.
  if (root && event.request.mode === "navigate" && self.navigator.onLine)
    return;
  const key = index ? absolute("index.html") : url.href;
  event.respondWith(
    (async () => {
      if (index && self.navigator.onLine) {
        try {
          const live = await fetch(event.request);
          if (live.status < 500) return live;
        } catch {
          /* Fall back when the local link is up but the origin is unreachable. */
        }
      }
      const match = await (
        await caches.open(version)
      ).match(key, { ignoreVary: true });
      return match || fetch(event.request);
    })(),
  );
});
