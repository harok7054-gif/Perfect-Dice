import { COLORS, EDGES, MATERIALS, PIPS, DT } from "./config.js";
import { Stage } from "./stage.js";
import {
  CupThrow,
  yachtOptions,
  isYachtRoute,
  linkedDice,
} from "./yacht-throw.js";
import {
  CATEGORIES,
  YachtMatch,
  computerChoice,
  scoreHand,
  totals,
} from "./yacht-rules.js";

const $ = (id) => document.getElementById(id);
const icon = (id) =>
  '<svg class="icon" aria-hidden="true"><use href="#i-' + id + '"/></svg>';
export function setupYacht({
  audio,
  readStudio,
  enterStudioPause,
  leaveStudioResume,
}) {
  let active = false,
    stage,
    cup,
    options,
    match,
    selected = null,
    animation = 0,
    lastTime = 0,
    carry = 0;
  let cpuTimer = 0,
    cupPhase = "",
    notice = "",
    confirmAction = null,
    pointer = null;
  const screen = $("yacht-screen"),
    host = $("y-stage"),
    help = $("y-help"),
    confirm = $("y-confirm");
  const isPaused = () =>
    !active || document.hidden || help.open || confirm.open;
  const handButtons = Array.from({ length: 5 }, (_, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.onclick = () => toggle(i);
    $("y-hand").append(b);
    return b;
  });
  function subtotalRow(label, cls) {
    const tr = document.createElement("tr");
    tr.className = "y-sub " + cls;
    tr.innerHTML = '<th scope="row">' + label + "</th><td></td><td></td>";
    $("y-rows").append(tr);
    return tr;
  }
  let upperRow, bonusRow;
  const rows = CATEGORIES.map(({ label, hint }, i) => {
    const tr = document.createElement("tr");
    tr.className = "y-score-row";
    tr.title = hint;
    tr.innerHTML =
      '<th scope="row"><button class="y-cat" type="button">' +
      (i < 6
        ? '<span class="y-number" aria-hidden="true">' + (i + 1) + "</span>"
        : "") +
      label +
      '</button></th><td><button class="y-points" type="button"></button></td><td><button class="y-points" type="button"></button></td>';
    const [name, ...points] = tr.querySelectorAll("button");
    name.onclick = () => select(i);
    points.forEach((b) => (b.onclick = () => select(i)));
    $("y-rows").append(tr);
    if (i === 5) {
      upperRow = subtotalRow("상단 합 / 63", "");
      bonusRow = subtotalRow("보너스 +35", "y-bonus");
    }
    return { tr, name, points };
  });
  function select(i) {
    if (
      match.computer ||
      match.phase !== "choose" ||
      match.sheets[match.player][i] !== null
    )
      return;
    selected = i;
    render();
  }
  function draw() {
    stage.setCup(cup.cup, false);
    stage.sync(cup.view, null);
  }
  function toggle(i) {
    if (active && !match.computer && match.toggle(i)) {
      cup.showHeld(match.held);
      draw();
      render();
    }
  }
  function faceHtml(value, held) {
    const pip = value
      ? PIPS[value]
          .map(
            ([x, y]) =>
              '<i style="left:' +
              (50 + x * 27) +
              "%;top:" +
              (50 + y * 27) +
              '%"></i>',
          )
          .join("")
      : "";
    return (
      '<span aria-hidden="true" class="y-face' +
      (value ? "" : " empty") +
      '">' +
      pip +
      "</span>" +
      (held
        ? '<svg class="icon y-lock" aria-hidden="true"><use href="#i-hold"/></svg>'
        : "")
    );
  }
  function render() {
    const m = match,
      userChoice = m.phase === "choose" && !m.computer;
    $("y-round").textContent = m.round;
    const tours = m.sheets.map(totals);
    const faces = m.phase === "choose" ? scoreHand(m.values) : null;
    for (let p = 0; p < 2; p++) {
      const el = $("y-p" + p);
      el.textContent = m.names[p];
      el.classList.toggle("y-current", !m.done && m.player === p);
      upperRow.cells[p + 1].textContent = tours[p].upper + " / 63";
      bonusRow.cells[p + 1].textContent = tours[p].bonus ? "+35" : "0";
      $("y-t" + p).textContent = tours[p].total;
    }
    rows.forEach(({ tr, name, points }, i) => {
      const available = userChoice && m.sheets[m.player][i] === null;
      name.disabled = !available;
      name.setAttribute("aria-pressed", String(selected === i));
      tr.classList.toggle("y-chosen", selected === i);
      points.forEach((b, p) => {
        const saved = m.sheets[p][i],
          suggestion = p === m.player && saved === null && faces;
        const v = saved ?? (suggestion ? faces[i] : null);
        b.disabled = !(p === m.player && available);
        b.textContent = v === null ? "–" : String(v);
        b.className =
          "y-points" + (suggestion ? " future" : v === null ? " blank" : "");
        b.setAttribute(
          "aria-label",
          m.names[p] +
            " " +
            CATEGORIES[i].label +
            " " +
            (v === null ? "빈 칸" : v + "점"),
        );
      });
    });
    const heldCount = m.held.filter(Boolean).length;
    $("y-held").textContent = heldCount + " / 5 보관";
    handButtons.forEach((b, i) => {
      const isHeld = m.held[i];
      const value =
        m.phase === "rolling" || m.phase === "retry"
          ? isHeld
            ? m.values[i]
            : cup.resolved[i]
          : m.values[i];
      b.innerHTML = faceHtml(value, isHeld);
      b.disabled = !(userChoice && m.rolls < 3);
      b.setAttribute("aria-pressed", String(isHeld));
      b.setAttribute(
        "aria-label",
        i +
          1 +
          "번 주사위" +
          (value ? ", 눈 " + value : "") +
          (isHeld ? ", 보관 중" : ", 보관 안 함"),
      );
    });
    const winner =
      tours[0].total === tours[1].total
        ? "무승부"
        : m.names[tours[0].total > tours[1].total ? 0 : 1] + " 승리";
    $("y-turn").textContent = m.done ? winner : m.names[m.player] + "의 차례";
    const btn = $("y-roll");
    btn.disabled = !m.done && (m.computer || !m.canRoll());
    btn.querySelector("span").textContent = m.done
      ? "다시 경기"
      : m.phase === "rolling"
        ? "던지는 중…"
        : m.phase === "retry"
          ? "다시 던지기"
          : m.rolls
            ? "남은 " + (5 - heldCount) + "개 던지기"
            : "컵 던지기";
    let status;
    if (m.done)
      status =
        m.names[0] +
        " " +
        tours[0].total +
        "점 · " +
        m.names[1] +
        " " +
        tours[1].total +
        "점";
    else if (m.phase === "rolling")
      status = cup.recoveries
        ? "판독되지 않은 주사위만 다시 던집니다."
        : cupPhase === "gather"
          ? "컵에 담아 흔드는 중…"
          : "트레이에서 굴리는 중…";
    else if (m.phase === "retry")
      status = "주사위가 걸리거나 나갔습니다. 같은 투척을 다시 하세요.";
    else if (m.computer)
      status = m.rolls
        ? "컴퓨터가 보관할 눈과 점수를 고릅니다."
        : "컴퓨터가 컵을 준비합니다.";
    else if (!m.rolls) status = (notice ? notice + " · " : "") + "첫 번째 투척";
    else if (m.rolls === 3)
      status = "3회 투척 완료 · 점수표에서 기록할 칸을 고르세요.";
    else if (heldCount === 5)
      status = "모두 보관 중 · 점수를 기록하거나 보관을 해제하세요.";
    else
      status = m.rolls + " / 3회 투척 · 주사위를 보관하거나 점수를 기록하세요.";
    if ($("y-message").textContent !== status)
      $("y-message").textContent = status;
    const record = $("y-record");
    record.disabled = !(userChoice && selected !== null);
    record.textContent = record.disabled
      ? m.done
        ? "경기 종료"
        : "기록할 칸을 선택하세요"
      : CATEGORIES[selected].label + " " + faces[selected] + "점 기록";
    document
      .querySelectorAll("[data-y-mode]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.yMode === m.opponent)),
      );
  }
  function pause() {
    if (animation) cancelAnimationFrame(animation);
    animation = 0;
    clearTimeout(cpuTimer);
    cpuTimer = 0;
    pointer = null;
  }
  function queueCPU() {
    clearTimeout(cpuTimer);
    cpuTimer = 0;
    if (isPaused() || !match.computer || match.phase === "rolling") return;
    cpuTimer = setTimeout(() => {
      cpuTimer = 0;
      if (isPaused() || !match.computer) return;
      if (match.phase !== "choose") {
        roll();
        return;
      }
      const choice = computerChoice(match);
      if (choice.hold) {
        match.held = choice.hold;
        cup.showHeld(choice.hold);
        draw();
        render();
        cpuTimer = setTimeout(() => {
          cpuTimer = 0;
          if (!isPaused() && match.computer) roll();
        }, 400);
      } else record(choice.slot);
    }, 650);
  }
  function frame(now) {
    animation = 0;
    if (isPaused() || match.phase !== "rolling") return;
    carry += Math.min(0.2, (now - lastTime) / 1000);
    lastTime = now;
    let result = null;
    const previous = cup.recoveries;
    while (carry >= DT && !result) {
      result = cup.advance();
      carry -= DT;
    }
    const label = cup.released ? "roll" : "gather";
    if (label !== cupPhase || previous !== cup.recoveries) {
      cupPhase = label;
      render();
    }
    if (result) {
      match.finishRoll(result.faces);
      if (result.faces) cup.showHeld(match.held);
      draw();
      render();
      queueCPU();
      return;
    }
    draw();
    animation = requestAnimationFrame(frame);
  }
  function resume() {
    if (isPaused() || !match) return;
    if (match.phase === "rolling" && !animation) {
      carry = 0;
      lastTime = performance.now();
      animation = requestAnimationFrame(frame);
    } else queueCPU();
  }
  function roll() {
    if (isPaused()) return;
    const ids = match.startRoll();
    if (!ids) return;
    audio.unlock();
    notice = "";
    selected = null;
    cupPhase = "gather";
    cup.begin(ids);
    draw();
    render();
    resume();
  }
  function record(slot) {
    const byHuman = !match.computer;
    const who = match.names[match.player];
    if (!match.record(slot)) return;
    notice =
      who +
      " · " +
      CATEGORIES[slot].label +
      " " +
      match.sheets[(match.turn - 1) % 2][slot] +
      "점";
    selected = null;
    if (!match.done) cup.newHand();
    else {
      cup.cup = null;
      cup.showHeld(Array(5).fill(false));
    }
    draw();
    render();
    queueCPU();
    if (byHuman && window.matchMedia("(max-width:690px)").matches)
      $("y-turn").scrollIntoView({ block: "center" });
  }
  function start(mode) {
    pause();
    selected = null;
    notice = "";
    cupPhase = "";
    match = new YachtMatch(mode);
    buildTable();
    draw();
    render();
  }
  function buildTable() {
    cup = new CupThrow(options, (e) => audio.impact(e));
    stage.configure(options, cup.view);
    stage.view.angle = 0.09;
    stage.view.pitch = 0.93;
    stage.zoom(0.77);
    const color = COLORS.find((c) => c.hex === options.color);
    screen.dataset.material = options.material;
    screen.style.setProperty("--die-color", options.color);
    screen.style.setProperty("--die-ink", color.pip);
    screen.style.setProperty("--die-ring", color.rim);
    screen.style.setProperty(
      "--die-radius",
      { crisp: "2px", soft: "6px", round: "9px" }[options.shape],
    );
    $("y-color-chip").style.backgroundColor = color.hex;
    $("y-dice-style").textContent =
      MATERIALS[options.material].label +
      " · " +
      color.label +
      " · " +
      EDGES[options.shape].label;
  }
  function open() {
    if (active) return;
    const snapshot = yachtOptions({
      ...readStudio(),
      ...linkedDice(location.hash),
    });
    active = true;
    enterStudioPause();
    $("studio-screen").hidden = true;
    screen.hidden = false;
    document.body.classList.add("yacht-open");
    document.title = "Yacht Dice · Perfect Dice";
    if (!stage) stage = new Stage(host);
    stage.resize();
    if (!match) {
      options = snapshot;
      start("cpu");
    } else if (JSON.stringify(snapshot) !== JSON.stringify(options)) {
      options = snapshot;
      buildTable();
      cup.restoreHand(match.values, match.held);
      if (match.phase === "rolling") {
        match.phase = "retry";
        roll();
      } else {
        draw();
        render();
        resume();
      }
    } else {
      draw();
      render();
      resume();
    }
    window.scrollTo(0, 0);
    $("y-heading").focus({ preventScroll: true });
  }
  function hide() {
    if (!active) return;
    pause();
    active = false;
    if (help.open) help.close();
    if (confirm.open) confirm.close();
    screen.hidden = true;
    $("studio-screen").hidden = false;
    document.body.classList.remove("yacht-open");
    document.title = "Perfect Dice · Dice Studio";
    leaveStudioResume();
    window.scrollTo(0, 0);
    $("open-yacht").focus({ preventScroll: true });
  }
  function ask(title, description, button, action) {
    if (confirm.open) return;
    pause();
    confirmAction = action;
    $("yc-title").textContent = title;
    $("yc-description").textContent = description;
    $("yc-ok").textContent = button;
    confirm.showModal();
    $("yc-cancel").focus();
  }
  function fresh(mode) {
    if (match.done || (match.turn === 0 && match.phase === "ready"))
      start(mode);
    else
      ask(
        "새 경기를 시작할까요?",
        "진행 중인 경기의 점수표가 초기화됩니다.",
        "새 경기",
        () => start(mode),
      );
  }
  function resetFromLogo(action) {
    const reset = () => {
      match = null;
      hide();
      if (isYachtRoute(location.hash))
        history.replaceState(null, "", location.href.split("#")[0]);
      action();
    };
    if (match.done || (match.turn === 0 && match.phase === "ready")) reset();
    else
      ask(
        "처음 상태로 돌아갈까요?",
        "현재 경기와 스튜디오 설정이 초기화됩니다.",
        "초기화",
        reset,
      );
  }
  function openHelp() {
    pause();
    help.showModal();
    $("yh-close").focus();
  }
  function userRoll() {
    if (match.done) {
      start(match.opponent);
      return;
    }
    if (!match.computer) roll();
  }
  $("y-score-jump").onclick = () => {
    $("y-score-heading").focus({ preventScroll: true });
    $("y-score-heading").scrollIntoView({ block: "start" });
  };
  $("y-guide").onclick = openHelp;
  $("yh-close").onclick = $("yh-done").onclick = () => help.close();
  help.addEventListener("close", resume);
  $("yc-cancel").onclick = () => {
    confirmAction = null;
    confirm.close();
  };
  $("yc-ok").onclick = () => {
    const action = confirmAction;
    confirmAction = null;
    confirm.close();
    action?.();
  };
  confirm.addEventListener("close", () => {
    confirmAction = null;
    resume();
  });
  $("y-back").onclick = () => {
    location.hash = "studio";
  };
  $("y-new").onclick = () => fresh(match.opponent);
  $("y-roll").onclick = userRoll;
  $("y-record").onclick = () => {
    if (!match.computer && selected !== null) record(selected);
  };
  document.querySelectorAll("[data-y-mode]").forEach((b) => {
    b.onclick = () => {
      if (b.dataset.yMode !== match.opponent) fresh(b.dataset.yMode);
    };
  });
  host.addEventListener("pointerdown", (e) => {
    if (
      e.button !== 0 ||
      isPaused() ||
      match.done ||
      match.computer ||
      match.phase === "rolling"
    )
      return;
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
    host.setPointerCapture(e.pointerId);
  });
  host.addEventListener("pointercancel", () => {
    pointer = null;
  });
  host.addEventListener("pointerup", (e) => {
    if (!pointer || pointer.id !== e.pointerId) return;
    const dist = Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y);
    pointer = null;
    if (dist > 16) {
      userRoll();
      return;
    }
    const i = stage.hit(e.clientX, e.clientY, e.pointerType === "touch");
    if (i !== null && match.phase === "choose") toggle(i);
    else if (match.phase !== "choose") userRoll();
  });
  document.addEventListener("keydown", (e) => {
    if (
      !active ||
      isPaused() ||
      e.repeat ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      match.computer
    )
      return;
    if (/^[1-5]$/.test(e.key)) {
      e.preventDefault();
      toggle(Number(e.key) - 1);
    } else if (
      e.code === "Space" &&
      !e.target.closest("input,textarea,select,button,a")
    ) {
      e.preventDefault();
      userRoll();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (active) {
      if (document.hidden) pause();
      else resume();
    }
  });
  window.addEventListener("hashchange", () => {
    if (isYachtRoute(location.hash)) open();
    else hide();
  });
  return {
    get active() {
      return active;
    },
    open,
    openHelp,
    resetFromLogo,
    forget: () => {
      match = null;
    },
  };
}
