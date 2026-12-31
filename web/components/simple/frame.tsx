// The frame around every page. On a computer a side menu that folds (Ctrl+B) and a Tasks pane with an edge to drag; on a
// phone the page slides aside for the menu, a task pushes in from the right, and a swipe
// from an edge opens what is in that corner: the menu on the left, the page's own button on the right.
import { useEffect, useRef, useState, type FocusEvent, type ReactNode, type TouchEvent } from "react";
import { IconButton } from "@components/shared";
import { AgentMark } from "@components/task";
import { cn } from "@lib/core";
import {
  getSimple,
  goHome,
  goTab,
  isIn,
  needsYou,
  setSimple,
  showOpen,
  useSimple,
  useView,
  type Item,
} from "@lib/simple";
import { Icon, Popover, PopoverContent, PopoverTrigger, Spinner } from "@web/ui";
import { calm, Count, Mark, row, useNarrow } from "./parts.tsx";
import { Side } from "./side.tsx";

/** What kaizen is doing right now, always at the top of the chat; a press lists it. */
export function Now({ project = "", onOpen }: { project?: string; onOpen: (i: Item) => void }) {
  const { items: all, ready } = useView(),
    items = all.filter((i) => i.task && isIn(i, project)),
    pending = useSimple((s) => s.pending),
    [open, setOpen] = useState(false),
    w = items.filter((i) => i.state === "working"),
    wait = items.filter((i) => needsYou(i) && !pending[i.key]).sort((a, b) => b.at - a.at),
    n = wait.length,
    groups = (
      [
        ["Waiting for you", wait],
        ["Working now", w],
      ] as const
    ).filter(([, l]) => l.length);
  if (!ready || !items.length) return null;
  const go = (i: Item) => (i.session ? showOpen(i.session) : onOpen(i)),
    pill = (
      <button
        type="button"
        className="press chrome flex h-8 items-center gap-2 rounded-full border border-border bg-card px-3.5 text-[13px] font-medium shadow-sm max-[640px]:h-11 max-[640px]:text-[15px]"
      >
        {w.length ? <Spinner className="size-3.5" /> : <span className="size-2 rounded-full bg-foreground" />}
        <span className="whitespace-nowrap tabular-nums">
          {w.length ? `Working on ${w.length} ${w.length > 1 ? "tasks" : "task"}` : n ? "Waiting for you" : "All done"}
        </span>
        <Count n={n} />
        <Icon
          name="chev"
          className={cn("size-3.5 text-muted-foreground transition-transform duration-150", open && "rotate-180")}
        />
      </button>
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{pill}</PopoverTrigger>
      {/* a bubble that grows out of the pill and goes back into it */}
      <PopoverContent
        align="center"
        sideOffset={8}
        aria-label="What is going on"
        onOpenAutoFocus={calm}
        className="bubble max-h-[60vh] w-[320px] overflow-y-auto rounded-[20px] p-2 max-[640px]:w-[min(360px,calc(100vw-32px))] max-[640px]:rounded-[26px]"
      >
        {groups.map(([name, list]) => (
          <div key={name} role="group" aria-label={name}>
            <h3 className="px-2.5 pb-1 pt-2 text-[12px] text-muted-foreground max-[640px]:text-[14px]">{name}</h3>
            {list.map((i) => (
              <button
                key={i.key}
                type="button"
                onClick={() => (setOpen(false), go(i))}
                className={cn(row, "min-h-12 rounded-[14px] py-1.5 max-[640px]:min-h-14 max-[640px]:rounded-[18px]")}
              >
                {i.state === "working" ? <AgentMark agent={i.agent} size="sm" /> : <Mark i={i} />}
                <span className="min-w-0 flex-1 text-[14px] max-[640px]:text-[16px]">
                  <b className="block truncate font-medium">{i.title}</b>
                  <span className="block truncate text-[13px] text-muted-foreground max-[640px]:text-[14px]">
                    {i.line}
                  </span>
                </span>
              </button>
            ))}
          </div>
        ))}
        {!groups.length && <p className="p-2.5 text-[14px] max-[640px]:text-[16px]">Nothing is running or waiting.</p>}
      </PopoverContent>
    </Popover>
  );
}

