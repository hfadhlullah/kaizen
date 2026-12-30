// The frame around every idea, built like an app: on desktop a full-height side menu that folds (Ctrl+B) and panes with a
// draggable edge; on a phone the page slides aside for the menu, a task pushes in from the right and an edge swipe goes
// back. The Simple | Full switch lives here: Full is today's kaizen, untouched (a picture of it in these prototypes).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@lib/core";
import { AgentMark } from "@components/task";
import { IconButton, Segmented } from "@components/shared";
import { UsageChips } from "@components/phone";
import { Wordmark } from "@components/shell";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Icon, Popover, PopoverContent, PopoverTrigger, Spinner } from "@web/ui";
import { PhoneMenu, Pop, Initial, progress, Shell, usePhone, WORD } from "./bits.tsx";
import { EXTRA } from "./extra.tsx";
import { Resources } from "./pages.tsx";
import { AddMenu, Branch, Look, OpenMark } from "./work.tsx";
import { addProject, direct, needs, scene, showOpen, useKz, VIEW } from "./data.ts";

export type Nav = { id: string; label: string; icon: string; sprite?: "r" | "i"; n?: number; keys?: string };
type SideProps = { nav: Nav[]; on: string; onNav: (id: string) => void; project: string | null; onProject: (p: string | null) => void; talk?: boolean; onFold?: () => void; onFull: () => void };

