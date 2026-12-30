// The run behind a task: Explore, Plan, Review with the findings you can have fixed, Changes, what it left to do and your
// notes, each a row that opens. Also the task's own menu, its pull request, and how a task runs (agent, account, Lite or Full).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@lib/core";
import { IconButton, Segmented } from "@components/shared";
import { Button, Checkbox, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Icon, Input, NativeSelect, Spinner, Switch } from "@web/ui";
import { PhoneMenu, Ship } from "./bits.tsx";
import { discard, dropTask, fix, laterTask, openNew, patch, scene, setPrefs, useKz, type Opts, type Task } from "./data.ts";

/** Brings a part into view inside its own scroller only. scrollIntoView would also move the page around the prototype. */
export function reveal(el: HTMLElement | null) { const p = el?.closest<HTMLElement>(".overflow-y-auto"); if (!el || !p) return; const a = el.getBoundingClientRect(), b = p.getBoundingClientRect(); if (a.bottom > b.bottom) p.scrollTop += Math.min(a.bottom - b.bottom, a.top - b.top); else if (a.top < b.top) p.scrollTop += a.top - b.top; }
export const Full = ({ children, to = "home" }: { children: ReactNode; to?: "home" | "settings" }) => (
  <button type="button" onClick={() => useKz.setState({ full: to })} className="flex min-h-11 w-full items-center gap-3 py-2 text-left text-muted-foreground hover:text-foreground max-[640px]:min-h-[52px]"><span className="min-w-0 flex-1">{children}</span><span className="flex-none text-[13px] max-[640px]:text-[15px]">Open in Full</span></button>
);
const HUNK: Record<string, string[]> = {
  "src/invoice/page.tsx": ["   <h1>Invoice {order.id}</h1>", "-  <a href={order.url}>Print</a>", "+  <button onClick={() => downloadPdf(order)}>", "+    Download PDF", "+  </button>"],
  "src/invoice/pdf.ts": ["+export async function downloadPdf(order) {", "+  const page = await draw(order);", "+  page.save(`invoice-${order.id}.pdf`);", "+}"],
  "test/invoice.test.ts": ['+test("a long shop name fits", async () => {', "+  const pdf = await draw(longName);", "+  expect(pdf.pages).toBe(1);", "+});"],
};
export const Lines = ({ of }: { of: string[] }) => (
  <pre className="overflow-x-auto rounded-md border border-border bg-background py-2 font-mono text-[12px] leading-relaxed max-[640px]:text-[13px]">{of.map((l, i) => <span key={i} className={cn("block w-fit min-w-full px-3", l[0] === "+" && "bg-success/10 text-success", l[0] === "-" && "bg-danger/10 text-danger")}>{l || " "}</span>)}</pre>
);

