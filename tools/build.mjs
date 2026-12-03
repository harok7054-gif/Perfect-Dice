import { build } from "esbuild";
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createHash } from "node:crypto";
const root = fileURLToPath(new URL("..", import.meta.url));
const read = (p, encoding = "utf8") => readFile(path.join(root, p), encoding);
const [html, style, bundle, dm, serif] = await Promise.all([
  read("src/index.html"),
  read("src/style.css"),
  build({
    absWorkingDir: root,
    entryPoints: ["src/app.js"],
    bundle: true,
    minify: true,
    write: false,
    format: "iife",
    target: "es2020",
    legalComments: "inline",
    charset: "utf8",
  }),
  read("assets/fonts/dm-sans.woff2", "base64"),
  read("assets/fonts/instrument-serif-italic.woff2", "base64"),
]);
const css = style
  .replace("__DMFONT__", "data:font/woff2;base64," + dm)
  .replace("__SERIFFONT__", "data:font/woff2;base64," + serif);
const packages = [
  "three-LICENSE",
  "cannon-es-LICENSE",
  "DM-Sans-OFL",
  "Instrument-Serif-OFL",
];
const licenses = await Promise.all(
  packages.map((n) => read("notices/" + n + ".txt")),
);
const js = bundle.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const output = html
  .replace("/*INLINE_CSS*/", () => css)
  .replace("/*INLINE_JS*/", () => js)
  .replace(
    "</body>",
    () =>
      '<script type="text/plain" id="third-party-notices">' +
      licenses.join("\n\n") +
      "</script></body>",
  );
await mkdir(path.join(root, "dist"), { recursive: true });
await writeFile(path.join(root, "dist/index.html"), output);
console.log(
  "dist/index.html · " + (Buffer.byteLength(output) / 1024).toFixed(0) + " KiB",
);

const dist = path.join(root, "dist");
const staticFiles = [
  "src/manifest.webmanifest",
  "assets/icon-192.png",
  "assets/icon-512.png",
];
const worker = await read("src/sw.js");
const hash = createHash("sha256").update(output).update(worker);
for (const file of staticFiles) {
  hash.update(await readFile(path.join(root, file)));
  await copyFile(path.join(root, file), path.join(dist, path.basename(file)));
}
await writeFile(
  path.join(dist, "sw.js"),
  worker.replace("__CONTENT_HASH__", hash.digest("hex").slice(0, 16)),
);