/** A pane on the right with an edge you can drag. */
/** `children` is empty while it is closed: it slides shut with what it last showed. `still`: beside a terminal it snaps, since
 *  every step of a slide would make the terminal wrap its text again. */
export function Pane({ label, children, still }: { label: string; children?: ReactNode; still?: boolean }) {
  const open = !!children,
    last = useRef<ReactNode>(null),
    [, tick] = useState(0),
    [drag, setDrag] = useState(false);
  if (open) last.current = children;
  useEffect(() => {
    if (open) return;
    const t = setTimeout(() => ((last.current = null), tick((n) => n + 1)), still ? 0 : 320);
    return () => clearTimeout(t);
  }, [open, still]);
  const [w, setW] = useState(392),
    at = useRef<[number, number] | null>(null),
    fit = (x: number) => Math.max(320, Math.min(560, x)),
    drop = () => ((at.current = null), setDrag(false));
  const shown = children || last.current;
  return (
    <div
      className={cn("flex min-h-0 flex-none", !still && !drag && "glide")}
      style={{ width: open ? w : 0 }}
      inert={!open}
    >
      {/* its full width all the way, so its text never wraps as it slides past the window's edge */}
      {shown && (
        <div
          role="complementary"
          aria-label={label}
          className="relative flex min-h-0 flex-none border-l border-border"
          style={{ width: w }}
        >
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Pane width"
            aria-valuenow={w}
            aria-valuemin={320}
            aria-valuemax={560}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") setW(fit(w + 24));
              if (e.key === "ArrowRight") setW(fit(w - 24));
            }}
            onPointerDown={(e) => {
              at.current = [e.clientX, w];
              setDrag(true);
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => at.current && setW(fit(at.current[1] + at.current[0] - e.clientX))}
            onPointerUp={drop}
            onPointerCancel={drop}
            className="absolute inset-y-0 -left-1.5 z-10 w-3 cursor-col-resize touch-none"
          />
          {shown}
        </div>
      )}
    </div>
  );
}

// A sideways finger drag that starts where `from` allows; `done` hears how far it went.
function useSwipe(
  from: (x: number, t: Element) => boolean,
  move: (dx: number) => void,
  done: (dx: number, ms: number) => void,
) {
  const s = useRef<{ x: number; y: number; t: number; on: boolean } | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      const p = e.touches[0]!;
      // A row that scrolls sideways itself (tabs, a diff's long lines) keeps the drag.
      const own = e.target instanceof Element && e.target.closest<HTMLElement>(".overflow-x-auto,.overflow-auto");
      s.current =
        e.target instanceof Element &&
        from(p.clientX, e.target) &&
        !(
          own &&
          (p.clientX < innerWidth / 2 ? own.scrollLeft > 0 : own.scrollLeft < own.scrollWidth - own.clientWidth - 1)
        )
          ? { x: p.clientX, y: p.clientY, t: Date.now(), on: false }
          : null;
    },
    onTouchMove: (e: TouchEvent) => {
      const p = e.touches[0]!,
        a = s.current;
      if (!a) return;
      const dx = p.clientX - a.x;
      if (!a.on && Math.abs(p.clientY - a.y) > 12) return void (s.current = null);
      if (Math.abs(dx) > 10) a.on = true;
      if (a.on) move(dx);
    },
    onTouchCancel: () => {
      if (s.current?.on) done(0, 999);
      s.current = null;
    },
    onTouchEnd: (e: TouchEvent) => {
      const a = s.current;
      s.current = null;
      if (a?.on) done(e.changedTouches[0]!.clientX - a.x, Date.now() - a.t);
    },
  };
}
// The browser's own back and forward start at the same edges. While there is a page to go to, a touch there is taken from the
// browser, and the tap or the scroll it would have made is made here.
const EDGE = 24;
function useEdges(el: HTMLElement | null) {
  useEffect(() => {
    if (!el) return;
    let s: { x: number; y: number; last: number; moved: boolean; at: HTMLElement; box: HTMLElement | null } | null =
      null;
    const start = (e: globalThis.TouchEvent) => {
      const p = e.touches[0]!,
        at = e.target;
      s = null;
      if (history.length < 2 || e.touches.length > 1 || (p.clientX > EDGE && p.clientX < innerWidth - EDGE)) return;
      if (!(at instanceof HTMLElement) || at.closest("input,textarea,select,.termkeys")) return;
      let box: HTMLElement | null = at.closest(".term") ? null : at; // a terminal scrolls itself
      while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY)))
        box = box.parentElement;
      e.preventDefault();
      s = { x: p.clientX, y: p.clientY, last: p.clientY, moved: false, at, box };
    };
    const move = (e: globalThis.TouchEvent) => {
      if (!s) return;
      const p = e.touches[0]!;
      if (Math.hypot(p.clientX - s.x, p.clientY - s.y) > 10) s.moved = true;
      if (s.moved && Math.abs(p.clientY - s.y) > Math.abs(p.clientX - s.x)) s.box?.scrollBy(0, s.last - p.clientY);
      s.last = p.clientY;
    };
    const end = (e: globalThis.TouchEvent) => {
      if (s && !s.moved && e.type === "touchend") s.at.click();
      s = null;
    };
    el.addEventListener("touchstart", start, { passive: false });
    el.addEventListener("touchmove", move, { passive: true });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [el]);
}
/** A phone page that comes in from the right and goes back there. `children` is empty while it is closed: it leaves with what
 *  it last showed. */