/** The review's findings: all ticked at first, as today. Untick some, or none. */
function Findings({ t }: { t: Task }) {
  const open = t.found!.filter((f) => !f.fixed), [off, setOff] = useState<string[]>([]), picks = open.filter((f) => !off.includes(f.text)), all = picks.length === open.length;
  return (
    <div className="flex flex-col gap-1">
      {t.found!.map((f) => (
        <label key={f.text} className={cn("flex min-h-9 items-start gap-3 py-1.5 max-[640px]:min-h-11", f.fixed && "text-muted-foreground")}>
          <Checkbox checked={f.fixed || !off.includes(f.text)} disabled={f.fixed || t.state !== "review"} onCheckedChange={(v) => setOff(v === true ? off.filter((x) => x !== f.text) : [...off, f.text])} aria-label={f.text} className="mt-[3px] flex-none" />
          <span className="min-w-0 flex-1 text-pretty">{f.text}</span><span className="flex-none text-[13px] text-muted-foreground max-[640px]:text-[15px]">{f.fixed ? "Fixed" : f.size}</span>
        </label>))}
      {!!open.length && t.state === "review" && !t.pending && <div className="flex justify-between gap-2 pt-2"><Button variant="ghost" className="press max-[640px]:h-11" onClick={() => setOff(all ? open.map((f) => f.text) : [])}>{all ? "Select none" : "Select all"}</Button><Button className="press max-[640px]:h-11" disabled={!picks.length} onClick={() => fix(t.id, picks.map((f) => f.text))}>{all ? "Fix all" : `Fix ${picks.length} selected`}</Button></div>}
    </div>
  );
}
function Changes({ t }: { t: Task }) {
  const [open, setOpen] = useState(scene === "changes" ? "src/invoice/page.tsx" : "");
  return (
    <div className="flex flex-col gap-1">
      {t.files!.map(([f, a, d]) => (
        <div key={f}>
          <button type="button" aria-expanded={open === f} onClick={() => setOpen(open === f ? "" : f)} className="flex min-h-9 w-full items-center gap-2.5 text-left font-mono text-[13px] max-[640px]:min-h-11 max-[640px]:text-[14px]"><Icon name="chev" className={cn("size-3.5 flex-none text-muted-foreground", open !== f && "-rotate-90")} /><span className="min-w-0 flex-1 truncate">{f}</span><span className="tabular-nums text-success">+{a}</span>{!!d && <span className="tabular-nums text-danger">−{d}</span>}</button>
          {open === f && <div className="flex flex-col gap-2 pb-3"><Lines of={HUNK[f] ?? ["+" + t.title]} /><div className="flex gap-2"><Button className="press max-[640px]:h-11" onClick={() => openNew("editor", t.project, undefined, undefined, f)}>Edit</Button>{t.ship !== "done" && <Button variant="ghost" className="press text-danger max-[640px]:h-11" onClick={() => discard(t.id, f)}>Discard</Button>}</div></div>}
        </div>))}
      {!t.files!.length && <p className="text-muted-foreground">Nothing changed.</p>}
      <Full>Pick files one by one</Full>
    </div>
  );
}
function Left({ t }: { t: Task }) {
  return <ul className="flex flex-col">{t.left!.map((x) => <li key={x} className="flex min-h-11 items-center gap-3"><span className="min-w-0 flex-1 text-pretty">{x}</span><Button className="press max-[640px]:h-11" onClick={() => laterTask(t.id, x)}>Make task</Button></li>)}</ul>;
}
function Notes({ t }: { t: Task }) {
  const [v, setV] = useState("");
  return (
    <div className="flex flex-col gap-2">
      {t.notes?.map((x) => <div key={x} className="flex items-start gap-3"><Icon name="note" className="mt-1 size-4 flex-none text-muted-foreground" /><span className="min-w-0 flex-1 text-pretty">{x}</span><IconButton size="sm" icon="x" label={`Remove note: ${x}`} className="max-[640px]:size-11" onClick={() => patch(t.id, { notes: t.notes!.filter((y) => y !== x) })} /></div>)}
      <form onSubmit={(e) => { e.preventDefault(); if (v.trim()) (patch(t.id, { notes: [...(t.notes ?? []), v.trim()] }), setV("")); }}><Input value={v} onChange={(e) => setV(e.target.value)} aria-label="Add a note" placeholder="Something the agent should know" className="h-10 text-[14px] max-[640px]:h-11 max-[640px]:text-[16px]" /></form>
    </div>
  );
}
const Ticks = ({ of }: { of: string[] }) => <ol className="flex flex-col gap-2 text-muted-foreground">{of.map((x) => <li key={x} className="flex gap-3"><Icon name="check" className="mt-1 size-4 flex-none text-success" /><span className="min-w-0 text-pretty">{x}</span></li>)}</ol>;

