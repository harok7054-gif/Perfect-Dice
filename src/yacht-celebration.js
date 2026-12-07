const colors = ["#ffd779", "#ff956f", "#8cedda", "#fe95b5", "#fff1ba"];
const bursts = [
  [20, 35, 0], [76, 26, 0.2], [53, 19, 0.6],
  [12, 66, 1.05], [87, 59, 1.3], [67, 75, 1.65],
  [31, 20, 2.1], [80, 40, 2.45], [22, 57, 2.85], [57, 26, 3.15],
];

function fireworks(layer, finale) {
  const particles = document.createDocumentFragment();
  const shows = finale ? bursts : bursts.slice(0, 6);
  shows.forEach(([x, y, delay], i) => {
    const burst = document.createElement("div");
    burst.className = "y-burst";
    burst.style.left = x + "%";
    burst.style.top = y + "%";
    burst.style.setProperty("--delay", delay + "s");
    for (let ray = 0; ray < 30; ray++) {
      const spark = document.createElement("i");
      const angle = (ray / 30) * Math.PI * 2 + i * 0.41;
      const radius = ray % 2 ? 10 : 17;
      spark.style.setProperty("--dx", Math.cos(angle) * radius + "vmin");
      spark.style.setProperty("--dy", Math.sin(angle) * radius + "vmin");
      spark.style.setProperty("--angle", angle + "rad");
      spark.style.color = colors[(i + ray % 3) % colors.length];
      burst.append(spark);
    }
    particles.append(burst);
  });
  if (finale) {
    for (let i = 0; i < 48; i++) {
      const ribbon = document.createElement("i");
      ribbon.className = "y-confetti";
      ribbon.style.left = ((i * 31) % 101) + "%";
      ribbon.style.background = colors[i % colors.length];
      ribbon.style.setProperty("--drift", ((i % 9) - 4) * 3 + "vw");
      ribbon.style.setProperty("--delay", ((i * 7) % 24) * 0.095 + "s");
      particles.append(ribbon);
    }
  }
  layer.replaceChildren(particles);
}

export function createYachtCelebration(root, announcement, audio) {
  const layer = root.querySelector(".y-pyro");
  const title = root.querySelector(".y-party-title");
  const detail = root.querySelector(".y-party-detail");
  let endTimer = 0, nextTimer = 0;
  function clear() {
    clearTimeout(endTimer);
    clearTimeout(nextTimer);
    root.hidden = true;
    delete root.dataset.kind;
    layer.replaceChildren();
    announcement.textContent = "";
  }
  function show(kind, headline, caption) {
    clear();
    root.dataset.kind = kind;
    title.textContent = headline;
    detail.textContent = caption;
    const finale = kind !== "yacht";
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      fireworks(layer, finale);
    root.hidden = false;
    announcement.textContent = headline + " " + caption;
    audio.fanfare(kind);
    endTimer = setTimeout(clear, finale ? 5200 : 2900);
  }
  return {
    clear,
    yacht(player, face) {
      show("yacht", "YACHT!!", player + " · 다섯 주사위 모두 " + face + "눈");
    },
    finish(names, scores) {
      const tied = scores[0] === scores[1];
      const winner = names[scores[0] > scores[1] ? 0 : 1];
      const headline = tied ? "무승부!" : winner === "나" ? "나의 승리!" : winner + " 우승!";
      const summary = names.map((name, i) => name + " " + scores[i] + "점").join("  ·  ");
      const reveal = () => show(tied ? "draw" : "win", headline, summary);
      if (root.dataset.kind === "yacht") {
        clearTimeout(endTimer);
        nextTimer = setTimeout(reveal, 1050);
      } else reveal();
    },
  };
}
