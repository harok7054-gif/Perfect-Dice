import {
  DEFAULTS,
  MATERIALS,
  COLORS,
  EDGES,
  SURFACES,
  DT,
  SIDE_METERS,
  clamp,
} from "./config.js";
import { dragThrow } from "./throw-input.js";
import { DiceTable } from "./physics.js";
import { linkedDice, isYachtRoute, yachtLink } from "./yacht-throw.js";
import { setupYacht } from "./yacht-ui.js";
import { DiceAudio } from "./audio.js";
import { setupFullscreen } from "./fullscreen.js";
import { Stage } from "./stage.js";
import { textureTile } from "./textures.js";

// The hosted page has a small account control at the bottom-right.
if (location.hostname.endsWith(".chatgpt.site"))
  document.documentElement.classList.add("hosted-site");

const $ = (id) => document.getElementById(id);
const icon = (id) =>
  '<svg class="icon" aria-hidden="true"><use href="#i-' + id + '"/></svg>';
const settings = { ...DEFAULTS, ...linkedDice(location.hash) };
const audio = new DiceAudio();
const simulation = new DiceTable(settings, (impact) => audio.impact(impact));
const stage = new Stage($("stage"));
let resultTimer = 0,
  loop = 0,
  frameTime = 0,
  carry = 0,
  drag = null,
  pinch = null;
const pointers = new Map(),
  choices = [];
