// Keep the same canvas, camera and physics world when the viewport changes.
export function setupFullscreen(view, button, clearGesture) {
  const doc = view.ownerDocument;
  const page = doc.defaultView;
  let mode = "normal";
  let busy = false;
  let scrollY = 0;
  const nativeElement = () =>
    doc.fullscreenElement || doc.webkitFullscreenElement;

  function display(next) {
    if (next === mode) return;
    if (mode === "normal") {
      scrollY = page.scrollY;
      clearGesture();
    }
    mode = next;
    const expanded = mode !== "normal";
    view.classList.toggle("expanded", expanded);
    doc.documentElement.classList.toggle("table-expanded", expanded);
    const label = expanded ? "전체 화면 닫기" : "전체 화면 열기";
    button.setAttribute("aria-pressed", String(expanded));
    button.setAttribute("aria-label", label);
    button.title = label;
    button
      .querySelector("use")
      .setAttribute("href", expanded ? "#i-collapse" : "#i-expand");
    button.focus({ preventScroll: true });
    if (!expanded) page.scrollTo(0, scrollY);
  }
  function changed() {
    if (nativeElement() === view) display("native");
    else if (mode === "native") display("normal");
  }
  button.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    try {
      if (mode === "viewport") display("normal");
      else if (mode === "native") {
        await (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
        changed();
      } else {
        const request = view.requestFullscreen || view.webkitRequestFullscreen;
        if (request) {
          try {
            await request.call(view);
          } catch {
            /* Embedded and mobile browsers can decline. */
          }
        }
        display(nativeElement() === view ? "native" : "viewport");
      }
    } finally {
      busy = false;
    }
  });
  doc.addEventListener("fullscreenchange", changed);
  doc.addEventListener("webkitfullscreenchange", changed);
  doc.addEventListener("keydown", (e) => {
    if (mode === "viewport" && e.key === "Escape") {
      e.preventDefault();
      display("normal");
    }
  });
}
