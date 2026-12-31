// Tabs and split panes, on the board's own layout rules (lib/run/layout.ts), so dragging behaves as it does in Full: a tab or
// a pane's bar goes onto any edge of a pane, into the middle of a tab to join it, beside a tab to move it, or onto +.
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { IconButton } from "@components/shared";
import { cn, toast } from "@lib/core";
import { homeKey } from "@lib/home";
import { openWsMenu } from "@lib/project";
import {
  boxesOf,
  edgeOf,
  gutFrac,
  joinScreens,
  leaves,
  moveItem,
  nearestPane,
  prefixKeys,
  reconcile,
  rects,
  resize,
  swapPanes,
  swapScreens,
  type Gut,
  type Screen,
} from "@lib/run";
import {
  closeOpen,
  getSimple,
  HOME,
  inPlace,
  openTerminal,
  projectName,
  runApp,
  setSimple,
  showOpen,
  useEmptyJoke,
  useSimple,
  useView,
  whereOf,
  type Open,
} from "@lib/simple";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@web/ui";
import { AddMenu } from "./add-menu.tsx";

import { OpenMark, useNarrow } from "./parts.tsx";

const newId = () => "tab-" + crypto.randomUUID().slice(0, 8),
  HALF = {
    l: "inset-y-0 left-0 w-1/2",
    r: "inset-y-0 right-0 w-1/2",
    t: "inset-x-0 top-0 h-1/2",
    b: "inset-x-0 bottom-0 h-1/2",
  },
  RING = "bg-muted shadow-[inset_0_0_0_2px_var(--foreground)]";
const WAYS: Record<string, "l" | "r" | "u" | "d"> = {
  ArrowLeft: "l",
  H: "l",
  ArrowRight: "r",
  L: "r",
  ArrowUp: "u",
  K: "u",
  ArrowDown: "d",
  J: "d",
};
type At = { pane: string; dir: "cols" | "rows"; before: boolean };
const pct = (v: number) => `${v * 100}%`,
  inside = (e: DragEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] as const;
  },
  zone = (e: DragEvent) => {
    const [x] = inside(e);
    return x < 0.25 ? "before" : x > 0.75 ? "after" : "in";
  };

// Original lines for the terminal workspace. Keep them short enough to read on a phone.
const EMPTY_SESSION_JOKES = [
  "No work today, boss? The plus button looks suspiciously available.",
  "Is this a day off, or are we waiting for the build to fail on its own?",
  "This workspace is so empty, even the cursor took a lunch break.",
  "The agents heard there was no work and scheduled a team nap.",
  "I asked the terminal what it was working on. It said, “Myself.”",
  "There’s room for four panes and exactly zero plans.",
  "The keyboard is starting to think it’s decorative.",
  "The agents formed a committee to investigate the lack of assignments.",
  "No job on the board. Should I tell the agents to put their feet up?",
  "The terminal is practicing its impression of a black hole.",
  "We gave the CPU a break. It asked if this was a permanent arrangement.",
  "The build passed. We didn’t run it, but morale is high.",
  "No windows open. Excellent work on the heating bill.",
  "The cursor had one job and is still waiting for the paperwork.",
  "This empty screen has already exceeded its silence targets.",
  "The agents are one quiet minute away from starting a book club.",
  "Even the loading spinner found something else to do.",
  "I’d open a terminal myself, but apparently I need adult supervision.",
  "The terminal brought a lunch. It’s beginning to wonder why.",
  "Good news. Every open session is working perfectly.",
  "I checked the logs. They’re enjoying a quiet afternoon.",
  "The agents are ready. One of them even wore a tie.",
  "Nothing to run? The keyboard just let out a little sigh.",
  "The workspace has decided to pursue a career in minimalism.",
  "No urgent fires today. The fire extinguisher looks disappointed.",
  "The plus button has been rehearsing its big moment.",
  "We could schedule a meeting about the lack of work. Or we could open a terminal.",
  "The terminal is free all afternoon, in case you were wondering.",
  "The debugger is off duty and refuses to look at JavaScript socially.",
  "I told the shell to make itself at home. It’s already in slippers.",
  "The queue is empty. Somebody check whether we accidentally finished everything.",
  "This much free space usually comes with a rent increase.",
] as const;