// Used so far, as in today's footer: press one for its 5-hour and weekly windows.
const GIT = /^(https?:\/\/|git@|ssh:\/\/)\S+/;
const H = 3600e3, USAGE = [{ agent: "claude", five: { pct: 63, resetsAt: Date.now() + 2 * H }, week: { pct: 41, resetsAt: Date.now() + 80 * H } }, { agent: "codex", five: { pct: 18, resetsAt: Date.now() + 4 * H }, week: { pct: 9, resetsAt: Date.now() + 120 * H } }];
const row = "flex w-full items-center gap-3 rounded-md px-2.5 text-left hover:bg-muted";
const More = ({ n, open, onClick }: { n: number; open: boolean; onClick: () => void }) => n > 0 && <button type="button" aria-expanded={open} onClick={onClick} className={cn(row, "h-9 text-[13px] text-muted-foreground max-[640px]:h-12 max-[640px]:text-[15px]")}><Icon name="chev" className={cn("mx-0.5 size-3.5 flex-none", open && "rotate-180")} />{open ? "Show less" : `Show ${n} more`}</button>;
/** The first few of a long list, and always the one you are on. */
const few = <T,>(list: T[], max: number, all: boolean, on: (x: T) => boolean) => (all || list.length <= max + 1 ? list : list.filter((x, i) => i < max || on(x)));
const RANK = { input: 0, working: 1, idle: 2, stopped: 3 };
export function Side({ nav, on, onNav, project, onProject, talk, onFold, onFull }: SideProps) {
  const phone = usePhone(), pages = Object.entries(EXTRA).filter(([k]) => k !== "board" || !phone);
  const { tasks, chat, load, opens, at, projects } = useKz(), [add, setAdd] = useState(scene === "project" ? "" : scene === "clone" ? "https://github.com/kedai/kitchen-screen.git" : null as string | null), [cloning, setCloning] = useState(false), [pc, setPc] = useState("Desktop"), [q, setQ] = useState<string | null>(null), [allP, setAllP] = useState(false), [allS, setAllS] = useState(false);
  const count = (p: string) => (load === "ready" ? [...tasks, ...direct(opens)].filter((t) => t.project === p && needs(t)).length : 0);
  // Long lists: what needs you first, then the rest, the first few until you ask for all of them.
  const found = projects.filter((p) => p.includes((q ?? "").toLowerCase())), ps = projects.length > 6 ? [...found].sort((a, b) => +!!count(b) - +!!count(a)) : found, P = few(ps, 5, allP || !!q, (p) => p === project);
  const os = [...opens].filter((o) => !project || o.project === project).sort((a, b) => (opens.length > 6 ? RANK[a.state] - RANK[b.state] : 0)), O = few(os, 5, allS, (o) => on === "terminal" && at === o.id);
  const badge = (n?: number) => !!n && <span aria-label={`${n} need you`} className="min-w-5 rounded-full bg-foreground px-1.5 text-center text-[12px] font-semibold leading-5 tabular-nums text-background">{n}</span>;
  return (
    <nav aria-label="Main" className="chrome flex h-full w-full flex-col">
      <div className="flex h-[52px] flex-none items-center gap-2 pl-4 pr-2 max-[640px]:h-[72px] max-[640px]:pl-5">
        {onFold && <IconButton icon="side" label="Hide the menu" className="-ml-2" onClick={onFold} />}
        <span className="flex-1"><Wordmark label="kaizen" /></span>
        <PhoneMenu title="More" trigger={<IconButton icon="more" label="More" />} items={[...pages.map(([k, x]) => ({ id: k, name: x, run: () => onNav(k) })), { id: "full", name: "Full view", note: "Today's kaizen, with everything", run: onFull }]} desk={<DropdownMenu><DropdownMenuTrigger asChild><IconButton icon="more" label="More" /></DropdownMenuTrigger><DropdownMenuContent align="end">{pages.map(([k, x]) => <DropdownMenuItem key={k} onSelect={() => onNav(k)}>{x}</DropdownMenuItem>)}<DropdownMenuSeparator /><DropdownMenuItem onSelect={onFull}>Full view</DropdownMenuItem></DropdownMenuContent></DropdownMenu>} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 text-[14px] max-[640px]:px-3 max-[640px]:text-[17px]">
        {nav.map((x) => <button key={x.id} type="button" aria-current={on === x.id && !project ? "page" : undefined} onClick={() => onNav(x.id)} className={cn(row, "h-9 font-medium max-[640px]:h-12", on === x.id && !project && "bg-muted")}><Icon sprite={x.sprite ?? "r"} name={x.icon} className="size-[18px] flex-none fill-none stroke-current stroke-[1.7]" /><span className="flex-1 truncate">{x.label}</span>{badge(x.n)}{x.keys && <kbd className="font-sans text-[12px] text-muted-foreground max-[640px]:hidden">{x.keys}</kbd>}</button>)}
        <div className="mt-5 flex h-8 items-center pl-2.5 max-[640px]:h-11"><h2 className="flex-1 text-[13px] font-medium text-muted-foreground max-[640px]:text-[15px]">Projects</h2><IconButton size="sm" icon="search" label="Find a project" onClick={() => setQ(q === null ? "" : null)} /><IconButton size="sm" icon="plus" label="New project" onClick={() => setAdd(add === null ? "" : null)} /></div>
        {add !== null && <form onSubmit={(e) => { e.preventDefault(); const p = add.trim(), url = GIT.test(p), name = url ? p.replace(/\.git$/, "").split(/[/:]/).pop()! : p; if (!p) return; const done = () => (addProject(name), setAdd(null), setCloning(false), onProject(name)); url ? (setCloning(true), setTimeout(done, 1200)) : done(); }} className="mb-1 flex gap-1.5"><input autoFocus value={add} onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setAdd(null)} aria-label="New project name" placeholder="Name, folder or Git URL" className="h-9 min-w-0 flex-1 rounded-md bg-muted px-2.5 outline-none max-[640px]:h-11" /><button type="submit" disabled={!add.trim() || cloning} className="press h-9 rounded-md bg-primary px-3 text-[13px] font-medium text-primary-foreground disabled:opacity-35 max-[640px]:h-11">{cloning ? "Cloning" : GIT.test(add.trim()) ? "Clone" : "Add"}</button></form>}
        {q !== null && <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQ(null)} aria-label="Find a project" placeholder="Find a project" className="mb-1 h-9 w-full rounded-md bg-muted px-2.5 outline-none max-[640px]:h-11" />}
        {P.map((p) => {
          const m = chat.findLast((x) => x.project === p), said = m && (m.text ?? tasks.find((t) => t.id === m.task)?.title);
          return (
            <button key={p} type="button" aria-current={project === p ? "page" : undefined} onClick={() => onProject(p)} className={cn(row, talk ? "min-h-[54px] max-[640px]:min-h-[68px]" : "h-9 max-[640px]:h-12", project === p && "bg-muted")}>
              <Initial name={p} className={talk ? "size-9 rounded-full text-[14px] max-[640px]:size-11" : "size-[18px]"} />
              <span className="min-w-0 flex-1"><span className={cn("block truncate", talk && "font-medium")}>{p}</span>{talk && <span className="block truncate text-[13px] text-muted-foreground max-[640px]:text-[15px]">{said ?? "No messages yet"}</span>}</span>
              <span className="flex flex-col items-end gap-0.5">{talk && m && <span className="text-[12px] tabular-nums text-muted-foreground">{m.at}</span>}{badge(count(p))}</span>
            </button>
          );
        })}
        {q && !P.length && <p className="px-2.5 py-2 text-[13px] text-muted-foreground">No project has “{q}”.</p>}{!q && <More n={ps.length - few(ps, 5, false, (p) => p === project).length} open={allP} onClick={() => setAllP(!allP)} />}
        <div className="mt-5 flex h-8 items-center pl-2.5 max-[640px]:h-11"><h2 className="flex-1 text-[13px] font-medium text-muted-foreground max-[640px]:text-[15px]">Sessions</h2><AddMenu project={project} start={scene === "new" || scene === "worktree"} /></div>
        {O.map((o) => { const t = tasks.find((x) => x.id === o.task); return (
          <button key={o.id} type="button" aria-current={on === "terminal" && at === o.id ? "page" : undefined} onClick={() => showOpen(o.id)} className={cn(row, "min-h-[48px] max-[640px]:min-h-[60px]", on === "terminal" && at === o.id && "bg-muted")}><OpenMark o={o} /><span className="min-w-0 flex-1"><span className="block truncate">{o.title}</span><span className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground max-[640px]:text-[15px]"><span className="flex-none truncate">{o.kind === "browser" ? (o.url ?? "Browser") : t ? WORD[t.state] : o.state === "input" ? "Needs input" : o.state === "stopped" ? "Stopped 1 hour ago" : o.state === "working" ? "Working" : "Open"}</span>{o.tree && <span title={`Worktree ${o.tree}`} className="flex min-w-0 items-center gap-1"><Branch /><span className="truncate">{o.tree}</span></span>}</span></span>{o.state === "input" && <span aria-label="needs you" className="size-2 flex-none rounded-full bg-foreground" />}</button>); })}
        <More n={os.length - few(os, 5, false, (o) => on === "terminal" && at === o.id).length} open={allS} onClick={() => setAllS(!allS)} />
      </div>
      <div className="flex flex-none flex-col gap-2 border-t border-border p-2.5 max-[640px]:px-4 max-[640px]:pb-[calc(18px+env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3 pl-1.5"><UsageChips list={USAGE} side="top" />
          <Pop title="Kaizen on your tailnet" start={scene === "computers"} side="top" align="end" className="w-[300px]" trigger={<button type="button" aria-label={`Kaizen on ${pc}. Switch to another computer`} title="Switch to kaizen on another computer" className="ml-auto flex h-9 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-[14px] hover:bg-muted max-[640px]:h-11 max-[640px]:text-[16px]"><Icon sprite="r" name="desk" className="size-4 flex-none fill-none stroke-current stroke-[1.8] text-muted-foreground" /><span className="min-w-0 truncate">{pc}</span><Icon name="chev" className="size-3.5 flex-none text-muted-foreground" /></button>}>
            {() => <>{!phone && <h3 className="px-3 pb-1 pt-1.5 text-[13px] font-medium text-muted-foreground">Kaizen on your tailnet</h3>}{["Desktop", "Laptop"].map((c) => <button key={c} type="button" aria-pressed={pc === c} onClick={() => setPc(c)} className={cn(row, "min-h-11 text-[14px] max-[640px]:min-h-14 max-[640px]:text-[17px]")}><span className="size-2 flex-none rounded-full bg-success" /><span className="flex-1">{c}</span>{pc === c && <span className="text-[13px] text-muted-foreground max-[640px]:text-[15px]">You are here</span>}</button>)}<Resources pc={pc} /></>}</Pop></div>
      </div>
    </nav>
  );
}

/** What kaizen is doing right now, always at the top of the chat; a press lists it. */
export function Now({ onOpen, className }: { onOpen: (id: string) => void; className?: string }) {
  const own = useKz((s) => s.tasks), opens = useKz((s) => s.opens), load = useKz((s) => s.load), tasks = [...own, ...direct(opens)], w = tasks.filter((t) => t.state === "working"), n = tasks.filter(needs).length;
  if (load !== "ready" || !tasks.length) return null;
  return (
    <PhoneMenu title="Working now" empty="No agent is working." trigger={<button type="button" className={cn("press chrome flex h-8 items-center gap-2 rounded-full border border-border bg-card px-3.5 text-[13px] font-medium shadow-sm max-[640px]:h-11 max-[640px]:text-[15px]", className)}>{w.length ? <Spinner className="size-3.5" /> : <span className="size-2 rounded-full bg-foreground" />}<span className="whitespace-nowrap tabular-nums">{w.length ? `Working on ${w.length} ${w.length > 1 ? "tasks" : "task"}` : n ? "Waiting for you" : "All done"}</span></button>} items={w.map((t) => ({ id: t.id, name: t.title, note: progress(t), mark: <AgentMark agent={t.agent} size="sm" />, run: () => (t.direct === "kaizen" ? showOpen(t.id) : onOpen(t.id)) }))}
      desk={<Popover><PopoverTrigger asChild><button type="button" className={cn("press chrome flex h-8 items-center gap-2 rounded-full border border-border bg-card px-3.5 text-[13px] font-medium shadow-sm max-[640px]:h-11 max-[640px]:text-[15px]", className)}>{w.length ? <Spinner className="size-3.5" /> : <span className="size-2 rounded-full bg-foreground" />}<span className="whitespace-nowrap tabular-nums">{w.length ? `Working on ${w.length} ${w.length > 1 ? "tasks" : "task"}` : n ? "Waiting for you" : "All done"}</span></button></PopoverTrigger>
      <PopoverContent align="center" className="max-h-[60vh] w-[320px] overflow-y-auto p-1.5">{w.length ? w.map((t) => <button key={t.id} type="button" onClick={() => (t.direct === "kaizen" ? showOpen(t.id) : onOpen(t.id))} className={cn(row, "min-h-12 py-1.5")}><AgentMark agent={t.agent} size="sm" /><span className="min-w-0 flex-1 text-[14px]"><b className="block truncate font-medium">{t.title}</b><span className="block truncate text-[13px] text-muted-foreground">{progress(t)}</span></span></button>) : <p className="p-2.5 text-[14px]">No agent is working.</p>}</PopoverContent></Popover>} />
  );
}

/** A pane on the right with an edge you can drag. */
export function Pane({ label, children }: { label: string; children: ReactNode }) {
  const [w, setW] = useState(392), at = useRef<[number, number] | null>(null), fit = (x: number) => Math.max(320, Math.min(560, x));
  return (
    <div role="complementary" aria-label={label} data-pane className="relative flex flex-none border-l border-border" style={{ width: w }}>
      <div role="separator" aria-orientation="vertical" aria-label="Pane width" aria-valuenow={w} tabIndex={0} onKeyDown={(e) => { if (e.key === "ArrowLeft") setW(fit(w + 24)); if (e.key === "ArrowRight") setW(fit(w - 24)); e.stopPropagation(); }}
        onPointerDown={(e) => { at.current = [e.clientX, w]; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => at.current && setW(fit(at.current[1] + at.current[0] - e.clientX))} onPointerUp={() => (at.current = null)} onPointerCancel={() => (at.current = null)}
        className="absolute inset-y-0 -left-1.5 z-10 w-3 cursor-col-resize touch-none" />
      {children}
    </div>
  );
}

// A sideways finger drag that starts where `from` allows; `done` hears how far it went.
function useSwipe(from: (x: number) => boolean, move: (dx: number) => void, done: (dx: number, ms: number) => void) {
  const s = useRef<{ x: number; y: number; t: number; on: boolean } | null>(null);
  return {
    onTouchStart: (e: React.TouchEvent) => { const p = e.touches[0]!; s.current = from(p.clientX) ? { x: p.clientX, y: p.clientY, t: Date.now(), on: false } : null; },
    onTouchMove: (e: React.TouchEvent) => { const p = e.touches[0]!, a = s.current; if (!a) return; const dx = p.clientX - a.x; if (!a.on && Math.abs(p.clientY - a.y) > 12) return void (s.current = null); if (Math.abs(dx) > 10) a.on = true; if (a.on) move(dx); },
    onTouchCancel: () => { if (s.current?.on) done(0, 999); s.current = null; },
    onTouchEnd: (e: React.TouchEvent) => { const a = s.current; s.current = null; if (a?.on) done(e.changedTouches[0]!.clientX - a.x, Date.now() - a.t); },
  };
}
/** A phone page that comes in from the right; a swipe from the left edge takes it back. */
export function Push({ onBack, children, edge }: { onBack: () => void; edge?: boolean; children: ReactNode }) {
  const [dx, setDx] = useState(0), swipe = useSwipe((x) => x < 32, (d) => setDx(Math.max(0, d)), (d, ms) => (d > 110 || (d > 40 && ms < 250) ? onBack() : setDx(0)));
  return <div data-pane className={cn("push absolute inset-0", edge ? "z-40" : "z-20", "flex flex-col bg-background pt-[env(safe-area-inset-top)]", !dx && "slide")} style={dx ? { transform: `translateX(${dx}px)` } : undefined} {...swipe}>{children}</div>;
}

export function Frame({ children, bar, page, menu, onMenu, fold, onFold, onSearch, ...side }: Omit<SideProps, "onFold" | "onFull"> & { children: ReactNode; bar?: ReactNode; page?: ReactNode; menu: boolean; onMenu: (o: boolean) => void; fold: boolean; onFold: (f: boolean) => void; onSearch: () => void }) {
  const phone = usePhone(), full = useKz((s) => s.full), setFull = (f: boolean) => { localStorage.setItem(VIEW, f ? "full" : "simple"); useKz.setState({ full: f ? "home" : "" }); }, [dx, setDx] = useState<number | null>(null), W = Math.min(330, innerWidth * 0.84);
  const swipe = useSwipe((x) => menu || (x < 28 && !document.querySelector("[data-pane],[role=dialog]")), (d) => setDx(Math.max(0, Math.min(W, (menu ? W : 0) + d))), (d, ms) => { setDx(null); if (Math.abs(d) > 90 || (Math.abs(d) > 30 && ms < 250)) onMenu(d > 0); });
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (!(e.ctrlKey || e.metaKey)) return; if (e.key === "b") (e.preventDefault(), onFold(!fold)); if (e.key === "k") (e.preventDefault(), onSearch()); };
    addEventListener("keydown", f); return () => removeEventListener("keydown", f);
  });
  // While you type on a phone the bottom bar makes room for the keyboard. It waits a moment before it returns, so a tap on Send lands.
  const [typing, setTyping] = useState(false), wait = useRef(0);
  const typeOn = (e: { target: EventTarget }) => { if ((e.target as HTMLElement).matches("textarea,input:not([type=file])")) (clearTimeout(wait.current), setTyping(true)); };
  const typeOff = () => { clearTimeout(wait.current); wait.current = window.setTimeout(() => setTyping(false), 200); };
  // The switch keeps its place in Full: in the side menu over the gear. Today's phone has no side menu, so it is beside the title.
  if (full) {
    const k = phone ? innerWidth / 390 : Math.max(innerWidth / 1440, innerHeight / 900);
    return (
      <Shell>
        <div className="relative min-h-0 w-full flex-1 overflow-hidden"><img alt="Today's kaizen, with every page it has now" src={`../../_base/${full === "settings" ? "settings" : "full"}-${phone ? 390 : 1440}.png`} className="size-full object-cover object-left-top" />
          <div className="absolute" style={phone ? { top: 4, right: 16, width: 150 } : { left: 12 * k, width: 256 * k, top: Math.min(806 * k, innerHeight - 84) }}><Segmented label="View" value="full" options={[{ id: "simple", label: "Simple" }, { id: "full", label: "Full" }]} onChange={(v) => v === "simple" && setFull(false)} className="flex w-full [&>*]:flex-1 max-[640px]:[&>*]:min-h-11" /></div></div>
      </Shell>
    );
  }
  if (phone) {
    const x = dx ?? (menu ? W : 0);
    return (
      <Shell>
        <div className="relative min-h-0 flex-1 overflow-hidden bg-card" data-swipe {...swipe}>
          <div className="absolute inset-y-0 left-0 pt-[env(safe-area-inset-top)]" style={{ width: W }} inert={!menu}><Side {...side} onFull={() => setFull(true)} /></div>
          <div className={cn("absolute inset-0 flex flex-col overflow-hidden bg-background pt-[env(safe-area-inset-top)] shadow-md", dx === null && "slide")} style={{ transform: x ? `translateX(${x}px)` : undefined, borderRadius: x ? 36 : 0 }}>
            <div className="flex min-h-0 flex-1 flex-col" inert={menu} onFocus={typeOn} onBlur={typeOff}>{children}{typing ? <div className="h-2.5 flex-none" /> : bar}</div>
            {page}
            <Look />
            {menu && <button type="button" aria-label="Close the menu" onClick={() => onMenu(false)} className="absolute inset-0 z-30 bg-black/45" />}
          </div>
        </div>
      </Shell>
    );
  }
  return (
    <Shell>
      {!fold && <div className="w-[264px] flex-none border-r border-border bg-card"><Side {...side} onFold={() => onFold(true)} onFull={() => setFull(true)} /></div>}
      <div role="main" className="flex min-w-0 flex-1 bg-background">{children}</div>{page}
    </Shell>
  );
}
/** The top line over a page: the menu's button when it is folded away, what kaizen is doing in the middle. */
export function Top({ fold, onFold, title, onOpen, right, mid }: { fold: boolean; onFold: (f: boolean) => void; title?: ReactNode; onOpen: (id: string) => void; right?: ReactNode; mid?: ReactNode }) {
  return <header className="chrome grid h-[52px] flex-none grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-3"><div className="flex min-w-0 items-center gap-1">{fold && <IconButton icon="side" label="Show the menu" onClick={() => onFold(false)} />}<h1 className="truncate pl-2 text-[15px] font-semibold">{title}</h1></div>{mid ?? <Now onOpen={onOpen} />}<div className="flex justify-end">{right}</div></header>;
}