export function Push({ children, edge }: { edge?: boolean; children?: ReactNode }) {
  const open = !!children,
    last = useRef<ReactNode>(null),
    [, tick] = useState(0);
  if (open) last.current = children;
  useEffect(() => {
    if (open) return;
    const t = setTimeout(() => ((last.current = null), tick((n) => n + 1)), 380);
    return () => clearTimeout(t);
  }, [open]);
  if (!last.current) return null;
  return (
    <div
      className={cn(
        "push slide absolute inset-0 flex flex-col bg-background pt-[env(safe-area-inset-top)]",
        edge ? "z-40" : "z-20",
      )}
      inert={!open}
      style={open ? undefined : { transform: "translateX(100%)" }}
    >
      {last.current}
    </div>
  );
}

const typed = (t: EventTarget) => t instanceof HTMLElement && t.matches("textarea,input:not([type=file])");
export function Frame({
  children,
  bar,
  page,
  over,
}: {
  children: ReactNode;
  bar?: ReactNode; // the phone's bottom bar
  page?: ReactNode; // the computer's right pane, or the phone's page over this one
  over?: boolean; // the phone shows a page over this one
}) {
  const phone = useNarrow(),
    { menu, fold, tab } = useSimple(),
    [dx, setDx] = useState<number | null>(null),
    W = Math.min(330, innerWidth * 0.84),
    [root, setRoot] = useState<HTMLElement | null>(null), // set on a phone only
    right = useRef(false),
    swipe = useSwipe(
      (x, t) => {
        right.current = !menu && x > innerWidth - 28 && !t.closest(".termkeys");
        return menu || x < 28 || right.current;
      },
      (d) => !right.current && setDx(Math.max(0, Math.min(W, (menu ? W : 0) + d))),
      (d, ms) => {
        // From the right edge: the button in the top right corner of the page on top.
        if (right.current) {
          if (d < -60 || (d < -30 && ms < 250))
            [...(root?.querySelectorAll<HTMLElement>("[data-corner]") ?? [])]
              .filter((b) => b.offsetParent && !b.closest("[inert]"))
              .pop()
              ?.click();
          return;
        }
        setDx(null);
        if (Math.abs(d) > 90 || (Math.abs(d) > 30 && ms < 250)) setSimple({ menu: d > 0 });
      },
    );
  useEdges(root);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key === "b") (e.preventDefault(), setSimple((s) => ({ fold: !s.fold })));
      if (e.key === "k") (e.preventDefault(), goTab("search"));
    };
    // Home and back, the same key as in Full. In capture, before a terminal takes it; AltGr+A types a letter on some layouts.
    const h = (e: KeyboardEvent) => {
      if (!e.ctrlKey || !e.altKey || e.shiftKey || e.metaKey || e.code !== "KeyA" || e.getModifierState("AltGraph"))
        return;
      (e.preventDefault(), e.stopPropagation());
      const s = getSimple();
      if (s.tab === "terminal" && s.home) goTab("chat");
      else goHome();
    };
    addEventListener("keydown", f);
    addEventListener("keydown", h, true);
    return () => (removeEventListener("keydown", f), removeEventListener("keydown", h, true));
  }, []);
  // While you type on a phone the bottom bar makes room for the keyboard. It waits a moment before it returns, so a tap on
  // Send lands.
  const [typing, setTyping] = useState(false),
    wait = useRef<ReturnType<typeof setTimeout>>(undefined),
    typeOn = (e: FocusEvent) => {
      if (typed(e.target)) (clearTimeout(wait.current), setTyping(true));
    },
    typeOff = () => {
      clearTimeout(wait.current);
      wait.current = setTimeout(() => setTyping(false), 200);
    };
  if (!phone)
    return (
      <div className="flex min-h-0 min-w-0 flex-1 bg-card">
        {/* folding slides it away; beside a terminal it snaps, as the pane does */}
        <div
          className={cn(
            "flex flex-none justify-end overflow-hidden",
            fold ? "w-0" : "w-[264px]",
            tab !== "terminal" && "glide",
          )}
          inert={fold}
        >
          <div className="w-[264px] flex-none">
            <Side />
          </div>
        </div>
        {/* a card beside the menu, as on the phone with a smaller curve; with the menu away it fills the window */}
        <div
          className={cn(
            "flex min-w-0 flex-1 overflow-hidden bg-background",
            !fold && "rounded-l-[14px] border-l border-border",
          )}
        >
          <div role="main" className="flex min-w-0 flex-1">
            {children}
          </div>
          {page}
        </div>
      </div>
    );
  const x = dx ?? (menu ? W : 0);
  return (
    <div ref={setRoot} className="relative min-h-0 flex-1 overflow-hidden bg-card" data-swipe {...swipe}>
      <div
        className="absolute inset-y-0 left-0 pt-[env(safe-area-inset-top)]"
        style={{ width: W, visibility: x ? undefined : "hidden" }}
        inert={!menu}
      >
        <Side />
      </div>
      <div
        className={cn(
          "absolute inset-0 flex flex-col overflow-hidden bg-background pt-[env(safe-area-inset-top)] shadow-md",
          dx === null && "slide",
        )}
        style={{ transform: x ? `translateX(${x}px)` : undefined, borderRadius: x ? 36 : 0 }}
      >
        <div className="flex min-h-0 flex-1 flex-col" inert={menu || over} onFocus={typeOn} onBlur={typeOff}>
          {children}
          {/* the bar folds away as the box above it settles down in its place, and comes back the same way */}
          {bar && (
            <div
              className={cn(
                "grid min-h-2.5 flex-none transition-[grid-template-rows,opacity,translate] duration-300 ease-[var(--ios)]",
                typing ? "translate-y-4 grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]",
              )}
              inert={typing}
            >
              <div className="min-h-0">{bar}</div>
            </div>
          )}
        </div>
        {page}
        {menu && (
          <button
            type="button"
            aria-label="Close the menu"
            onClick={() => setSimple({ menu: false })}
            className="absolute inset-0 z-50 bg-black/45"
          />
        )}
      </div>
    </div>
  );
}
/** The menu's button while it is folded away. */
export const Unfold = ({ className }: { className?: string }) =>
  useSimple((s) => s.fold) && (
    <IconButton icon="side" label="Show the menu" className={className} onClick={() => setSimple({ fold: false })} />
  );
/** The top line over a page: the menu's button when it is folded away, what kaizen is doing in the middle. */
export function Top({
  title,
  project,
  onOpen,
  right,
}: {
  title: ReactNode;
  project?: string;
  onOpen: (i: Item) => void;
  right?: ReactNode;
}) {
  return (
    <div className="chrome grid h-[52px] flex-none grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-3">
      <div className="flex min-w-0 items-center gap-1">
        <Unfold />
        <h1 className="truncate pl-2 text-[15px] font-semibold">{title}</h1>
      </div>
      <Now project={project} onOpen={onOpen} />
      <div className="flex justify-end">{right}</div>
    </div>
  );
}
