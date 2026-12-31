// Selecting text in a terminal with a finger: hold to take the word under it, keep dragging for more, then move either
// end by its handle. xterm.js selects with a mouse only. A swipe still scrolls and a tap still clicks (term.ts).
import type { Terminal } from "@xterm/xterm";

/** A cell: `x` from 0, `y` the line in the whole buffer, scrollback included. */
export type Cell = { x: number; y: number };
export type Range = { a: Cell; b: Cell };

/** How long a finger rests before it selects. Under the 500 ms a browser waits for its own long press. */
export const HOLD_MS = 400;

const before = (p: Cell, q: Cell) => p.y < q.y || (p.y === q.y && p.x < q.x);

/** The word at `x` of a line's cells (first and last cell), null on a blank. A wide character's second cell is "". */
export function wordAt(cells: string[], x: number): [number, number] | null {
  const blank = (i: number) => i < 0 || i >= cells.length || /^[\s\u2500-\u257f]$/.test(cells[i]);
  if (blank(x)) return null;
  let a = x,
    b = x;
  while (!blank(a - 1)) a--;
  while (!blank(b + 1)) b++;
  return [a, b];
}
/** The range from the first word to the cell the finger is on, whichever way it went. */
export const reach = (from: Range, to: Cell): Range => ({
  a: before(to, from.a) ? to : from.a,
  b: before(from.b, to) ? to : from.b,
});
/** What xterm's select() takes. */
export const spanOf = ({ a, b }: Range, cols: number) => ({
  col: a.x,
  row: a.y,
  length: (b.y - a.y) * cols + b.x - a.x + 1,
});

let kept = "";
/** The text last copied from a terminal here: Paste falls back on it where the browser will not let the clipboard be read. */
export const lastCopied = () => kept;
/** Copies inside a tap. A page opened over plain http has no clipboard API, so the older way is tried there. */
export async function copyText(text: string): Promise<boolean> {
  kept = text;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* the older way */
    }
  }
  const was = document.activeElement as HTMLElement | null,
    t = document.createElement("textarea");
  t.value = text;
  t.readOnly = true; // no soft keyboard
  t.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
  document.body.append(t);
  t.select();
  t.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    /* said by the caller */
  }
  t.remove();
  was?.focus({ preventScroll: true });
  return ok;
}

