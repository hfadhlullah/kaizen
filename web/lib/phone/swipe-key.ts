// A key with two faces, swiped sideways (either way) to change which one a tap presses: the phone terminal's big mic / Enter
// key. The faces follow the finger. The key carries touch-action: none, so the browser starts no scroll of its own.
import { DEAD } from "./space-drag.ts";
export const FLIP = 22; // a third of the key: shorter than this it springs back

// What letting go at (dx, dy) means: a tap presses the key, a sideways swipe changes it, anything else does nothing.
export const gesture = (dx: number, dy: number): "tap" | "flip" | "none" =>
  Math.hypot(dx, dy) <= DEAD ? "tap" : Math.abs(dx) >= FLIP && Math.abs(dx) > Math.abs(dy) ? "flip" : "none";

// `faces`: [first, second]. `onFlip` is told which one a swipe left showing; `show` sets it without a swipe.
export function bindSwipeKey(el: HTMLElement, faces: [HTMLElement, HTMLElement], onFlip: (second: boolean) => void) {
  let id: number | null = null,
    x0 = 0,
    y0 = 0,
    far = 0, // the furthest the finger went: a swipe that comes back is not a tap
    second = false,
    swiped = false;
  const place = (dx: number, move: boolean) => {
    const [now, next] = second ? [faces[1], faces[0]] : faces;
    for (const f of faces) f.style.transition = move ? "none" : "";
    now.style.transform = `translateX(${dx}px)`;
    next.style.transform = `translateX(calc(${dx}px ${dx < 0 ? "+" : "-"} 100%))`;
    next.style.visibility = dx ? "visible" : "hidden";
    now.style.visibility = "visible";
  };
  const show = (on: boolean) => {
    second = on;
    place(0, false);
  };
  el.style.touchAction = "none";
  el.addEventListener("pointerdown", (e) => {
    if (id !== null || e.button > 0) return;
    id = e.pointerId;
    x0 = e.clientX;
    y0 = e.clientY;
    far = 0;
    swiped = false;
    el.setPointerCapture?.(id);
  });
  el.addEventListener("pointermove", (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0;
    far = Math.max(far, Math.hypot(dx, e.clientY - y0));
    if (far > DEAD) place(dx, true);
  });
  const up = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = null;
    swiped = far > DEAD;
    if (e.type === "pointerup" && gesture(e.clientX - x0, e.clientY - y0) === "flip") {
      show(!second);
      navigator.vibrate?.(5);
      onFlip(second);
    } else place(0, false);
  };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  // The click that can follow a swipe is not a press.
  el.addEventListener(
    "click",
    (e) => {
      if (!swiped) return;
      swiped = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
  show(false);
  return show;
}