const START: Record<string, string> = { findings: "Review", changes: "Changes", backlog: "Left to do", runnotes: "Notes" };
export function Details({ t }: { t: Task }) {
  const [open, setOpen] = useState(START[scene] ?? ""), here = useRef<HTMLDivElement>(null), over = t.state === "review" || t.state === "done", todo = t.found?.filter((f) => !f.fixed).length ?? 0;
  useEffect(() => { if (open) reveal(here.current); }, [open]);
  if (t.direct) return null;
  const rows: [string, ReactNode, ReactNode?][] = [];
  if (t.brief && t.ask !== "explore") rows.push(["Explore", <Ticks of={t.brief.map(([k, v]) => `${k}: ${v}`)} />]);
  if (over && t.plan) rows.push(["Plan", <Ticks of={t.plan} />]);
  if (over && t.files) rows.push(["Review", <div className="flex flex-col gap-3"><Ticks of={t.review ?? [`${t.tests ?? 44} tests pass`, "No problems found"]} />{t.found && <Findings t={t} />}</div>, todo ? `${todo} open` : undefined]);
  if (over && t.files) rows.push(["Changes", <Changes t={t} />, t.files.length]);
  if (t.left?.length) rows.push(["Left to do", <Left t={t} />, t.left.length]);
  rows.push(["Notes", <Notes t={t} />, t.notes?.length]);
  return (
    <div className="flex flex-col border-t border-border">{rows.map(([name, body, n]) => (
      <div key={name} ref={open === name ? here : undefined} className="border-b border-border">
        <button type="button" aria-expanded={open === name} onClick={() => setOpen(open === name ? "" : name)} className="flex min-h-11 w-full items-center gap-3 text-left font-medium max-[640px]:min-h-[52px]"><span className="flex-1">{name}</span>{!!n && <span className="text-[13px] font-normal tabular-nums text-muted-foreground max-[640px]:text-[15px]">{n}</span>}<Icon name="chev" className={cn("size-4 text-muted-foreground", open !== name && "-rotate-90")} /></button>
        {open === name && <div className="pb-4">{body}</div>}
      </div>))}</div>
  );
}

/** After an approved result: the commit message, Commit & push, and for work in its own worktree the pull request. */
export function Send({ t }: { t: Task }) {
  const [sure, setSure] = useState(false), [busy, setBusy] = useState(false), b = "press max-[640px]:h-11";
  const pr = (p: Task["pr"], line: string) => { setBusy(true); setTimeout(() => (patch(t.id, { pr: p, line }), setBusy(false), setSure(false)), 900); };
  if (!t.ship) return null;
  const done = t.ship === "done";
  return (
    <div className="flex flex-col gap-3">
      {t.ship === "no" && t.commit !== undefined && <label className="flex flex-col gap-1.5"><span className="text-[13px] text-muted-foreground max-[640px]:text-[15px]">Commit message</span><Input value={t.commit} onChange={(e) => patch(t.id, { commit: e.target.value })} className="h-10 text-[14px] max-[640px]:h-11 max-[640px]:text-[16px]" /></label>}
      <div className="flex flex-wrap items-center gap-2">
        <Ship t={t} />
        {done && !t.pr && <span className="flex w-full items-center gap-2"><Icon name="check" className="size-4 text-success" />Pushed to {t.tree ?? "main"}</span>}
        {busy ? <span role="status" className="flex h-9 items-center gap-2"><Spinner className="size-4" />Asking GitHub</span>
          : done && t.tree && (!t.pr ? <><Button variant="primary" className={b} onClick={() => pr("open", "Pull request open")}>Create PR</Button><Button className={b} onClick={() => pr("draft", "Draft pull request")}>Draft PR</Button></>
            : <><span className="flex w-full items-center gap-2"><Icon name={t.pr === "merged" ? "check" : "link"} className={cn("size-4", t.pr === "merged" ? "text-success" : "text-muted-foreground")} />Pull request 12, {t.pr === "draft" ? "draft" : t.pr === "open" ? "open, checks pass" : "merged into main"}</span>
              {t.pr === "draft" && <Button className={b} onClick={() => pr("open", "Pull request open")}>Mark ready</Button>}
              {t.pr === "open" && (sure ? <><span className="w-full text-pretty text-muted-foreground">This puts the work in main and removes its worktree.</span><Button className={b} onClick={() => setSure(false)}>Cancel</Button><Button variant="primary" className={b} onClick={() => pr("merged", "Merged into main")}>Merge</Button></> : <Button variant="primary" className={b} onClick={() => setSure(true)}>Merge PR</Button>)}</>)}
      </div>
    </div>
  );
}