export function Panes({
  project,
  body,
  start,
  end,
}: {
  project: string;
  body: (o: Open, live: boolean, inUse: boolean) => ReactNode;
  start?: ReactNode; // before the tabs and after the split buttons: on a computer the tab row is the page's top line
  end?: ReactNode;
}) {
  const { opens, projects, settled } = useView(),
    { at, hidden, screens: saved, tab, turn } = useSimple(),
    phone = useNarrow(),
    shown = opens.filter((o) => !hidden.includes(o.key)),
    key = shown.map((o) => o.key).join("\n"),
    [drag, setDrag] = useState<string | null>(null),
    [over, setOver] = useState(""),
    area = useRef<HTMLDivElement>(null),
    wait = useRef<{ id: string; screen: string; at: At } | null>(null);
  // A phone shows one at a time, so every item is a tab of its own there and the computer's layout is left as it was.
  const list = useMemo<Screen[]>(() => {
    const ids = key ? key.split("\n") : [];
    return phone ? ids.map((id) => ({ id, tree: id, focus: id })) : reconcile(saved, null, ids, null, newId).screens;
  }, [saved, key, phone]);
  // The layout holds every project's tabs; in a project only the ones with something of it are drawn.
  const tabs = project
      ? list.filter((s) => leaves(s.tree).some((id) => shown.some((o) => o.key === id && inPlace(o, project))))
      : list,
    cur = tabs.find((s) => leaves(s.tree).includes(at)) ?? tabs[0],
    inCur = cur ? leaves(cur.tree) : [],
    focus = inCur.includes(at) ? at : cur?.focus,
    get = (id?: string) => shown.find((o) => o.key === id);
  const empty = settled && !cur;
  const joke = useEmptyJoke(EMPTY_SESSION_JOKES, empty, project);
  useEffect(() => {
    if (phone || !settled) return;
    const next = list.map((s) => (s === cur && focus && s.focus !== focus ? { ...s, focus } : s));
    if (next.length !== saved.length || next.some((s, i) => s !== saved[i])) setSimple({ screens: next });
  }, [list, cur, focus, phone, saved, settled]);
  const place = get(focus),
    known = (dir: string) => projects.some((p) => p.dir === dir),
    here = place && inPlace(place, HOME) ? HOME : (place?.dir ?? "");
  const move = (id: string | null, to: string | null, spot?: At, before?: string) => {
    setDrag(null);
    setOver("");
    const r = id ? moveItem(list, id, to, spot, newId, before) : null;
    if (r) (setSimple({ screens: r.screens }), showOpen(id!));
  };
  // A split button's new session: it joins the pane that was in use once the list has it.
  const beside = (dir: At["dir"]) => (id: string) => {
    if (cur && focus && id !== focus) wait.current = { id, screen: cur.id, at: { pane: focus, dir, before: false } };
  };
  useEffect(() => {
    const w = wait.current;
    if (!w || !shown.some((o) => o.key === w.id)) return;
    wait.current = null;
    if (list.some((s) => s.id === w.screen)) move(w.id, w.screen, w.at);
  });
  const shut = (ids: string[]) => {
    if (focus && ids.includes(focus)) {
      const i = tabs.indexOf(cur!),
        next = inCur.find((x) => !ids.includes(x)) ?? (tabs[i + 1] ?? tabs[i - 1])?.focus;
      if (next) showOpen(next);
    }
    ids.forEach((id) => {
      const o = get(id);
      if (o) void closeOpen(o);
    });
  };
  // Ctrl+Space, then a key: Full's pane keys (homeKey, prefixKeys), while this page is shown. `cursor` counts the times they ask
  // for the pane in use to take the cursor, `menus` the times they open a menu.
  const [cursor, setCursor] = useState(0),
    [menus, setMenus] = useState({ tab: 0, cols: 0, rows: 0 }),
    toPane = () => setCursor((n) => n + 1);
  useEffect(() => {
    if (!cursor || !focus) return;
    const f = requestAnimationFrame(() =>
      area.current
        ?.querySelector(`[data-key="${CSS.escape(focus)}"]`)
        ?.querySelector<HTMLElement>("textarea,input,iframe")
        ?.focus({ preventScroll: true }),
    );
    return () => cancelAnimationFrame(f);
  }, [cursor]);
  // A session chosen in the menu, a tab or the search: the cursor goes in, as a click in it would. A phone's keyboard stays away.
  useEffect(() => {
    if (turn && !phone && (place?.kind === "agent" || place?.kind === "shell")) toPane();
  }, [turn]);
  // The current tab fills the window with all of its panes. Leaving the terminal page ends it.
  const [zoomed, setZoom] = useState(false),
    zoom = zoomed && !phone && tab === "terminal" && !!cur;
  useEffect(() => {
    if (zoomed && !zoom) setZoom(false);
  }, [zoomed, zoom]);
  // Two tabs in one, side by side: the other one comes beside the pane in use, or this one is picked from its own menu.
  const nameOf = (s: Screen) =>
      leaves(s.tree)
        .map((id) => get(id))
        .filter((o) => !!o)
        .map((o) => [o.title, whereOf(o)].filter(Boolean).join(" "))
        .join(", "),
    join = (s: Screen) => {
      if (!cur || !focus) return;
      setZoom(false);
      setSimple({ screens: joinScreens(list, s.id, cur.id, focus) });
      showOpen(s.focus);
    },
    // A tab's right-click: which one to put beside which.
    tabMenu = (s: Screen, x: number, y: number) => {
      const others = s === cur ? tabs.filter((t) => t !== cur) : [s],
        items = [
          ...others.map((t) => ({
            label:
              s === cur
                ? `Put tab ${tabs.indexOf(t) + 1}, ${nameOf(t)}, beside this`
                : `Put beside tab ${tabs.indexOf(cur!) + 1}, ${nameOf(cur!)}`,
            run: () => join(t),
          })),
          { label: "Close", run: () => shut(leaves(s.tree)) },
        ];
      openWsMenu(Math.min(x, innerWidth - 320), y, items);
    };
  // Keys Full does not have: fill the window, move this tab, move this pane, give it a tab of its own.
  const arrange = (k: string, shift: boolean): boolean => {
    const way = shift ? WAYS[k] : undefined;
    if (!cur || !focus) return false;
    if (k === "z") setZoom((z) => !z);
    else if (k === "<" || k === ">") {
      const to = tabs[tabs.indexOf(cur) + (k === "<" ? -1 : 1)];
      if (to) setSimple({ screens: swapScreens(list, cur.id, to.id) });
    } else if (k === "m") {
      // This tab goes beside the one before it; the first tab takes the next one in.
      const n = tabs.indexOf(cur),
        other = tabs[n - 1] ?? tabs[n + 1];
      if (!other) toast("No other tab is open to combine. Press C for a new session.");
      else {
        setSimple({
          screens: n ? joinScreens(list, cur.id, other.id, other.focus) : joinScreens(list, other.id, cur.id, focus),
        });
        showOpen(focus);
      }
    } else if (k === "t") {
      if (inCur.length > 1) move(focus, null, undefined, tabs[tabs.indexOf(cur) + 1]?.id);
    } else if (way) {
      const to = nearestPane(boxesOf(rects(cur.tree).panes), focus, way);
      if (to) setSimple({ screens: list.map((s) => (s === cur ? { ...s, tree: swapPanes(s.tree, focus, to) } : s)) });
    } else return false;
    return true;
  };
  const press = (k: string, shift: boolean) => {
    if (arrange(k, shift)) return toPane();
    const todo = homeKey(
      k,
      tabs.map((s) => (s === cur && focus ? { ...s, focus } : s)),
      cur?.id ?? "",
    );
    if (!todo || todo === "help" || todo === "page") return;
    const menu = (m: keyof typeof menus) => setMenus((x) => ({ ...x, [m]: x[m] + 1 }));
    if (todo === "menu") return menu("tab");
    if (todo === "close") return (shut([focus!]), toPane());
    if ("pane" in todo) return (showOpen(todo.pane), toPane());
    if ("tab" in todo) return (showOpen(tabs.find((s) => s.id === todo.tab)!.focus), toPane());
    setZoom(false); // the new pane is to be seen beside this one
    // Another one like this pane, straight away: the same agent, or a terminal. A browser or an editor has no copy to make.
    if (!place || place.kind === "browser" || place.kind === "editor") return menu(todo.split);
    const put = beside(todo.split);
    void openTerminal(
      here === HOME ? { dir: "", ws: "" } : { dir: place.dir, ws: place.ws },
      place.agent || undefined,
    ).then((id) => id && (put(id), showOpen(id)));
  };
  const keys = useRef(press);
  keys.current = press;
  useEffect(() => {
    if (phone || tab !== "terminal") return;
    return prefixKeys({ mine: () => true, focus: toPane, key: (k, shift) => keys.current(k, shift), wait: 4000 });
  }, [phone, tab]);
  // No `dragend` comes when the dragged tab was redrawn meanwhile; a mouse that moves means the drag is over (lib/run).
  useEffect(() => {
    if (!drag) return;
    const end = () => (setDrag(null), setOver(""));
    addEventListener("pointermove", end, true);
    return () => removeEventListener("pointermove", end, true);
  }, [drag]);
  // The drag starts one moment later: changing the page inside dragstart makes the browser cancel it.
  const grab = (id: string) => ({
    draggable: !phone,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData("application/x-kaizen-tab", id);
      e.dataTransfer.effectAllowed = "move";
      setTimeout(() => setDrag(id));
    },
    onDragEnd: () => (setDrag(null), setOver("")),
  });
  // What was shown once stays drawn (hidden), so changing tabs does not reconnect a terminal or reload a page.
  const seen = useRef(new Set<string>());
  inCur.forEach((id) => seen.current.add(id));
  const split = inCur.length > 1,
    { panes, guts } = cur ? rects(cur.tree) : { panes: {}, guts: [] as Gut[] },
    setSize = (g: Gut, f: number) =>
      setSimple({
        screens: list.map((s) => (s.id === cur!.id ? { ...s, tree: resize(s.tree, g.path, g.i, f) } : s)),
      });
  return (
    <div role="region" aria-label="Open agents, terminals and browsers" className="flex min-h-0 flex-1 flex-col">
      {/* anywhere on the row that is not a tab: the dragged one gets a tab of its own, last */}
      <div
        onDragOver={(e) => {
          if (drag && !e.defaultPrevented) (e.preventDefault(), setOver("+"));
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver("");
        }}
        onDrop={(e) => {
          if (drag && !e.defaultPrevented) (e.preventDefault(), move(drag, null));
        }}
        className="chrome flex flex-none items-center border-b border-border pr-2"
      >
        {start}
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-3 py-2">
          {tabs.map((s, i) => {
            const all = leaves(s.tree),
              x = get(s === cur ? focus : s.focus) ?? get(all[0]),
              on = s === cur,
              z = over.startsWith(s.id + ":") ? over.slice(s.id.length + 1) : "";
            if (!x) return null;
            return (
              <span
                key={s.id}
                data-tab={x.title}
                onContextMenu={(e) => !phone && (e.preventDefault(), tabMenu(s, e.clientX, e.clientY))}
                {...grab(x.key)}
                ref={
                  on
                    ? (el) => {
                        const p = el?.parentElement;
                        if (el && p && !drag) p.scrollLeft = Math.max(0, el.offsetLeft - p.offsetLeft - 40);
                      }
                    : undefined
                }
                onDragOver={(e) => {
                  if (drag) (e.preventDefault(), setOver(`${s.id}:${zone(e)}`));
                }}
                onDragLeave={() => setOver("")}
                onDrop={(e) => {
                  e.preventDefault();
                  const w = zone(e);
                  if (w === "in") move(drag, s.id);
                  else move(drag, null, undefined, w === "before" ? s.id : tabs[i + 1]?.id);
                }}
                className={cn(
                  "flex h-9 flex-none items-center gap-1.5 rounded-md pr-1.5 text-[13px] font-medium text-muted-foreground max-[640px]:h-11 max-[640px]:text-[15px]",
                  on && "bg-muted text-foreground",
                  z === "in" && RING,
                  z === "before" && "shadow-[-3px_0_0_var(--foreground)]",
                  z === "after" && "shadow-[3px_0_0_var(--foreground)]",
                )}
              >
                <button
                  type="button"
                  aria-current={on ? "true" : undefined}
                  title={all.map((id) => get(id)?.title).join(", ")}
                  onClick={() => showOpen(x.key)}
                  className="flex h-full max-w-[190px] items-center gap-2 pl-3 pr-0.5"
                >
                  <OpenMark o={x} />
                  <span className="truncate">{x.title}</span>
                  {whereOf(x) && <span className="truncate text-muted-foreground">{whereOf(x)}</span>}
                  {all.length > 1 && (
                    <span
                      className="flex-none text-[12px] text-muted-foreground"
                      aria-label={`and ${all.length - 1} more`}
                    >
                      +{all.length - 1}
                    </span>
                  )}
                  {all.some((id) => get(id)?.state === "input") && (
                    <span className="size-2 flex-none rounded-full bg-foreground" aria-label="needs you" />
                  )}
                </button>
                <IconButton size="sm" icon="x" label={`Close ${x.title}`} onClick={() => shut(all)} />
              </span>
            );
          })}
          <span className={cn("flex-none rounded-md", over === "+" && RING)}>
            <AddMenu project={project || here} asked={menus.tab} onLeave={toPane} />
          </span>
        </div>
        {!phone && cur && (
          <>
            <IconButton
              size="sm"
              icon="max"
              label="Fill the window (Ctrl+Space, then Z)"
              onClick={() => (setZoom(true), toPane())}
            />
            {place && known(place.dir) && (
              <IconButton
                size="sm"
                icon="play"
                label={`Run app: ${projectName(place.dir)}`}
                onClick={() => void runApp({ dir: place.dir, ws: place.ws })}
              />
            )}
            <AddMenu
              project={project || here}
              icon="lcols"
              label="Split right"
              end
              after={beside("cols")}
              asked={menus.cols}
              onLeave={toPane}
            />
            <AddMenu
              project={project || here}
              icon="lrows"
              label="Split down"
              end
              after={beside("rows")}
              asked={menus.rows}
              onLeave={toPane}
            />
          </>
        )}
        {end}
      </div>
      {empty && (
        <div className="grid flex-1 place-content-center gap-2 p-6 text-center">
          <p className="max-w-md text-[17px] font-medium text-foreground">{joke}</p>
          <p className="text-[14px] text-muted-foreground">Press + to open an agent, terminal or browser.</p>
        </div>
      )}
      <div
        ref={area}
        className={cn(
          "min-h-0 flex-1",
          zoom ? "fixed inset-0 z-40 bg-background" : "relative",
          !cur && "hidden",
          drag && "[&_iframe]:pointer-events-none",
        )}
      >
        {shown
          .filter((o) => seen.current.has(o.key))
          .map((o) => {
            const r = panes[o.key],
              restore = zoom && o.key === focus,
              edge = over.startsWith("pane:" + o.key + ":") ? (over.slice(-1) as keyof typeof HALF) : null;
            return (
              <div
                key={o.key}
                data-pane-of={o.title}
                data-key={o.key}
                style={r ? { left: pct(r.l), top: pct(r.t), width: pct(r.w), height: pct(r.h) } : undefined}
                className={cn(
                  "absolute flex min-h-0 min-w-0 flex-col overflow-hidden",
                  !r && "invisible inset-0 -z-10",
                )}
                inert={!r}
                onPointerDown={() => {
                  if (split && o.key !== focus && getSimple().at !== o.key) setSimple({ at: o.key });
                }}
                onDragOver={(e) => {
                  if (drag && drag !== o.key) (e.preventDefault(), setOver(`pane:${o.key}:${edgeOf(...inside(e))}`));
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver("");
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const d = edgeOf(...inside(e));
                  if (drag && drag !== o.key)
                    move(drag, cur!.id, {
                      pane: o.key,
                      dir: d === "l" || d === "r" ? "cols" : "rows",
                      before: d === "l" || d === "t",
                    });
                }}
              >
                {(split || zoom) && r && (
                  <div
                    {...(split && grab(o.key))}
                    data-bar={o.title}
                    className={cn(
                      "chrome flex h-9 flex-none items-center gap-2 border-b border-border pl-4 pr-2 text-[13px]",
                      split && "cursor-grab",
                      o.key === focus ? "font-medium" : "text-muted-foreground",
                    )}
                  >
                    <OpenMark o={o} />
                    <span className="min-w-0 flex-1 truncate">
                      {o.title}
                      {whereOf(o) && <span className="text-muted-foreground"> {whereOf(o)}</span>}
                    </span>
                    {restore && (
                      <IconButton
                        size="sm"
                        icon="min"
                        label="Back to the page (Ctrl+Space, then Z)"
                        onClick={() => (setZoom(false), toPane())}
                      />
                    )}
                    {split && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <IconButton size="sm" icon="more" label={`Move ${o.title}`} />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>Move to</DropdownMenuLabel>
                          {list
                            .filter((s) => s !== cur)
                            .map((s) => (
                              <DropdownMenuItem key={s.id} onSelect={() => move(o.key, s.id)}>
                                {get(s.focus)?.title}
                              </DropdownMenuItem>
                            ))}
                          <DropdownMenuItem onSelect={() => move(o.key, null)}>New tab</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                    <IconButton size="sm" icon="x" label={`Close pane ${o.title}`} onClick={() => shut([o.key])} />
                  </div>
                )}
                {body(o, !!r, o.key === focus)}
                {edge && (
                  <div
                    aria-hidden="true"
                    className={cn(
                      "pointer-events-none absolute z-10 border-2 border-foreground bg-foreground/10",
                      HALF[edge],
                    )}
                  />
                )}
              </div>
            );
          })}
        {guts.map((g) => (
          <Bar
            key={g.path.join(".") + "/" + g.i}
            g={g}
            box={() => area.current!.getBoundingClientRect()}
            onSize={(f) => setSize(g, f)}
          />
        ))}
      </div>
    </div>
  );
}
/** The line between two panes: drag it, or move it with the arrow keys. */
function Bar({ g, box, onSize }: { g: Gut; box: () => DOMRect; onSize: (f: number) => void }) {
  const cols = g.dir === "cols",
    size = useRef(onSize),
    now = ((cols ? g.x : g.y) - g.start) / g.total,
    [held, hold] = useState(false);
  size.current = onSize;
  return (
    <>
      {held && <div aria-hidden="true" className="absolute inset-0 z-10" />}
      <div
        role="separator"
        tabIndex={0}
        aria-label="Resize the panes"
        aria-orientation={cols ? "vertical" : "horizontal"}
        aria-valuenow={Math.round(now * 100)}
        onPointerDown={(e) => {
          e.preventDefault();
          hold(true);
          const f = (m: PointerEvent) => {
              const b = box();
              size.current(gutFrac(g, cols ? (m.clientX - b.left) / b.width : (m.clientY - b.top) / b.height));
            },
            end = () => {
              hold(false);
              removeEventListener("pointermove", f);
              removeEventListener("pointerup", end);
              removeEventListener("pointercancel", end);
            };
          addEventListener("pointermove", f);
          addEventListener("pointerup", end);
          addEventListener("pointercancel", end);
        }}
        onKeyDown={(e) => {
          const d = { ArrowLeft: -0.05, ArrowUp: -0.05, ArrowRight: 0.05, ArrowDown: 0.05 }[e.key];
          if (d) (e.preventDefault(), onSize(Math.min(0.9, Math.max(0.1, now + d))));
        }}
        style={
          cols
            ? { left: pct(g.x), top: pct(g.y), height: pct(g.len) }
            : { top: pct(g.y), left: pct(g.x), width: pct(g.len) }
        }
        className={cn(
          "absolute z-10 touch-none bg-border after:absolute hover:bg-muted-foreground",
          cols
            ? "w-px cursor-col-resize after:-inset-x-1 after:inset-y-0"
            : "h-px cursor-row-resize after:-inset-y-1 after:inset-x-0",
        )}
      />
    </>
  );
}
