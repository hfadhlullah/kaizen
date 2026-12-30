// Tabs and split panes, on kaizen's own layout rules (web/lib/run/layout.ts), so dragging behaves as it does in Full: a tab
// or a pane's bar goes onto any edge of a pane, into the middle of a tab to join it, beside a tab to move it, or onto +.
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { edgeOf, gutFrac, leaves, moveItem, reconcile, rects, resize, type Gut, type Screen } from "@lib/run/layout.ts";
import { cn } from "@lib/core";
import { IconButton } from "@components/shared";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@web/ui";
import { usePhone } from "./bits.tsx";
import { closeOpen, showOpen, useKz, type Open } from "./data.ts";
import { AddMenu, OpenMark } from "./work.tsx";

let made = 0;
const newId = () => "tab" + ++made, HALF = { l: "inset-y-0 left-0 w-1/2", r: "inset-y-0 right-0 w-1/2", t: "inset-x-0 top-0 h-1/2", b: "inset-x-0 bottom-0 h-1/2" };
type At = { pane: string; dir: "cols" | "rows"; before: boolean };
const pct = (v: number) => `${v * 100}%`, inside = (e: DragEvent) => { const r = e.currentTarget.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] as const; };
const zone = (e: DragEvent) => { const [x] = inside(e); return x < 0.25 ? "before" : x > 0.75 ? "after" : "in"; };

