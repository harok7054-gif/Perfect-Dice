import { COLORS, EDGES, MATERIALS, DT } from "./config.js";
import { rackSlot, YACHT_RACK } from "./yacht-geometry.js";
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
  isYacht,
  scoreHand,
  totals,
} from "./yacht-rules.js";

import { createYachtCelebration } from "./yacht-celebration.js";

const $ = (id) => document.getElementById(id);
const scoreLabels = {
  empty: "빈 칸",
  recorded: "기록 완료",
  forecast: "예상",
  available: "선택 가능, 예상",
  selected: "선택 중, 예상",
};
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
    rackAnimation = 0,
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
  const celebration = createYachtCelebration($("y-party"), $("y-party-announcement"), audio);
  const rollPips = Array.from($("y-roll-pips").children);
  const isPaused = () =>
    !active || document.hidden || help.open || confirm.open;
  const handButtons = Array.from({ length: 5 }, (_, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "y-slot";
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
    points.forEach((b) => {
      const chip = document.createElement("span");
      chip.className = "y-score-chip";
      b.append(chip);
      b.onclick = () => select(i);
    });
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
  function stopRackMotion() {
    cancelAnimationFrame(rackAnimation);
    rackAnimation = 0;
  }
  function placeHeld(held) {
    const origins = (stage.bodies ?? cup.view).map((v) => ({
      p: v.position.clone(),
      q: v.quaternion.clone(),
      racked: v.racked,
    }));
    stopRackMotion();
    cup.showHeld(held);
    const moving = origins.map(
      (v, i) => v.p.distanceSquared(cup.view[i].position) > 0.00001,
    );
    if (
      !moving.some(Boolean) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      draw();
      return;
    }
    const views = cup.view.map((v) => ({
      ...v,
      position: v.position.clone(),
      quaternion: v.quaternion.clone(),
    }));
    const start = performance.now();
    const lift = (now) => {
      const u = Math.min(1, (now - start) / 195),
        t = u * u * (3 - 2 * u);
      if (u >= 1) {
        rackAnimation = 0;
        draw();
        return;
      }
      moving.forEach((moves, i) => {
        if (!moves) return;
        const v = views[i],
          end = cup.view[i],
          begin = origins[i];
        begin.p.lerp(end.position, t, v.position);
        v.position.y += 0.42 * Math.sin(Math.PI * t);
        begin.q.slerp(end.quaternion, t, v.quaternion);
        v.racked = t < 0.2 ? begin.racked : t > 0.85 && end.racked;
      });
      stage.sync(views, null);
      rackAnimation = requestAnimationFrame(lift);
    };
    rackAnimation = requestAnimationFrame(lift);
  }
  function toggle(i) {
    if (active && !match.computer && match.toggle(i)) {
      placeHeld(match.held);
      render();
    }
  }
  function alignSlots() {
    if (!active || !stage || !options) return;
    handButtons.forEach((b, i) => {
      const p = rackSlot(i);
      const y = p.y + options.side * 0.55;
      const [x, z] = stage.projectToHost(p.x, y, p.z);
      const [edge] = stage.projectToHost(p.x + YACHT_RACK.width / 2, y, p.z);
      const [, front] = stage.projectToHost(p.x, y, p.z + YACHT_RACK.depth / 2);
      b.style.left = x * 100 + "%";
      b.style.top = z * 100 + "%";
      b.style.width = Math.abs(edge - x) * 200 + "%";
      b.style.height = Math.abs(front - z) * 200 + "%";
    });
  }
  new ResizeObserver(() => {
    if (active) requestAnimationFrame(alignSlots);
  }).observe(host);
  function render() {
    const m = match,
      userChoice = m.phase === "choose" && !m.computer;
    $("y-round").textContent = m.round;
    const remaining = m.rollsLeft;
    const chance = m.chanceDie >= 0;
    const countText = remaining + "회";
    if ($("y-left").textContent !== countText) $("y-left").textContent = countText;
    rollPips.forEach((pip, i) => pip.classList.toggle("is-left", i < remaining));
    const extra = $("y-extra-throw");
    extra.hidden = !(chance || m.chanceInProgress);
    const extraText = m.chanceInProgress && m.phase === "rolling" ? "찬스 투척 중" : "찬스 +1회";
    if (extra.textContent !== extraText) extra.textContent = extraText;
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
      const chosen = available && selected === i;
      name.disabled = !available;
      name.setAttribute("aria-pressed", String(chosen));
      tr.classList.toggle("y-chosen", chosen);
      points.forEach((b, p) => {
        const saved = m.sheets[p][i];
        const canPick = p === m.player && available;
        const estimate = p === m.player && faces ? faces[i] : null;
        const value = saved ?? estimate;
        let state = saved === null ? "empty" : "recorded";
        if (canPick) state = chosen ? "selected" : "available";
        else if (saved === null && estimate !== null) state = "forecast";

        const chip = b.firstElementChild;
        chip.dataset.state = state;
        chip.textContent = value === null ? "–" : String(value);
        b.disabled = !canPick;
        if (canPick) b.setAttribute("aria-pressed", String(chosen));
        else b.removeAttribute("aria-pressed");
        b.setAttribute(
          "aria-label",
          `${m.names[p]} ${CATEGORIES[i].label}, ${scoreLabels[state]}` +
            (value === null ? "" : ` ${value}점`),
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
      b.title =
        String(i + 1) +
        "번" +
        (value ? " · " + value + "눈" : "") +
        (isHeld ? " · 보관 해제" : " · 보관");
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
    btn.disabled = !m.done && (m.computer || !(m.canRoll() || chance));
    let label = "컵 흔들어 던지기";
    if (m.done) label = "다시 경기";
    else if (m.phase === "rolling")
      label = m.chanceInProgress ? "요트 찬스 투척 중…" : "던지는 중…";
    else if (m.phase === "retry") label = "다시 던지기";
    else if (chance) label = "요트 찬스 · 한 알 더 던지기";
    else if (remaining === 0) label = "투척 완료";
    else if (m.rolls) label = "남은 " + (5 - heldCount) + "개 던지기";
    btn.querySelector("span").textContent = label;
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
      status = ({
        loading: "남은 주사위를 컵에 담고 있습니다.",
        shaking: "컵 안에서 주사위가 섞이고 있습니다.",
        pouring: "컵을 기울여 주사위를 쏟습니다.",
        settling: "주사위가 멈추기를 기다리는 중입니다.",
        separating: "겹치거나 벽에 걸친 주사위를 빈 펠트로 옮깁니다.",
      }[cupPhase] ?? "컵을 준비합니다.");
    else if (m.phase === "retry")
      status = "주사위가 기대어 멈췄습니다. 같은 투척을 다시 하세요.";
    else if (m.computer)
      status = m.rolls
        ? "컴퓨터가 보관할 눈과 점수를 고릅니다."
        : "컴퓨터가 컵을 준비합니다.";
    else if (!m.rolls)
      status =
        (notice ? notice + " · " : "") + "컵을 눌러 첫 투척을 시작하세요.";
    else if (chance)
      status = "같은 눈 네 개! 요트 찬스로 한 알 더 던지거나 지금 점수를 기록하세요.";
    else if (m.rolls === 3)
      status = "3회 투척 완료 · 점수표에서 기록할 칸을 고르세요.";
    else if (heldCount === 5)
      status = "모두 보관 중 · 점수를 기록하거나 보관을 해제하세요.";
    else status = "주사위를 눌러 보관하거나 점수 칸을 고르세요.";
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
    celebration.clear();
    stopRackMotion();
    audio.pauseEffects();
    if (animation) cancelAnimationFrame(animation);
    animation = 0;
    clearTimeout(cpuTimer);
    cpuTimer = 0;
    pointer = null;
  }
  function queueCPU(delay = 650) {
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
      if (choice.chance) roll(true);
      else if (choice.hold) {
        match.held = choice.hold;
        placeHeld(choice.hold);
        render();
        cpuTimer = setTimeout(() => {
          cpuTimer = 0;
          if (!isPaused() && match.computer) roll();
        }, 400);
      } else record(choice.slot);
    }, delay);
  }
  function frame(now) {
    animation = 0;
    if (isPaused() || match.phase !== "rolling") return;
    carry += Math.min(0.2, (now - lastTime) / 1000);
    lastTime = now;
    let result = null;
    while (carry >= DT && !result) {
      result = cup.advance();
      carry -= DT;
    }
    const label = cup.phase;
    audio.roll(result ? null : cup.rollingSound());
    if (label !== cupPhase) {
      cupPhase = label;
      render();
    }
    if (result) {
      const accepted = match.finishRoll(result.faces);
      if (accepted) cup.showHeld(match.held);
      const yacht = accepted && isYacht(match.values);
      if (yacht) celebration.yacht(match.names[match.player], match.values[0]);
      draw();
      render();
      queueCPU(yacht ? 2900 : 650);
      return;
    }
    draw();
    animation = requestAnimationFrame(frame);
  }
  function resume() {
    if (isPaused() || !match) return;
    if (match.phase !== "rolling") draw();
    if (match.phase === "rolling" && !animation) {
      carry = 0;
      lastTime = performance.now();
      animation = requestAnimationFrame(frame);
    } else queueCPU();
  }
  function roll(useChance = false) {
    if (isPaused()) return;
    const ids = match.startRoll(useChance);
    if (!ids) return;
    stopRackMotion();
    audio.unlock();
    notice = "";
    selected = null;
    if (useChance) cup.showHeld(match.held);
    cup.begin(ids);
    cupPhase = cup.phase;
    draw();
    render();
    resume();
  }
  function record(slot) {
    const byHuman = !match.computer;
    const who = match.names[match.player];
    if (!match.record(slot)) return;
    stopRackMotion();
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
    if (match.done) celebration.finish(match.names, match.sheets.map((sheet) => totals(sheet).total));
    else queueCPU();
    if (byHuman && window.matchMedia("(max-width:690px)").matches)
      $("y-turn").scrollIntoView({ block: "start" });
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
    stage.resize();
    alignSlots();
    const color = COLORS.find((c) => c.hex === options.color);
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
    alignSlots();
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
  function userRoll(useChance = false) {
    if (match.done) {
      start(match.opponent);
      return;
    }
    if (!match.computer) roll(useChance);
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
  $("y-roll").onclick = () => userRoll(match.chanceDie >= 0);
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
      e.target.closest("button") ||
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
