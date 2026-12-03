import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
const base = new URL("../dist/", import.meta.url);
const html = await readFile(new URL("index.html", base), "utf8");

test("single-file release embeds its script, styles, fonts and favicon", () => {
  assert.ok(!/<script\b[^>]*\bsrc\s*=/i.test(html));
  assert.ok(!/<link\b[^>]*rel=["']stylesheet/i.test(html));
  assert.equal((html.match(/data:font\/woff2;base64,/g) || []).length, 2);
  assert.ok(html.includes("data:image/svg+xml"));
  assert.ok(!html.includes("/*INLINE_"));
  assert.ok(html.includes("third-party-notices"));
  assert.ok(html.includes('name="application-name" content="Perfect Dice"'));
});
test("hosted installation can reopen the page and icons with the network disconnected", async () => {
  const scope = "https://example.invalid/dice/",
    handlers = new Map(),
    cacheStorage = new Map();
  const resources = new Map(
    await Promise.all(
      [
        "index.html",
        "icon-192.png",
        "icon-512.png",
        "manifest.webmanifest",
      ].map(async (name) => [
        new URL(name, scope).href,
        await readFile(new URL(name, base)),
      ]),
    ),
  );
  let offline = false;
  const fetch = async (request) => {
    if (offline) throw Error("disconnected");
    const key = typeof request === "string" ? request : request.url;
    return new Response(resources.get(key), {
      status: resources.has(key) ? 200 : 404,
    });
  };
  const caches = {
    keys: async () => [...cacheStorage.keys()],
    delete: async (key) => cacheStorage.delete(key),
    open: async (version) => {
      if (!cacheStorage.has(version)) cacheStorage.set(version, new Map());
      const files = cacheStorage.get(version);
      return {
        put: async (k, v) => files.set(k, v.clone()),
        addAll: async (keys) => {
          for (const k of keys) files.set(k, await fetch(k));
        },
        match: async (k) => files.get(k)?.clone(),
      };
    },
  };
  const self = {
    registration: { scope },
    navigator: {
      get onLine() {
        return !offline;
      },
    },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
    addEventListener: (type, fn) => handlers.set(type, fn),
  };
  runInNewContext(await readFile(new URL("sw.js", base), "utf8"), {
    self,
    caches,
    fetch,
    Request,
    Response,
    URL,
    Error,
  });
  let task;
  handlers.get("install")({
    waitUntil: (p) => {
      task = p;
    },
  });
  await task;
  handlers.get("activate")({
    waitUntil: (p) => {
      task = p;
    },
  });
  await task;
  // Online root navigation remains native to the host, including authentication.
  let intercepted = false;
  handlers.get("fetch")({
    request: { url: scope, method: "GET", mode: "navigate" },
    respondWith: () => {
      intercepted = true;
    },
  });
  assert.equal(intercepted, false);
  offline = true;
  for (const path of [
    "",
    "index.html",
    "icon-192.png",
    "icon-512.png",
    "manifest.webmanifest",
  ]) {
    handlers.get("fetch")({
      request: new Request(new URL(path, scope)),
      respondWith: (p) => {
        task = p;
      },
    });
    const response = await task;
    assert.equal(response.status, 200);
    if (path === "" || path === "index.html") {
      assert.equal(response.redirected, false);
      assert.equal(
        response.headers.get("Content-Type"),
        "text/html; charset=utf-8",
      );
    }
    const data = Buffer.from(await response.arrayBuffer());
    assert.deepEqual(
      data,
      resources.get(new URL(path || "index.html", scope).href),
    );
  }
});