export function Panes({ body }: { body: (o: Open) => ReactNode }) {
  const { opens, at, projects, screens: saved } = useKz(), phone = usePhone(), shown = opens.filter((o) => !o.hidden), key = shown.map((o) => o.id).join(" ");
  const [drag, setDrag] = useState<string | null>(null), [over, setOver] = useState(""), area = useRef<HTMLDivElement>(null);
  // A phone shows one at a time, so every item is a tab of its own there and the computer's layout is left as it was.
  const list = useMemo<Screen[]>(() => { const ids = key ? key.split(" ") : []; return phone ? ids.map((id) => ({ id, tree: id, focus: id })) : reconcile(saved, null, ids, null, newId).screens; }, [saved, key, phone]);
  const cur = list.find((s) => leaves(s.tree).includes(at)) ?? list[0], inCur = cur ? leaves(cur.tree) : [], focus = inCur.includes(at) ? at : cur?.focus, get = (id?: string) => shown.find((o) => o.id === id);
  useEffect(() => { if (phone) return; const next = list.map((s) => (s === cur && focus && s.focus !== focus ? { ...s, focus } : s)); if (next.some((s, i) => s !== saved[i]) || next.length !== saved.length) useKz.setState({ screens: next }); }, [list, cur, focus, phone, saved]);
  const move = (id: string | null, to: string | null, spot?: At, before?: string) => { setDrag(null); setOver(""); const r = id && moveItem(list, id, to, spot, newId, before); if (r) (useKz.setState({ screens: r.screens }), showOpen(id!)); };
  const beside = (dir: At["dir"]) => () => { const id = useKz.getState().at; if (cur && focus && id !== focus) move(id, cur.id, { pane: focus, dir, before: false }); };
  const shut = (ids: string[]) => { if (focus && ids.includes(focus)) { const i = list.indexOf(cur!), next = inCur.find((x) => !ids.includes(x)) ?? (list[i + 1] ?? list[i - 1])?.focus; if (next) showOpen(next); } ids.forEach(closeOpen); };
  // The drag starts one moment later: changing the page inside dragstart makes the browser cancel it.
  const grab = (id: string) => ({ draggable: !phone, onDragStart: (e: DragEvent) => { e.dataTransfer.setData("application/x-kaizen-tab", id); e.dataTransfer.effectAllowed = "move"; setTimeout(() => setDrag(id)); }, onDragEnd: () => (setDrag(null), setOver("")) });
  const split = inCur.length > 1, { panes, guts } = cur ? rects(cur.tree) : { panes: {}, guts: [] };
  const setSize = (g: Gut, f: number) => useKz.setState({ screens: list.map((s) => (s.id === cur!.id ? { ...s, tree: resize(s.tree, g.path, g.i, f) } : s)) });
  return (
    <div role="region" aria-label="Open agents, terminals and browsers" className="flex min-h-0 flex-1 flex-col">
      <div className="chrome flex flex-none items-center border-b border-border pr-2">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-3 py-2">
          {list.map((s, i) => { const all = leaves(s.tree), x = get(s === cur ? focus : s.focus) ?? get(all[0])!, on = s === cur, z = over.startsWith(s.id + ":") ? over.slice(s.id.length + 1) : "", needs = all.some((id) => get(id)?.state === "input"); return x && (
            <span key={s.id} data-tab={x.title} {...grab(x.id)} ref={on ? (el) => { const p = el?.parentElement; if (el && p && !drag) p.scrollLeft = Math.max(0, el.offsetLeft - p.offsetLeft - 40); } : undefined}
              onDragOver={(e) => { if (drag) (e.preventDefault(), setOver(`${s.id}:${zone(e)}`)); }} onDragLeave={() => setOver("")}
              onDrop={(e) => { e.preventDefault(); const w = zone(e); w === "in" ? move(drag, s.id) : move(drag, null, undefined, w === "before" ? s.id : list[i + 1]?.id); }}
              className={cn("flex h-9 flex-none items-center rounded-md text-[13px] font-medium text-muted-foreground max-[640px]:h-11 max-[640px]:text-[15px]", on && "bg-muted text-foreground", z === "in" && "bg-muted shadow-[inset_0_0_0_2px_var(--foreground)]", z === "before" && "shadow-[-3px_0_0_var(--foreground)]", z === "after" && "shadow-[3px_0_0_var(--foreground)]")}>
              <button type="button" aria-current={on ? "true" : undefined} title={all.map((id) => get(id)?.title).join(", ")} onClick={() => showOpen(x.id)} className="flex h-full max-w-[190px] items-center gap-2 pl-3"><OpenMark o={x} /><span className="truncate">{x.title}</span>{all.length > 1 && <span className="flex-none text-[12px] text-muted-foreground" aria-label={`and ${all.length - 1} more`}>+{all.length - 1}</span>}{needs && <span className="size-2 flex-none rounded-full bg-foreground" aria-label="needs you" />}</button>
              <IconButton size="sm" icon="x" label={`Close ${x.title}`} onClick={() => shut(all)} /></span>); })}
          <span onDragOver={(e) => { if (drag) (e.preventDefault(), setOver("+")); }} onDragLeave={() => setOver("")} onDrop={(e) => { e.preventDefault(); move(drag, null); }} className={cn("flex-none rounded-md", over === "+" && "bg-muted shadow-[inset_0_0_0_2px_var(--foreground)]")}><AddMenu project={get(focus)?.project ?? projects[0]} /></span>
        </div>
        {!phone && cur && <><AddMenu project={get(focus)?.project} icon="lcols" label="Split right" end after={beside("cols")} /><AddMenu project={get(focus)?.project} icon="lrows" label="Split down" end after={beside("rows")} /></>}
      </div>
      {!cur ? <p className="grid flex-1 place-content-center p-6 text-[15px] text-muted-foreground">Nothing is open. Press + for an agent, a terminal or a browser.</p> : (
        <div ref={area} className={cn("relative min-h-0 flex-1", drag && "[&_iframe]:pointer-events-none")}>
          {shown.filter((o) => panes[o.id]).map((o) => { const r = panes[o.id]!, e0 = over.startsWith("pane:" + o.id + ":") ? (over.slice(-1) as keyof typeof HALF) : null; return (
            <div key={o.id} data-pane-of={o.title} style={{ left: pct(r.l), top: pct(r.t), width: pct(r.w), height: pct(r.h) }} className="absolute flex min-h-0 min-w-0 flex-col overflow-hidden" onPointerDown={() => { if (split && o.id !== focus) useKz.setState({ at: o.id }); }}
              onDragOver={(e) => { if (drag && drag !== o.id) (e.preventDefault(), setOver(`pane:${o.id}:${edgeOf(...inside(e))}`)); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(""); }}
              onDrop={(e) => { e.preventDefault(); const d = edgeOf(...inside(e)); if (drag && drag !== o.id) move(drag, cur.id, { pane: o.id, dir: d === "l" || d === "r" ? "cols" : "rows", before: d === "l" || d === "t" }); }}>
              {split && <div {...grab(o.id)} data-bar={o.title} className={cn("chrome flex h-9 flex-none cursor-grab items-center gap-2 border-b border-border pl-4 pr-2 text-[13px]", o.id === focus ? "font-medium" : "text-muted-foreground")}><OpenMark o={o} /><span className="min-w-0 flex-1 truncate">{o.title}</span>
                <DropdownMenu><DropdownMenuTrigger asChild><IconButton size="sm" icon="more" label={`Move ${o.title}`} /></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuLabel>Move to</DropdownMenuLabel>{list.filter((s) => s !== cur).map((s) => <DropdownMenuItem key={s.id} onSelect={() => move(o.id, s.id)}>{get(s.focus)?.title}</DropdownMenuItem>)}<DropdownMenuItem onSelect={() => move(o.id, null)}>New tab</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
                <IconButton size="sm" icon="x" label={`Close pane ${o.title}`} onClick={() => shut([o.id])} /></div>}
              {body(o)}
              {e0 && <div aria-hidden="true" className={cn("pointer-events-none absolute z-10 border-2 border-foreground bg-foreground/10", HALF[e0])} />}
            </div>); })}
          {guts.map((g) => <Bar key={g.path.join(".") + "/" + g.i} g={g} box={() => area.current!.getBoundingClientRect()} onSize={(f) => setSize(g, f)} />)}
        </div>)}
    </div>
  );
}
/** The line between two panes: drag it, or move it with the arrow keys. */
function Bar({ g, box, onSize }: { g: Gut; box: () => DOMRect; onSize: (f: number) => void }) {
  const cols = g.dir === "cols", size = useRef(onSize), now = ((cols ? g.x : g.y) - g.start) / g.total; size.current = onSize;
  const [held, hold] = useState(false);
  return <>{held && <div aria-hidden="true" className="absolute inset-0 z-10" />}<div role="separator" tabIndex={0} aria-label="Resize the panes" aria-orientation={cols ? "vertical" : "horizontal"} aria-valuenow={Math.round(now * 100)}
    onPointerDown={(e) => { e.preventDefault(); hold(true); const f = (m: PointerEvent) => { const b = box(); size.current(gutFrac(g, cols ? (m.clientX - b.left) / b.width : (m.clientY - b.top) / b.height)); }, end = () => { hold(false); removeEventListener("pointermove", f); removeEventListener("pointerup", end); removeEventListener("pointercancel", end); }; addEventListener("pointermove", f); addEventListener("pointerup", end); addEventListener("pointercancel", end); }}
    onKeyDown={(e) => { const d = { ArrowLeft: -0.05, ArrowUp: -0.05, ArrowRight: 0.05, ArrowDown: 0.05 }[e.key]; if (d) (e.preventDefault(), onSize(Math.min(0.9, Math.max(0.1, now + d)))); }}
    style={cols ? { left: pct(g.x), top: pct(g.y), height: pct(g.len) } : { top: pct(g.y), left: pct(g.x), width: pct(g.len) }} className={cn("absolute z-10 touch-none bg-border after:absolute hover:bg-muted-foreground", cols ? "w-px cursor-col-resize after:-inset-x-1 after:inset-y-0" : "h-px cursor-row-resize after:-inset-y-1 after:inset-x-0")} /></>;
}