export function touchSelect(
  term: Terminal,
  el: HTMLElement,
  opts: { paste: () => void; note: (s: string) => void; signal: AbortSignal },
) {
  let hold: ReturnType<typeof setTimeout> | undefined,
    edge: ReturnType<typeof setInterval> | undefined,
    from: Range | null = null, // what the drag grows from; set while a finger is selecting
    range: Range | null = null,
    setting = false,
    picked = "", // the text as it was when picked: an agent at work goes on redrawing under it
    finger = { x: 0, y: 0 };
  const screen = () => (el.querySelector<HTMLElement>(".xterm-screen") ?? el).getBoundingClientRect();
  const at = (x: number, y: number): Cell => {
    const r = screen(),
      n = (v: number, size: number, of: number) => Math.min(of - 1, Math.max(0, Math.floor(v / (size / of))));
    return {
      x: n(x - r.left, r.width, term.cols),
      y: n(y - r.top, r.height, term.rows) + term.buffer.active.viewportY,
    };
  };
  const menu = document.createElement("div");
  menu.className = "termsel";
  menu.hidden = true;
  menu.setAttribute("role", "toolbar");
  menu.setAttribute("aria-label", "Selected text");
  const button = (label: string, fn: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.addEventListener("pointerdown", (e) => e.preventDefault()); // the keyboard and the cursor stay as they are
    b.addEventListener("click", fn);
    menu.append(b);
    return b;
  };
  const copy = button("Copy", () => {
    const text = picked;
    clear();
    if (text)
      void copyText(text).then((ok) =>
        opts.note(ok ? "Copied" : "Copied for this page only: the browser blocked the clipboard"),
      );
  });
  button("Paste", () => {
    clear();
    opts.paste();
  });
  const handles = (["a", "b"] as const).map((end) => {
    const h = document.createElement("div");
    h.className = `termgrip ${end}`;
    h.hidden = true;
    h.setAttribute("aria-hidden", "true");
    h.addEventListener(
      "touchstart",
      (e) => {
        if (!range) return;
        e.preventDefault();
        e.stopPropagation();
        const other = end === "a" ? range.b : range.a;
        from = { a: other, b: other };
        menu.hidden = true;
      },
      { passive: false },
    );
    // The handle hangs under its line, so the finger is read a little above where it is.
    h.addEventListener(
      "touchmove",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        drag(e.touches[0].clientX, e.touches[0].clientY - 24);
      },
      { passive: false },
    );
    for (const type of ["touchend", "touchcancel"])
      h.addEventListener(type, (e) => {
        e.preventDefault();
        e.stopPropagation();
        drop();
      });
    return h;
  });
  el.append(...handles, menu);

  const place = () => {
    const box = el.getBoundingClientRect(),
      r = screen(),
      w = r.width / term.cols,
      ch = r.height / term.rows,
      top = (c: Cell) => r.top - box.top + (c.y - term.buffer.active.viewportY) * ch,
      left = (x: number) => r.left - box.left + x * w;
    handles.forEach((h, i) => {
      const c = range && (i ? range.b : range.a),
        y = c ? top(c) + ch : -1;
      h.hidden = !c || !term.hasSelection() || y < ch / 2 || y > r.height + ch / 2;
      if (c) h.style.transform = `translate(${left(c.x + i)}px,${y}px)`;
    });
    if (menu.hidden) return;
    const a = range?.a ?? at(finger.x, finger.y),
      b = range?.b ?? a,
      above = top(a) - menu.offsetHeight - 8,
      below = top(b) + ch + 36,
      // Above the text, else under it, else over it.
      y = above >= 4 ? above : below + menu.offsetHeight <= box.height - 4 ? below : box.height / 2,
      mid = a.y === b.y ? left((a.x + b.x + 1) / 2) : box.width / 2;
    menu.style.transform = `translate(${Math.max(8, Math.min(box.width - menu.offsetWidth - 8, mid - menu.offsetWidth / 2))}px,${y}px)`;
  };
  const show = (r: Range) => {
    mark(r);
    picked = term.getSelection();
  };
  const mark = (r: Range) => {
    range = r;
    const s = spanOf(r, term.cols);
    setting = true;
    term.select(s.col, s.row, s.length);
    setting = false;
    place();
  };
  const clear = () => {
    range = null;
    from = null;
    menu.hidden = true;
    term.clearSelection();
    place();
  };
  const drag = (x: number, y: number) => {
    if (!from) return;
    finger = { x, y };
    show(reach(from, at(x, y)));
    // Held at the top or bottom edge, the text goes on scrolling.
    const r = screen(),
      way = y < r.top + 16 ? -1 : y > r.bottom - 16 ? 1 : 0;
    if (!way) {
      clearInterval(edge);
      edge = undefined;
    } else
      edge ??= setInterval(() => {
        if (!from) return;
        term.scrollLines(finger.y < screen().top + 16 ? -1 : 1);
        show(reach(from, at(finger.x, finger.y)));
      }, 80);
  };
  const drop = () => {
    clearInterval(edge);
    edge = undefined;
    from = null;
    copy.hidden = !range;
    menu.hidden = false;
    place();
  };
  // Old lines falling out of a full scrollback move the text up: the range follows xterm's own.
  const follow = () => {
    const now = range && term.getSelectionPosition();
    const by = now && now.start.x === range!.a.x ? now.start.y - range!.a.y : 0;
    if (by) for (const c of new Set([range!.a, range!.b, ...(from ? [from.a, from.b] : [])])) c.y += by;
    place();
  };
  const watch = [
    term.onRender(follow),
    // xterm drops the selection each time a program asks for the mouse again, which some do with every redraw: put back.
    term.onSelectionChange(() => {
      if (!setting && range && !term.hasSelection()) queueMicrotask(() => range && !term.hasSelection() && mark(range));
    }),
    // Other text now, or other lines: nothing left to mark.
    term.buffer.onBufferChange(() => clear()),
    term.onResize(() => clear()),
  ];
  for (const type of ["keydown", "input", "paste"])
    term.textarea?.addEventListener(type, () => (range || !menu.hidden) && clear(), {
      capture: true,
      signal: opts.signal,
    });
  // The browser's own long-press menu would cover ours.
  el.addEventListener("contextmenu", (e) => e.preventDefault(), { capture: true, signal: opts.signal });
  let held = false;
  return {
    /** `held`: called when the finger has rested long enough, so the tap it began as is forgotten. */
    start(e: TouchEvent, onHeld: () => void) {
      clearTimeout(hold);
      held = false;
      const t = e.touches[0];
      if (e.touches.length !== 1 || !(e.target instanceof Element) || !e.target.closest(".xterm")) return;
      finger = { x: t.clientX, y: t.clientY };
      hold = setTimeout(() => {
        held = true;
        onHeld();
        navigator.vibrate?.(10);
        const c = at(finger.x, finger.y),
          line = term.buffer.active.getLine(c.y),
          word = wordAt(
            Array.from({ length: term.cols }, (_, i) => {
              const cell = line?.getCell(i);
              return cell?.getWidth() === 0 ? "" : cell?.getChars() || " ";
            }),
            c.x,
          );
        clear();
        from = { a: { x: word?.[0] ?? c.x, y: c.y }, b: { x: word?.[1] ?? c.x, y: c.y } };
        if (word) show(from);
      }, HOLD_MS);
    },
    /** True when the move belongs to a selection, not to a scroll. */
    move(e: TouchEvent) {
      const t = e.touches[0];
      if (!held) {
        if (Math.hypot(t.clientX - finger.x, t.clientY - finger.y) > 10) clearTimeout(hold);
        return false;
      }
      e.preventDefault();
      e.stopPropagation();
      if (range || Math.hypot(t.clientX - finger.x, t.clientY - finger.y) > 10) drag(t.clientX, t.clientY);
      return true;
    },
    /** True when this touch was used here: it selected, or it only closed the menu. */
    end(e: TouchEvent) {
      clearTimeout(hold);
      const used = held;
      held = false;
      if (used) drop();
      else if (
        !menu.hidden &&
        e.target instanceof Element &&
        e.target.closest(".xterm") &&
        Math.hypot(e.changedTouches[0].clientX - finger.x, e.changedTouches[0].clientY - finger.y) <= 10
      )
        clear();
      else return false;
      e.stopPropagation(); // nor a page swipe or a tap of the page's own
      if (e.cancelable) e.preventDefault(); // no click follows, which would drop the selection
      return true;
    },
    stop() {
      clearTimeout(hold);
      clearInterval(edge);
      watch.forEach((w) => w.dispose());
      menu.remove();
      handles.forEach((h) => h.remove());
    },
  };
}
