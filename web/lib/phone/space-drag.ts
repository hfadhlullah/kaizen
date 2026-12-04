// The phone's "hold Space and slide": a board-drawn Space key that a quick tap types a space with, and a press then slide
// turns into cursor steps (the Terminal key bar and message box, the Editor's phone key row). The phone's own keyboard does
// this in a real text field, but a page cannot read its Space key, so the gesture lives on a key the board draws.
// The maths is pure (space-drag.test.ts); `bindSpaceDrag` wires it to the key with pointer events. The key carries
// touch-action: none, so the browser never starts a scroll that would cancel the pointer stream.
export type CaretDir = "left" | "right" | "up" | "down";
export const DEAD = 6; // a finger drifts a few pixels in a tap; past this it is a slide, and no space is typed
export const STEP_X = 14; // about one character a step
export const STEP_Y = 28; // a line takes a longer pull, so a sideways slide does not wander up and down

// Whole steps between where the last step landed (`from`) and the finger (`to`), and where the last of them lands.
export const steps = (from: number, to: number, size: number) => {
  const n = Math.trunc((to - from) / size);
  return { n, at: from + n * size };
};
// A slide starts once the finger left the dead zone around where it went down.
export const sliding = (dx: number, dy: number) => Math.hypot(dx, dy) > DEAD;
// The steps one move makes, horizontal first, and the new anchors.
export function stepsFor(ax: number, ay: number, x: number, y: number) {
  const h = steps(ax, x, STEP_X),
    v = steps(ay, y, STEP_Y),
    dirs: CaretDir[] = [];
  for (let i = 0; i < Math.abs(h.n); i++) dirs.push(h.n > 0 ? "right" : "left");
  for (let i = 0; i < Math.abs(v.n); i++) dirs.push(v.n > 0 ? "down" : "up");
  return { dirs, ax: h.at, ay: v.at };
}

export function bindSpaceDrag(el: HTMLElement, o: { onStep(dir: CaretDir): void; onTap(): void }) {
  let id: number | null = null,
    x0 = 0,
    y0 = 0,
    ax = 0,
    ay = 0,
    slid = false;
  el.style.touchAction = "none";
  const down = (e: PointerEvent) => {
    e.preventDefault(); // keeps focus (and the soft keyboard) where it is
    if (id !== null || e.button > 0) return;
    id = e.pointerId;
    x0 = ax = e.clientX;
    y0 = ay = e.clientY;
    slid = false;
    el.setPointerCapture?.(id);
    el.classList.add("on");
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    e.preventDefault();
    if (!slid) {
      if (!sliding(e.clientX - x0, e.clientY - y0)) return;
      slid = true;
      ax = e.clientX;
      ay = e.clientY;
      navigator.vibrate?.(5);
      return;
    }
    const s = stepsFor(ax, ay, e.clientX, e.clientY);
    ax = s.ax;
    ay = s.ay;
    for (const d of s.dirs) o.onStep(d);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = null;
    el.classList.remove("on");
    if (e.type === "pointerup" && !slid) o.onTap();
  };
  // the click a tap still makes is the key's, not a second space
  const click = (e: MouseEvent) => (e.preventDefault(), e.stopImmediatePropagation());
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("click", click, true);
  return () => {
    el.removeEventListener("pointerdown", down);
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    el.removeEventListener("click", click, true);
  };
}
