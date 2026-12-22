import { flushSync } from "react-dom";
import { useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { atRightEdge, clampPlace, isDrag, readPlace, type Place } from "./home-window.ts";

// A floating thing the pointer drags anywhere in the window: its spot is kept per browser under `key` and read back
// clamped at `w` px wide. A press that moved 4 px or more is a drag, and `wasDrag()` says so once, to skip the click
// that follows it. Pointer events, so a finger and a mouse drag it the same way.
export function useFloatDrag(
  el: RefObject<HTMLElement | null>,
  key: string,
  w: number,
  skip: (e: ReactPointerEvent) => boolean,
  // The right edge as a drop target: dragged there the thing goes past the edge, `over` says when letting go would drop it in,
  // and `drop` is that. It then goes back to where it was.
  // `leave` is called as a drag starts: true when the thing stood docked there and now floats, at another size.
  edge?: { over: (hit: boolean) => void; drop: () => void; leave: () => boolean },
) {
  const [at, setAt] = useState<Place | null>(() => {
    const p = readPlace(localStorageGet(key));
    return p && clampPlace(p, w, innerWidth, innerHeight);
  });
  const dragged = useRef(false);
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button || skip(e) || !el.current) return;
    let r = el.current.getBoundingClientRect(),
      dx = e.clientX - r.left;
    const dy = e.clientY - r.top;
    let last: Place | null = null;
    dragged.current = false;
    // Held down: the whole page shows the grabbing hand (html.grabbing, board.css), wherever the pointer strays.
    document.documentElement.classList.add("grabbing");
    const was = at;
    let hit = false;
    const move = (m: PointerEvent) => {
      if (!dragged.current && !isDrag(m.clientX - e.clientX, m.clientY - e.clientY)) return;
      if (!dragged.current) {
        dragged.current = true;
        // The pointer keeps its place along the header, however wide the window is now.
        const part = dx / r.width;
        if (edge && flushSync(edge.leave)) {
          r = el.current!.getBoundingClientRect();
          dx = part * r.width;
        }
      }
      const to = { x: m.clientX - dx, y: m.clientY - dy };
      last = clampPlace(to, r.width, innerWidth, innerHeight);
      setAt(edge ? clampPlace(to, 80, innerWidth, innerHeight) : last);
      hit = !!edge && atRightEdge(m.clientX, to.x + r.width, innerWidth);
      edge?.over(hit);
    };
    const up = (u: PointerEvent) => {
      document.documentElement.classList.remove("grabbing");
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      edge?.over(false);
      if (hit && u.type === "pointerup") {
        setAt(was);
        return edge!.drop();
      }
      if (last) setAt(last);
      if (last)
        try {
          localStorage.setItem(key, JSON.stringify(last));
        } catch {
          /* the spot lasts this page only */
        }
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  };
  const wasDrag = () => {
    const d = dragged.current;
    dragged.current = false;
    return d;
  };
  return { at, onPointerDown, wasDrag };
}
const localStorageGet = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
