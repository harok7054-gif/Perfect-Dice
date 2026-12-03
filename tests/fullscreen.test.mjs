import test from "node:test";
import assert from "node:assert/strict";
import { setupFullscreen } from "../src/fullscreen.js";

function element() {
  const events = new Map(),
    classes = new Set(),
    attrs = new Map();
  return {
    classList: {
      toggle: (k, on) => (on ? classes.add(k) : classes.delete(k)),
      contains: (k) => classes.has(k),
    },
    addEventListener: (k, fn) => events.set(k, fn),
    trigger: (k, e) => events.get(k)?.(e),
    setAttribute: (k, v) => attrs.set(k, v),
    getAttribute: (k) => attrs.get(k),
    focus() {},
  };
}
function setup(variant) {
  const doc = element(),
    view = element(),
    button = element(),
    glyph = element();
  const page = {
    scrollY: 113,
    scrollTo(x, y) {
      this.scrollY = y;
    },
  };
  doc.documentElement = element();
  doc.defaultView = page;
  view.ownerDocument = doc;
  button.querySelector = () => glyph;
  if (variant === "native") {
    view.requestFullscreen = async () => {
      doc.fullscreenElement = view;
      doc.trigger("fullscreenchange");
    };
    doc.exitFullscreen = async () => {
      doc.fullscreenElement = null;
      doc.trigger("fullscreenchange");
    };
  } else if (variant === "denied")
    view.requestFullscreen = async () => {
      throw new Error("unavailable");
    };
  setupFullscreen(view, button, () => {});
  return { doc, view, button, page, glyph };
}
test("native fullscreen closes via the toggle or an external Escape and restores the view", async () => {
  const { doc, button, view, page } = setup("native");
  for (const method of ["button", "browser"]) {
    await button.trigger("click");
    assert.equal(doc.fullscreenElement, view);
    assert.equal(button.getAttribute("aria-pressed"), "true");
    page.scrollY = 0;
    if (method === "button") await button.trigger("click");
    else await doc.exitFullscreen();
    assert.equal(button.getAttribute("aria-pressed"), "false");
    assert.equal(page.scrollY, 113);
  }
});
test("mobile viewport mode works when native fullscreen is missing or rejected", async () => {
  for (const variant of ["absent", "denied"]) {
    const { doc, button, view, glyph } = setup(variant);
    await button.trigger("click");
    assert.ok(view.classList.contains("expanded"));
    assert.equal(glyph.getAttribute("href"), "#i-collapse");
    doc.trigger("keydown", { key: "Escape", preventDefault() {} });
    assert.equal(view.classList.contains("expanded"), false);
    await button.trigger("click");
    await button.trigger("click");
    assert.equal(button.getAttribute("aria-label"), "전체 화면 열기");
  }
});