function group(id, field, data, render) {
  const host = $(id);
  for (const [value, item] of Object.entries(data)) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.value = value;
    b.setAttribute("aria-label", item.full || item.label);
    b.title = item.full || item.label;
    render(b, value, item);
    host.append(b);
    choices.push({ b, field, value });
    b.addEventListener("click", () => {
      if (!simulation.rolling && settings[field] !== value) {
        settings[field] = value;
        reconfigure();
      }
    });
  }
}
group("materials", "material", MATERIALS, (b, v, o) => {
  b.className = "mat-btn";
  b.innerHTML =
    '<span class="mat-icon ' +
    v +
    '" aria-hidden="true"></span><span class="mat-label">' +
    o.short +
    (["clear", "solid"].includes(v) ? "<small>플라스틱</small>" : "") +
    "</span>";
});
group(
  "colors",
  "color",
  Object.fromEntries(COLORS.map((c) => [c.hex, c])),
  (b, v, o) => {
    b.className = "color-btn";
    b.style.setProperty("--swatch", v);
    b.innerHTML = icon("check");
    b.title = o.label + " " + v;
    b.setAttribute("aria-label", o.label + " " + v);
  },
);
group("edges", "shape", EDGES, (b, v, o) => {
  const r = { crisp: 1, soft: 3.5, round: 6 }[v];
  b.className = "edge-btn";
  b.innerHTML =
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="' +
    r +
    '"/></svg>' +
    o.label;
});
group("surfaces", "surface", SURFACES, (b, v, o) => {
  b.className = "surface-choice";
  const wrap = document.createElement("span");
  wrap.className = "tile-view";
  const tile = document.createElement("canvas");
  tile.width = 256;
  tile.height = 90;
  const source = textureTile(v);
  tile.getContext("2d").drawImage(source, 0, 0, 512, 180, 0, 0, 256, 90);
  wrap.append(tile);
  b.append(wrap);
  b.insertAdjacentHTML(
    "beforeend",
    '<span class="surface-label">' +
      o.label +
      '</span><span class="dot-check">' +
      icon("check") +
      "</span>",
  );
  if (v === "wood")
    document.documentElement.style.setProperty(
      "--wood-sample",
      "url(" + tile.toDataURL() + ")",
    );
});
function controls() {
  $("open-yacht").href = $("yacht-window").href = yachtLink(settings);
  for (const { b, field, value } of choices) {
    b.setAttribute("aria-pressed", String(settings[field] === value));
    b.disabled = simulation.rolling;
  }
  $("count").textContent = settings.count;
  $("count-down").disabled = simulation.rolling || settings.count === 1;
  $("count-up").disabled = simulation.rolling || settings.count === 3;
  const selected = COLORS.find((c) => c.hex === settings.color);
  $("color-label").textContent =
    selected.label + " · " + selected.hex.toUpperCase();
  document.querySelectorAll("[data-roll]").forEach((b) => {
    b.disabled = simulation.rolling;
    b.querySelector("span").textContent = simulation.rolling
      ? "굴리는 중…"
      : simulation.invalidReason
        ? "다시 던지기"
        : "주사위 던지기";
  });
}
function status(text, busy = false) {
  $("status").querySelector("span").textContent = text;
  $("status").classList.toggle("busy", busy);
}
function clearPop() {
  clearTimeout(resultTimer);
  $("retry-notice").hidden = true;
  $("retry-notice").textContent = "";
  $("result-pop").hidden = true;
}
function clearDrag() {
  drag = null;
  pinch = null;
  pointers.clear();
  $("lift-meter").hidden = true;
  $("stage").classList.remove("holding", "orbiting", "is-die");
  stage.sync(simulation.bodies, null);
}
function reconfigure(fresh = false) {
  const poses =
    !fresh &&
    !simulation.invalidReason &&
    settings.count === simulation.bodies.length
      ? simulation.bodies.map((b) => ({
          p: b.position.clone(),
          q: b.quaternion.clone(),
        }))
      : null;
  clearPop();
  clearDrag();
  simulation.reset(settings);
  if (poses)
    simulation.bodies.forEach((b, i) => {
      b.position.copy(poses[i].p);
      b.quaternion.copy(poses[i].q);
      b.aabbNeedsUpdate = true;
    });
  stage.configure(settings, simulation.bodies);
  if (fresh) $("last-content").textContent = "첫 던지기를 기다리는 중";
  controls();
  status("준비 완료");
}
function changeCount(delta) {
  if (!simulation.rolling) {
    settings.count = clamp(settings.count + delta, 1, 3);
    reconfigure();
  }
}
$("count-up").onclick = () => changeCount(1);
$("count-down").onclick = () => changeCount(-1);
function showResult(values) {
  const sum = values.reduce((a, b) => a + b, 0);
  $("result-values").innerHTML = values
    .map((n) => '<b class="big-face">' + n + "</b>")
    .join('<span class="operator">+</span>');
  $("result-sum").textContent = values.length > 1 ? "합계 " + sum : "";
  $("result-pop").hidden = false;
  const recent = $("last-content");
  recent.innerHTML =
    values
      .map((n) => '<span class="small-face">' + n + "</span>")
      .join("<span>+</span>") +
    (values.length > 1
      ? '<span class="inline-total">합계 ' + sum + "</span>"
      : "");
  status("정지");
  controls();
  resultTimer = setTimeout(() => {
    $("result-pop").hidden = true;
  }, 2000);
}
function showInvalid() {
  const out = simulation.invalidReason === "out";
  const notice = $("retry-notice");
  notice.hidden = false;
  notice.textContent = out
    ? "주사위가 나갔습니다. 다시 던지세요"
    : "주사위가 비스듬히 멈췄습니다. 다시 던지세요";
  status(out ? "트레이 이탈" : "재투척");
  controls();
}
function frame(now) {
  loop = 0;
  if (!simulation.rolling || document.hidden || yacht.active) return;
  carry += Math.min((now - frameTime) / 1000, 0.24);
  frameTime = now;
  let result = null;
  while (carry >= DT && simulation.rolling) {
    result = simulation.step();
    carry -= DT;
  }
  stage.sync(simulation.bodies, null);
  if (result) showResult(result);
  else if (simulation.rolling) loop = requestAnimationFrame(frame);
  else if (simulation.invalidReason) showInvalid();
}
function roll(args = {}) {
  if (simulation.rolling || yacht.active || $("how").open) return;
  audio.unlock();
  clearPop();
  if (!simulation.launch(args)) return;
  stage.sync(simulation.bodies, null);
  status("굴리는 중", true);
  controls();
  carry = 0;
  frameTime = performance.now();
  if (!loop) loop = requestAnimationFrame(frame);
}
document.querySelectorAll("[data-roll]").forEach(
  (b) =>
    (b.onclick = () => {
      clearDrag();
      if (b.classList.contains("mobile-roll")) {
        const rect = $("table-view").getBoundingClientRect();
        if (rect.top < 0 || rect.bottom > window.innerHeight)
          $("table-view").scrollIntoView({ block: "center" });
      }
      roll();
    }),
);
function zoom(value) {
  const z = stage.zoom(value);
  $("zoom-label").textContent = z.toFixed(1) + "×";
  $("zoom-out").disabled = z <= 0.5001;
  $("zoom-in").disabled = z >= 1.9999;
}
$("zoom-in").onclick = () => zoom(Math.round(stage.view.zoom * 10 + 1) / 10);
$("zoom-out").onclick = () => zoom(Math.round(stage.view.zoom * 10 - 1) / 10);
const host = $("stage");
setupFullscreen($("table-view"), $("fullscreen"), clearDrag);
host.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const unit =
      e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? host.clientHeight : 1;
    zoom(stage.view.zoom * Math.exp(-e.deltaY * unit * 0.0015));
  },
  { passive: false },
);
const point = (e) => ({ x: e.clientX, y: e.clientY });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function startOrbit(p) {
  drag = { type: "orbit", last: p };
  host.classList.add("orbiting");
}
host.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  audio.unlock();
  host.focus({ preventScroll: true });
  host.setPointerCapture(e.pointerId);
  const p = point(e);
  pointers.set(e.pointerId, p);
  if (pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    pinch = { distance: Math.max(1, dist(a, b)), zoom: stage.view.zoom };
    drag = null;
    $("lift-meter").hidden = true;
    host.classList.remove("holding", "orbiting");
    stage.sync(simulation.bodies, null);
    return;
  }
  const index =
    simulation.rolling || simulation.invalidReason
      ? null
      : stage.hit(p.x, p.y, e.pointerType === "touch");
  if (index === null) {
    startOrbit(p);
    return;
  }
  clearPop();
  drag = {
    type: "die",
    index,
    start: p,
    last: p,
    dy: 0,
    dx: 0,
    moved: false,
    input: null,
    pixelsPerLift: stage.pixelsPerLift(),
  };
  host.classList.add("holding");
});
host.addEventListener("pointermove", (e) => {
  const p = point(e);
  if (!pointers.has(e.pointerId)) {
    if (!pointers.size && e.pointerType === "mouse")
      host.classList.toggle(
        "is-die",
        !simulation.rolling &&
          !simulation.invalidReason &&
          stage.hit(p.x, p.y) !== null,
      );
    return;
  }
  pointers.set(e.pointerId, p);
  if (pinch && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    zoom((pinch.zoom * dist(a, b)) / pinch.distance);
    return;
  }
  if (!drag) return;
  if (drag.type === "orbit") stage.orbit(p.x - drag.last.x, p.y - drag.last.y);
  else {
    drag.dx = p.x - drag.start.x;
    drag.dy = p.y - drag.start.y;
    drag.moved ||= Math.hypot(drag.dx, drag.dy) > 5;
    if (drag.moved) {
      drag.input = dragThrow(drag.dx, drag.dy, drag.pixelsPerLift);
      stage.sync(simulation.bodies, {
        index: drag.index,
        height: drag.input.held,
      });
      $("lift-meter").querySelector("span").textContent =
        "던지기 높이 " +
        Math.round(drag.input.height * SIDE_METERS * 1000) +
        " mm";
      $("lift-meter").hidden = false;
    }
  }
  drag.last = p;
});
function endPointer(e, cancel) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (pinch) {
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 1) startOrbit([...pointers.values()][0]);
    else if (!pointers.size) clearDrag();
    return;
  }
  const d = drag;
  if (!d) return;
  drag = null;
  $("lift-meter").hidden = true;
  host.classList.remove("holding", "orbiting", "is-die");
  if (d.type === "die" && !cancel) {
    if (d.input) {
      const { height, held, x, z } = d.input;
      roll({ index: d.index, height, held, ...stage.throwVector(x, z) });
    } else roll({ index: d.index });
  } else stage.sync(simulation.bodies, null);
}
host.addEventListener("pointerup", (e) => endPointer(e, false));
host.addEventListener("pointercancel", (e) => endPointer(e, true));
host.addEventListener("lostpointercapture", (e) => endPointer(e, true));
host.addEventListener("pointerleave", () => host.classList.remove("is-die"));
function musicUI(on) {
  $("music").setAttribute("aria-label", on ? "음악 켜짐" : "음악 꺼짐");
  $("music").setAttribute("aria-pressed", String(on));
  $("music-label").textContent = on ? "음악 켜짐" : "음악 꺼짐";
  $("music").title = on ? "배경음악 끄기" : "배경음악 켜기";
  $("music")
    .querySelector("use")
    .setAttribute("href", on ? "#i-speaker" : "#i-mute");
}
$("music").onclick = async () => {
  const enabled = !audio.musicEnabled;
  musicUI(enabled);
  const ok = await audio.setMusic(enabled);
  if (enabled && !ok && audio.musicEnabled) {
    await audio.setMusic(false);
    musicUI(false);
    status("오디오 사용 불가");
  }
};
function resetStudio() {
  yacht.forget();
  if (loop) cancelAnimationFrame(loop);
  loop = 0;
  Object.assign(settings, DEFAULTS);
  audio.setMusic(false);
  musicUI(false);
  stage.home();
  zoom(1);
  reconfigure(true);
}
function resumeStudio() {
  stage.resize();
  stage.sync(simulation.bodies, null);
  if (simulation.rolling && !loop && !document.hidden) {
    frameTime = performance.now();
    carry = 0;
    loop = requestAnimationFrame(frame);
  }
}
const yacht = setupYacht({
  audio,
  readStudio: () => settings,
  enterStudioPause: () => {
    clearDrag();
    if (loop) cancelAnimationFrame(loop);
    loop = 0;
  },
  leaveStudioResume: resumeStudio,
});
$("home").onclick = () => {
  if (yacht.active) yacht.resetFromLogo(resetStudio);
  else resetStudio();
};
const dialog = $("how");
$("help").onclick = () => {
  if (yacht.active) {
    yacht.openHelp();
    return;
  }
  clearDrag();
  dialog.showModal();
  $("close-help").focus();
};
$("close-help").onclick = $("got-it").onclick = () => dialog.close();
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) {
    const b = dialog.getBoundingClientRect();
    if (
      e.clientX < b.left ||
      e.clientX > b.right ||
      e.clientY < b.top ||
      e.clientY > b.bottom
    )
      dialog.close();
  }
});
document.addEventListener("keydown", (e) => {
  if (
    yacht.active ||
    dialog.open ||
    e.repeat ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey
  )
    return;
  if (e.code === "Space" && !e.target.closest("button,input,textarea,select")) {
    e.preventDefault();
    clearDrag();
    roll();
  } else if (e.target === host) {
    const movement = {
      ArrowLeft: [-9, 0],
      ArrowRight: [9, 0],
      ArrowUp: [0, 7],
      ArrowDown: [0, -7],
    };
    if (movement[e.key]) {
      e.preventDefault();
      stage.orbit(...movement[e.key]);
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      zoom(stage.view.zoom + 0.1);
    } else if (e.key === "-") {
      e.preventDefault();
      zoom(stage.view.zoom - 0.1);
    }
  }
});
document.addEventListener("visibilitychange", () => {
  if (yacht.active) return;
  if (document.hidden) {
    clearDrag();
    if (loop) cancelAnimationFrame(loop);
    loop = 0;
  } else if (simulation.rolling && !loop) {
    frameTime = performance.now();
    carry = 0;
    loop = requestAnimationFrame(frame);
  }
});
stage.configure(settings, simulation.bodies);
controls();
zoom(1);
if (isYachtRoute(location.hash)) yacht.open();

if (location.protocol === "file:")
  $("save-offline").href = location.href.split("#")[0];

// file:// stays entirely self-contained, including fonts, graphics and audio.
if (
  /^https?:$/.test(location.protocol) &&
  (location.pathname.endsWith("/") || location.pathname.endsWith("/index.html"))
) {
  const manifest = document.createElement("link");
  manifest.rel = "manifest";
  manifest.href = "./manifest.webmanifest";
  document.head.append(manifest);
  const iconLink = document.createElement("link");
  iconLink.rel = "apple-touch-icon";
  iconLink.href = "./icon-192.png";
  document.head.append(iconLink);
  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      /* Direct file play always works independently. */
    });
  }
}