/** The three dots of one task. What cannot be undone by hand comes back with Undo. */
export function TaskMenu({ t, onEdit, onGone }: { t: Task; onEdit: () => void; onGone: () => void }) {
  const fresh = ["todo", "next", "scheduled"].includes(t.state), items = [
    { id: "edit", name: "Edit", run: onEdit },
    fresh ? { id: "drop", name: "Delete", run: () => (onGone(), dropTask(t.id, "Task deleted")) } : t.state === "done" ? { id: "again", name: "Run again or archive", note: "Opens in Full", run: () => useKz.setState({ full: "home" }) } : { id: "drop", name: "Abandon", run: () => (onGone(), dropTask(t.id, "Task abandoned")) },
  ], dots = <IconButton icon="more" label="Task menu" />;
  return <PhoneMenu title={t.title} trigger={dots} start={scene === "taskmenu"} items={items} desk={<DropdownMenu defaultOpen={scene === "taskmenu"}><DropdownMenuTrigger asChild>{dots}</DropdownMenuTrigger><DropdownMenuContent align="end">{items.map((x) => <DropdownMenuItem key={x.id} onSelect={x.run}>{x.name}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>} />;
}

/** Yolo lets an agent run every command without asking, so turning it on for every task asks once, as today. */
export function YoloSure({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  return <div role="alertdialog" aria-label="Turn on Yolo for every task" className="flex flex-col gap-3 rounded-md bg-muted p-3"><p className="text-pretty">Agents will run every command without asking you, in every new task.</p><div className="flex justify-end gap-2"><Button className="press max-[640px]:h-11" onClick={onNo}>Cancel</Button><Button variant="danger" className="press max-[640px]:h-11" onClick={onYes}>Turn on</Button></div></div>;
}
/** How one task runs. It starts from your defaults; what you change can become the default. */
export function Options({ value, onChange }: { value: Opts; onChange: (o: Opts) => void }) {
  const p = useKz((s) => s.prefs), [sure, setSure] = useState(false), keys = ["agent", "account", "run", "explore", "yolo"] as const, differs = keys.some((k) => p[k] !== value[k]);
  const put = (o: Partial<Opts>) => onChange({ ...value, ...o }), save = () => (setPrefs(Object.fromEntries(keys.map((k) => [k, value[k]])) as Opts), setSure(false)), row = "flex min-h-11 items-center justify-between gap-3";
  const tall = "max-[640px]:[&>*]:min-h-11";
  return (
    <div role="group" aria-label="How this task runs" className="flex flex-col gap-1 rounded-[14px] border border-border p-3 text-[14px] max-[640px]:text-[16px]">
      <div className={row}><span>Agent</span><Segmented label="Agent" value={value.agent} options={[{ id: "claude", label: "Claude" }, { id: "codex", label: "Codex" }]} onChange={(v) => put({ agent: v as Opts["agent"], account: "Your login" })} className={tall} /></div>
      <div className={row}><span>Account</span><NativeSelect aria-label="Account" value={value.account} onChange={(e) => put({ account: e.target.value })} className="w-[150px] min-[641px]:[&>select]:h-9 min-[641px]:[&>select]:text-[14px]">{["Your login", "Work"].map((x) => <option key={x}>{x}</option>)}</NativeSelect></div>
      <div className={row}><span className="min-w-0">Run<span className="block text-pretty text-[13px] text-muted-foreground max-[640px]:text-[15px]">{value.run === "full" ? "A second agent checks the work" : "One agent does it all, faster"}</span></span><Segmented label="Run" value={value.run} options={[{ id: "lite", label: "Lite" }, { id: "full", label: "Full" }]} onChange={(v) => put({ run: v as Opts["run"] })} className={cn("flex-none", tall)} /></div>
      <label className={row}><span>Explore first</span><Switch checked={value.explore} onCheckedChange={(v) => put({ explore: v })} aria-label="Explore first" /></label>
      <label className={row}><span className="min-w-0">Yolo<span className="block text-[13px] text-muted-foreground max-[640px]:text-[15px]">Runs every command without asking</span></span><Switch checked={value.yolo} onCheckedChange={(v) => put({ yolo: v })} aria-label="Yolo" /></label>
      {sure ? <YoloSure onNo={() => setSure(false)} onYes={save} /> : <div className="flex min-h-9 items-center justify-between gap-3 border-t border-border pt-2"><span role="status" className="text-[13px] text-muted-foreground max-[640px]:text-[15px]">{differs ? "Only for this task" : "Your defaults"}</span>{differs && <Button className="press max-[640px]:h-11" onClick={() => (value.yolo && !p.yolo ? setSure(true) : save())}>Make default</Button>}</div>}
    </div>
  );
}
export const optsOf = (p: Opts): Opts => ({ agent: p.agent, account: p.account, run: p.run, explore: p.explore, yolo: p.yolo });
