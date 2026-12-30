// What kaizen has open beside the chat: agents, terminals and a browser, as tabs with one + to add another. The browser
// shows the app being built; Comment points at a part of it and tells the agent. Also the picture a finished task shows.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@lib/core";
import { AgentMark } from "@components/task";
import { IconButton } from "@components/shared";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Icon, NativeSelect, Popover, PopoverContent, PopoverTrigger, Spinner } from "@web/ui";
import { Answers, PhoneMenu, Pop, usePhone } from "./bits.tsx";
import { Editor } from "./editor.tsx";
import { Panes } from "./panes.tsx";
import { Push } from "./shell.tsx";
import { Edit } from "./chat.tsx";
import { answerOpen, askTask, change, closeOpen, openNew, revise, scene, showOpen, siteOf, typeIn, useKz, type Msg, type Open, type Task } from "./data.ts";

export const OpenMark = ({ o }: { o: Pick<Open, "kind"> }) => (o.kind === "claude" || o.kind === "codex" ? <AgentMark agent={o.kind} size="sm" /> : <Icon name={o.kind === "shell" ? "term" : o.kind === "editor" ? "pen" : "link"} className="mx-0.5 size-4 flex-none text-muted-foreground" />);
const KINDS = [["claude", "Claude", "agent, no task"], ["codex", "Codex", "agent, no task"], ["shell", "Terminal", "in the project's folder"], ["browser", "Browser", "the app on this computer"], ["editor", "Editor", "the project's files"]] as const;
/** The worktrees a project has: a second copy of its folder on its own branch, so two agents do not touch each other's files. */
export const Branch = ({ className }: { className?: string }) => <svg viewBox="0 0 24 24" aria-hidden="true" className={cn("size-3.5 flex-none fill-none stroke-current stroke-2", className)} strokeLinecap="round" strokeLinejoin="round"><circle cx="6" cy="6" r="2" /><circle cx="6" cy="18" r="2" /><circle cx="18" cy="8" r="2" /><path d="M6 8v8M18 10c0 4-6 3-12 6" /></svg>;
const NEW = "+new", slug = (x: string) => x.trim().toLowerCase().replace(/[^a-z0-9/]+/g, "-").replace(/^-|-$/g, "");
/** `after` runs once the new session is open: the split buttons put it beside the pane in use. */
export function AddMenu({ project, start, icon = "plus", label: name0 = "New agent, terminal, browser or editor", end, after }: { project?: string | null; start?: boolean; icon?: string; label?: string; end?: boolean; after?: () => void }) {
  const { projects, opens, tasks } = useKz(), [picked, setP] = useState<string | null>(scene === "nohome" ? "" : null), [tree, setTree] = useState(scene === "worktree" ? "invoice-pdf" : ""), [name, setName] = useState("");
  const p = picked ?? project ?? projects[0] ?? "", trees = [...new Set([...tasks, ...opens].filter((x) => x.project === p && x.tree).map((x) => x.tree!))], branch = tree === NEW ? slug(name) : tree, small = "text-[12px] text-muted-foreground max-[640px]:text-[14px]";
  return (
    <Pop title={after ? name0 : "New session"} start={start} align={end ? "end" : "start"} className="w-[288px]" trigger={<IconButton size="sm" icon={icon} label={name0} className="max-[640px]:size-11" />}>
      {(close) => { const go = (f: () => void) => () => (close(), f(), after?.()); return <>
        <div className="flex flex-col gap-2 border-b border-border px-2 pb-3 pt-1 max-[640px]:px-3">
          <label className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-2"><span className={small}>Project</span><NativeSelect className="min-[641px]:[&>select]:h-9 min-[641px]:[&>select]:text-[14px]" aria-label="Project for the new session" value={p} onChange={(e) => (setP(e.target.value), setTree(""))}>{projects.map((x) => <option key={x}>{x}</option>)}<option value="">No project</option></NativeSelect></label>
          {p && <label className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-2"><span className={small}>Work in</span><NativeSelect className="min-[641px]:[&>select]:h-9 min-[641px]:[&>select]:text-[14px]" aria-label="Work in" value={tree} onChange={(e) => setTree(e.target.value)}><option value="">Project folder</option>{trees.map((x) => <option key={x} value={x}>{x}, worktree</option>)}<option value={NEW}>New worktree</option></NativeSelect></label>}
          {p && tree && <p className={cn(small, "flex items-start gap-2 text-pretty")}><Branch className="mt-0.5" />A separate copy on its own branch. Other agents do not touch it.</p>}
          {p && tree === NEW && <input autoFocus value={name} onChange={(e) => setName(e.target.value)} aria-label="Branch name" placeholder="Branch name" className="h-9 rounded-md bg-muted px-2.5 text-[14px] outline-none max-[640px]:h-11 max-[640px]:text-[16px]" />}
        </div>
        <div className="pt-1.5">{KINDS.filter(([k]) => p || k !== "editor").map(([k, label, note]) => <button key={k} type="button" disabled={tree === NEW && !branch} onClick={go(() => openNew(k, p, undefined, undefined, undefined, branch || undefined))} className="flex min-h-10 w-full items-center gap-3 rounded-md px-2.5 text-left text-[14px] hover:bg-muted disabled:opacity-40 max-[640px]:min-h-14 max-[640px]:px-3 max-[640px]:text-[17px]"><OpenMark o={{ kind: k }} /><span className="flex-1">{label}</span><span className={small}>{p ? note : k === "shell" ? "in your home folder" : note}</span></button>)}
          {p && <button type="button" onClick={go(() => (openNew("shell", p, undefined, undefined, undefined, branch || undefined), typeIn(useKz.getState().at, "bun run dev"), openNew("browser", p)))} className="flex min-h-10 w-full items-center gap-3 rounded-md px-2.5 text-left text-[14px] hover:bg-muted max-[640px]:min-h-14 max-[640px]:px-3 max-[640px]:text-[17px]"><Icon name="play" className="mx-0.5 size-4 flex-none text-muted-foreground" /><span className="flex-1">Run app</span><span className={small}>start it and open it</span></button>}</div></>; }}
    </Pop>
  );
}

// The sample app. Sized in em, so the same page is a small picture or a full browser. It is the user's app: its own look.
const line = "1px solid #e4e4e0";
export function Site({ url }: { url: string }) {
  const part = (name: string) => ({ "data-testid": name.toLowerCase().replaceAll(" ", "-") }), orders = url.includes("4000"), menu = url.includes("/menu"), receipt = url.includes("/receipts"), checkout = url.includes("/checkout");
  const rows = orders ? [["#12480", "Rina", "Rp 84.000"], ["#12479", "Budi", "Rp 126.000"], ["#12478", "Sari", "Rp 45.000"], ["#12477", "Joko", "Rp 210.000"]] : [["Kopi susu", "2", "Rp 36.000"], ["Nasi goreng", "1", "Rp 28.000"], ["Es teh", "2", "Rp 12.000"]];
  return (
    <div style={{ background: menu ? "#161614" : "#fff", color: menu ? "#f2f1ec" : "#1b1b18", minHeight: "100%", padding: "2em", fontFamily: "Georgia, serif" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1em" }}><b {...part("shop logo")} style={{ fontSize: "1.3em" }}>{orders ? "Orders" : "Kedai Pagi"}</b>{!orders && !menu && <span {...part(checkout ? "Checkout button" : receipt ? "Print button" : "Download button")} style={{ background: "#1f5f3f", color: "#fff", padding: ".55em 1em", borderRadius: ".4em", fontSize: ".95em" }}>{checkout ? "Checkout" : receipt ? "Print" : "Download PDF"}</span>}{orders && <span style={{ fontSize: ".95em" }}>0.2 seconds</span>}</div>
      <p {...part("title")} style={{ fontSize: "1.9em", margin: ".9em 0 .5em" }}>{orders ? "Search: kopi" : menu ? "Menu" : receipt ? "Receipt 1042" : checkout ? "Your order" : "Invoice 1042"}</p>
      <div {...part("item list")} style={{ borderTop: menu ? "1px solid #3a3a36" : line }}>{rows.map((r) => <div key={r[0]} style={{ display: "grid", gridTemplateColumns: "1fr 4em 7em", padding: ".7em 0", borderBottom: menu ? "1px solid #3a3a36" : line }}><span>{r[0]}</span><span>{menu ? "" : r[1]}</span><span style={{ textAlign: "right" }}>{r[2]}</span></div>)}</div>
      {!orders && !menu && <p {...part("total")} style={{ textAlign: "right", fontSize: "1.15em", margin: "1em 0 0" }}>Tax Rp 8.360<br /><b>Total Rp 84.360</b></p>}
      {receipt && <p {...part("daily total")} style={{ display: "flex", justifyContent: "space-between", margin: "1em 0 0", padding: ".7em .9em", background: "#eef5f0", borderRadius: ".4em" }}><span>Sold today</span><b>Rp 3.482.000</b></p>}
    </div>
  );
}
/** The picture kaizen took of a finished result; a press opens the real page (on a phone over the task). */
export function Shot({ t, from }: { t: Pick<Task, "title" | "project"> & { id?: string }; from?: Msg }) {
  const phone = usePhone(), url = from?.edit?.url ?? siteOf(t);
  return (
    <button type="button" aria-label="Open the page" onClick={() => (phone ? useKz.setState({ look: { id: "look", project: t.project, task: from ? undefined : t.id, msg: from?.id, url } }) : openNew("browser", t.project, t.id, from))} className="press mb-3 block w-full overflow-hidden rounded-lg border border-border text-left [container-type:inline-size]">
      <span aria-hidden="true" className={cn("pointer-events-none block overflow-hidden", !from && "h-[40cqw] max-h-[150px]")} style={{ fontSize: from ? "2.6cqw" : "2.3cqw" }}><Site url={url} /></span>
      <span className="flex h-9 items-center gap-2 border-t border-border bg-card px-3 text-[13px] text-foreground max-[640px]:h-11 max-[640px]:text-[15px]"><Icon name="link" className="size-4 text-muted-foreground" /><span className="min-w-0 flex-1 truncate text-muted-foreground">{url}</span><b className="font-medium">Open</b></span>
    </button>
  );
}

type Page = Pick<Open, "id" | "project" | "task" | "msg" | "url">;
type Note = { n: number; kind: string; comment: string; text?: string; tag?: string; items?: string[]; selected?: string; crop?: string; [k: string]: unknown };
const MODES = [["element", "a-pick", "Element"], ["text", "a-text", "Text"], ["multi", "a-multi", "Several"], ["area", "a-area", "Area"]] as const;
const about = (n: Note) => (n.kind === "area" ? "An area" : n.items && n.items.length > 1 ? `${n.items.length} parts` : `“${(n.selected || n.text || n.tag || "").slice(0, 40)}”`);
/** The page in a frame with kaizen's own annotator in it (web/annotate, the script the Browser tab uses today). */
function useAnnotator(start: boolean) {
  const [body, setBody] = useState<HTMLElement | null>(null), frame = useRef<HTMLIFrameElement>(null), [on, setOn] = useState(start), [mode, setMode] = useState("element"), [pause, setPause] = useState(false), [hide, setHide] = useState(false), [notes, setNotes] = useState<Note[]>([]), last = useRef(0);
  const say = (m: object) => frame.current?.contentWindow?.postMessage({ kz: 1, t: "demo", ...m }, "*");
  const load = () => { const d = frame.current!.contentDocument!; if (d.querySelector("script")) return; setBody(d.body); const x = d.createElement("script"); x.src = new URL("../../_base/annotate.js?t=demo", location.href).href; d.head.append(x);
    // A finger draws an area as a mouse does.
    const m = (type: string, e: TouchEvent) => { if (!area.current) return; e.preventDefault(); const p = e.changedTouches[0]!; e.target!.dispatchEvent(new (d.defaultView as any).MouseEvent(type, { bubbles: true, composed: true, cancelable: true, clientX: p.clientX, clientY: p.clientY, button: 0 })); };
    for (const [a, b] of [["touchstart", "mousedown"], ["touchmove", "mousemove"], ["touchend", "mouseup"]] as const) d.addEventListener(a, (e) => m(b, e as TouchEvent), { passive: false }); };
  const area = useRef(false), boxed = useRef(false); area.current = on && mode === "area" && !boxed.current;
  const push = () => { say({ type: "config", cfg: { on, mode, pause, hide, block: true, color: "#3c82f7", components: true } }); say({ type: "markers", list: notes }); };
  useEffect(push, [on, mode, pause, hide, notes]);
  useEffect(() => {
    const f = (e: MessageEvent) => {
      const m = e.data; if (e.source !== frame.current?.contentWindow || m?.kz !== 1 || m.t !== "demo" || !m.out) return;
      if (m.type === "ready") push();
      if (m.type === "note") setNotes((s) => [...s, { ...m.note, n: ++last.current }]);
      if (m.type === "key") { if (m.key === "esc") setOn(false); if (m.key === "toggle") setOn((x) => !x); if (m.key === "p") setPause((x) => !x); if (m.key === "h") setHide((x) => !x); if (m.key === "x") setNotes([]); }
    };
    addEventListener("message", f); return () => removeEventListener("message", f);
  });
  return { frame, load, body, on, setOn, mode, setMode, pause, setPause, hide, setHide, notes, setNotes };
}
function Bar({ a, onSend }: { a: ReturnType<typeof useAnnotator>; onSend: () => void }) {
  const copy = () => navigator.clipboard?.writeText(a.notes.map((n) => `${n.n}. ${about(n)}: ${n.comment}`).join("\n")).catch(() => {}), tool = "press flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium text-muted-foreground hover:bg-muted max-[640px]:size-11 max-[640px]:justify-center max-[640px]:px-0";
  const tools: [string, () => void][] = [[a.pause ? "Let animations run" : "Freeze animations", () => a.setPause(!a.pause)], [a.hide ? "Show the numbers" : "Hide the numbers", () => a.setHide(!a.hide)], ["Copy comments", copy], ["Remove all comments", () => a.setNotes([])]];
  return (
    <div role="toolbar" aria-label="Comment on the page" className="chrome flex flex-none items-center gap-0.5 border-t border-border bg-card p-2">
      {MODES.map(([id, icon, name]) => <button key={id} type="button" aria-label={name} aria-pressed={a.mode === id} onClick={() => a.setMode(id)} className={cn(tool, a.mode === id && "bg-muted text-foreground")}><Icon name={icon} className="size-[18px]" /><span className="max-[640px]:hidden">{name}</span></button>)}
      <PhoneMenu title="Comments" trigger={<IconButton icon="more" label="More tools" className="max-[640px]:size-11" />} items={tools.map(([name, run]) => ({ id: name, name, run }))} desk={<DropdownMenu><DropdownMenuTrigger asChild><IconButton icon="more" label="More tools" className="max-[640px]:size-11" /></DropdownMenuTrigger><DropdownMenuContent align="start">{tools.map(([x, f]) => <DropdownMenuItem key={x} onSelect={f}>{x}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>} />
      <span className="flex-1" />
      {!!a.notes.length && <Popover><PopoverTrigger asChild><button type="button" className={cn(tool, "tabular-nums max-[640px]:w-auto max-[640px]:px-2")}>{a.notes.length}<Icon name="note" className="size-[18px]" /><span className="sr-only">comments</span></button></PopoverTrigger><PopoverContent align="end" side="top" className="w-[320px] p-2">{a.notes.map((n) => <div key={n.n} className="flex items-start gap-2.5 border-b border-border/60 p-2 text-[14px] last:border-0"><b className="tabular-nums">{n.n}</b><span className="min-w-0 flex-1"><span className="block truncate text-[13px] text-muted-foreground">{about(n)}</span>{n.comment}{n.crop && <img alt="" src={n.crop} className="mt-1.5 max-h-16 max-w-full rounded-sm border border-border" />}</span><IconButton size="sm" icon="x" label={`Remove comment ${n.n}`} onClick={() => a.setNotes(a.notes.filter((x) => x !== n))} /></div>)}</PopoverContent></Popover>}
      <Button variant="primary" className="press h-9 px-4 max-[640px]:h-11" disabled={!a.notes.length} onClick={onSend}>Send</Button>
    </div>
  );
}
export function Browser({ o, start, onClose }: { o: Page; start?: boolean; onClose?: () => void }) {
  const [url, setUrl] = useState(o.url ?? ""), [at, setAt] = useState(o.url ?? ""), projects = useKz((s) => s.projects), a = useAnnotator(!!start), [mine, setMine] = useState(o.msg);
  const t = useKz((s) => s.tasks.find((x) => x.id === o.task)), msg = useKz((s) => s.chat.find((m) => m.id === mine)), runs = at.includes("localhost:5173") || at.includes("localhost:4000"), go = (u: string) => (setUrl(u), setAt(u));
  const send = () => { const say = a.notes.length === 1 ? `${about(a.notes[0]!)}: ${a.notes[0]!.comment}` : a.notes.map((n) => `${n.n}. ${about(n)}: ${n.comment}`).join("\n"); if (t?.ask === "result") revise(t.id, say); else if (t) askTask(t.id, say); else setMine(change(say, o.project, at)); a.setNotes([]); a.setOn(false); };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <form onSubmit={(e) => (e.preventDefault(), go(url))} className="chrome flex h-12 flex-none items-center gap-1 border-b border-border px-2 max-[640px]:h-14">{onClose && <IconButton icon="x" label="Close the page" className="size-11" onClick={onClose} />}<IconButton icon="chev" label="Back" className="[&_svg]:rotate-90 max-[640px]:hidden" onClick={() => go(o.url ?? "")} />
        <input value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Address" placeholder="localhost:3000" className="h-8 min-w-0 flex-1 rounded-md bg-muted px-3 text-[13px] outline-none max-[640px]:h-10 max-[640px]:text-[16px]" />
        {runs && <Button type="button" aria-pressed={a.on} className={cn("press max-[640px]:h-11", a.on && "bg-primary text-primary-foreground")} onClick={() => a.setOn(!a.on)}><Icon name="pen" className="size-4" />Comment</Button>}</form>
      {runs ? <><iframe ref={a.frame} title={`The page at ${at}`} srcDoc="<!doctype html><html><head></head><body style='margin:0;font-size:16px;background:#fff'></body></html>" onLoad={a.load} className="min-h-0 w-full flex-1 border-0 bg-white" />{a.body && createPortal(<Site url={at} />, a.body)}</>
        : <div className="grid flex-1 place-content-center justify-items-center gap-3 p-6 text-center text-[15px] max-[640px]:text-[17px]"><p>{at ? `Nothing is running at ${at}.` : "Which app do you want to see?"}</p>{projects.slice(0, 2).map((p) => <Button key={p} className="press h-10 max-[640px]:h-11" onClick={() => go(siteOf({ project: p }))}><Icon name="play" className="size-4" />Run {p}</Button>)}</div>}
      {a.on && runs ? <Bar a={a} onSend={send} /> : msg ? <div className="flex-none border-t border-border px-4 py-3"><Edit m={msg} bare /></div>
        : t && onClose ? <div className="flex-none border-t border-border px-4 py-3 text-[16px]">{t.ask || t.pending ? <Answers t={t} wide onRevise={onClose} /> : <p role="status" className="flex min-h-11 items-center gap-2">{t.state === "working" && <Spinner className="size-4" />}{t.line}</p>}</div> : null}
    </div>
  );
}
/** On a phone the page comes over the task, with the same answers under it. */
export function Look() {
  const look = useKz((s) => s.look), close = () => useKz.setState({ look: null });
  return look && <Push onBack={close} edge><div role="dialog" aria-label="The page" className="flex min-h-0 flex-1 flex-col pb-[env(safe-area-inset-bottom)]"><Browser o={look} onClose={close} /></div></Push>;
}
function Screen({ o }: { o: Open }) {
  const [v, setV] = useState("");
  return (
    <>
      <pre role="log" aria-label={o.title} className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap p-4 font-mono text-[13px] leading-relaxed max-[640px]:text-[14px]">{o.lines.join("\n")}{"\n"}<span className="inline-block h-4 w-2 translate-y-0.5 bg-foreground" /></pre>
      {o.ask && <div className="flex flex-none gap-2 px-3 pb-2">{o.ask.map((a, i) => <Button key={a} variant={i ? undefined : "primary"} className="press h-10 px-5 max-[640px]:h-11 max-[640px]:flex-1" onClick={() => answerOpen(o.id, a)}>{a}</Button>)}</div>}
      <form onSubmit={(e) => { e.preventDefault(); if (v.trim()) (typeIn(o.id, v.trim()), setV("")); }} className="m-3 mt-0 flex h-11 flex-none items-center rounded-[14px] border border-border bg-card px-3 focus-within:border-muted-foreground"><input value={v} onChange={(e) => setV(e.target.value)} aria-label={`Type in ${o.title}`} placeholder={o.kind === "shell" ? "Type a command" : "Type to this agent"} className="min-w-0 flex-1 bg-transparent font-mono text-[13px] outline-none max-[640px]:text-[16px]" /></form>
    </>
  );
}
const Body = ({ o, point }: { o: Open; point?: boolean }) => (o.kind === "editor" ? <Editor key={o.id + o.file} o={o} /> : o.kind === "browser" ? <Browser key={o.id} o={o} start={point} /> : <Screen key={o.id} o={o} />);
/** Tabs and split panes, as in Full (panes.tsx). */
export const Terminals = ({ point }: { point?: boolean }) => <Panes body={(o) => <Body o={o} point={point} />} />;
/** What the page is called: a browser is not a terminal. */
export const useOpenName = () => useKz((s) => (s.opens.find((o) => o.id === s.at)?.kind === "browser" ? "Browser" : s.opens.find((o) => o.id === s.at)?.kind === "editor" ? "Editor" : "Terminal"));
