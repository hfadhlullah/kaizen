// Pages behind the three dots that came over from Full: the Board (desktop) and the project's Notes. And Resources, which
// lives in the computer's own popup: what this computer has left, and every terminal with Kill.
import { useState } from "react";
import { cn } from "@lib/core";
import { AgentMark } from "@components/task";
import { IconButton } from "@components/shared";
import { Button, Icon, Input, NativeSelect } from "@web/ui";
import { By, Mark, progress, usePhone } from "./bits.tsx";
import { direct, killOpen, showOpen, toast, useKz, type State } from "./data.ts";

const COLS: [string, State[]][] = [["To do", ["todo", "next", "scheduled"]], ["In progress", ["working", "failed"]], ["Needs you", ["input", "review"]], ["Done", ["done"]]];
export function Board({ onTask }: { onTask: (id: string) => void }) {
  const { tasks, opens, projects } = useKz(), [p, setP] = useState(""), [q, setQ] = useState(""), [old, setOld] = useState(false);
  const all = [...tasks, ...direct(opens)].filter((t) => (!p || t.project === p) && t.title.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-none items-center gap-2 px-5 pb-3"><Input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter the board" placeholder="Filter" className="h-9 max-w-[220px] text-[14px]" /><NativeSelect aria-label="Project" value={p} onChange={(e) => setP(e.target.value)} className="w-[160px] [&>select]:h-9 [&>select]:text-[14px]"><option value="">All projects</option>{projects.map((x) => <option key={x}>{x}</option>)}</NativeSelect><NativeSelect aria-label="Order" value={old ? "old" : "new"} onChange={(e) => setOld(e.target.value === "old")} className="w-[130px] [&>select]:h-9 [&>select]:text-[14px]"><option value="new">Newest</option><option value="old">Oldest</option></NativeSelect></div>
      <div className="grid min-h-0 flex-1 auto-cols-[minmax(216px,1fr)] grid-flow-col gap-3 overflow-x-auto px-5 pb-5">
        {COLS.map(([name, has]) => { const list = all.filter((t) => has.includes(t.state)); if (old) list.reverse(); return (
          <section key={name} aria-label={name} className="flex min-h-0 flex-col gap-2 overflow-y-auto"><h2 className="flex flex-none gap-2 px-1 text-[13px] font-semibold">{name}<span className="font-normal tabular-nums text-muted-foreground">{list.length}</span></h2>
            {list.map((t) => <button key={t.id} type="button" onClick={() => (t.direct === "kaizen" ? showOpen(t.id) : onTask(t.id))} className="flex flex-none flex-col gap-2 rounded-[14px] border border-border bg-card p-3 text-left hover:border-muted-foreground"><span className="flex items-start gap-2.5 text-[14px] font-medium"><span className="mt-0.5"><Mark t={t} /></span><span className="min-w-0 text-pretty">{t.title}</span></span><span className="text-pretty text-[13px] text-muted-foreground">{progress(t)}</span><By t={t} /></button>)}
            {!list.length && <p className="px-1 text-[13px] text-muted-foreground">Nothing here.</p>}</section>); })}
      </div>
    </div>
  );
}

export function NotesPage() {
  const { vault, projects } = useKz(), phone = usePhone(), names = Object.keys(vault).sort(), [p, setP] = useState(projects[0] ?? ""), [at, setAt] = useState<string | null>(phone ? null : (names[0] ?? null)), [q, setQ] = useState("");
  const put = (v: Record<string, string>) => useKz.setState({ vault: v }), list = p === projects[0] ? names.filter((n) => (n + vault[n]).toLowerCase().includes(q.toLowerCase())) : [], shown = at && list.includes(at) ? at : null;
  const add = () => { let n = "New note", i = 2; while (vault[n] !== undefined) n = `New note ${i++}`; put({ ...vault, [n]: `# ${n}\n\n` }); setQ(""); setAt(n); };
  const drop = (n: string) => { const was = vault, v = { ...vault }; delete v[n]; put(v); setAt(phone ? null : (Object.keys(v).sort()[0] ?? null)); toast("Note deleted", () => (put(was), setAt(n))); };
  return (
    <div className="flex min-h-0 flex-1">
      {!(phone && shown) && <div className="flex w-[240px] flex-none flex-col gap-1 overflow-y-auto border-r border-border p-3 text-[14px] max-[640px]:w-full max-[640px]:border-0 max-[640px]:px-4 max-[640px]:text-[17px]">
        <div className="flex items-center gap-1 pb-1"><NativeSelect aria-label="Project" value={p} onChange={(e) => (setP(e.target.value), setAt(null))} className="min-w-0 flex-1 min-[641px]:[&>select]:h-9 min-[641px]:[&>select]:text-[14px]">{projects.map((x) => <option key={x}>{x}</option>)}</NativeSelect>{p === projects[0] && <IconButton icon="plus" label="New note" className="max-[640px]:size-11" onClick={add} />}</div>
        <Input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a note" placeholder="Find a note" className="mb-1 h-9 flex-none text-[14px] max-[640px]:h-11 max-[640px]:text-[16px]" />
        {list.map((n) => <button key={n} type="button" aria-current={n === shown ? "page" : undefined} onClick={() => setAt(n)} className={cn("flex h-9 w-full flex-none items-center gap-2.5 rounded-md px-2.5 text-left hover:bg-muted max-[640px]:h-12", n === shown && "bg-muted")}><Icon name="note" className="size-4 flex-none text-muted-foreground" /><span className="truncate">{n}</span></button>)}
        {!list.length && <p className="px-2.5 py-2 text-muted-foreground">No notes{q ? ` with “${q}”` : " yet"}.</p>}</div>}
      {shown && <div className="flex min-w-0 flex-1 flex-col"><div className="flex h-12 flex-none items-center gap-1 px-4">{phone && <IconButton icon="chev" label="All notes" className="size-11 [&_svg]:rotate-90" onClick={() => setAt(null)} />}<span className="min-w-0 flex-1 truncate text-[14px] text-muted-foreground max-[640px]:text-[15px]">{shown}</span><IconButton icon="trash" label="Delete note" className="max-[640px]:size-11" onClick={() => drop(shown)} /></div>
        <textarea key={shown} aria-label={shown} value={vault[shown]} onChange={(e) => put({ ...vault, [shown]: e.target.value })} className="mx-auto min-h-0 w-full max-w-[720px] flex-1 resize-none bg-transparent px-5 pb-5 text-[15px] leading-relaxed outline-none max-[640px]:text-[17px]" /></div>}
    </div>
  );
}

const Bar = ({ name, used, of, unit }: { name: string; used: number; of: number; unit: string }) => (
  <div className="px-3 py-1.5"><div className="flex justify-between gap-3"><span>{name}</span><span className="tabular-nums text-muted-foreground">{used} of {of} {unit}</span></div><div role="meter" aria-label={name} aria-valuenow={used} aria-valuemin={0} aria-valuemax={of} className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-foreground" style={{ width: `${(used / of) * 100}%` }} /></div></div>
);
export function Resources({ pc }: { pc: string }) {
  const all = useKz((s) => s.opens), opens = pc === "Desktop" ? all.filter((o) => ["claude", "codex", "shell"].includes(o.kind) && o.state !== "stopped") : [], [sure, setSure] = useState(""), phone = usePhone();
  return (
    <section aria-label={`Resources on ${pc}`} className="mt-1.5 border-t border-border pt-2 text-[14px] max-[640px]:text-[16px]">
      <h3 className="px-3 pb-0.5 pt-1 text-[13px] font-medium text-muted-foreground max-[640px]:text-[15px]">{pc} now</h3>
      <Bar name="Memory" used={pc === "Desktop" ? 19 : 7} of={pc === "Desktop" ? 32 : 16} unit="GB" /><Bar name="Storage" used={pc === "Desktop" ? 610 : 180} of={pc === "Desktop" ? 1000 : 500} unit="GB" />
      {pc === "Desktop" && <p className="flex justify-between gap-3 px-3 py-1.5"><span>Ports</span><span className="tabular-nums text-muted-foreground">5173, 4000</span></p>}
      <h3 className="px-3 pb-0.5 pt-2 text-[13px] font-medium text-muted-foreground max-[640px]:text-[15px]">Running</h3>
      {opens.map((o) => <div key={o.id} className="flex min-h-11 items-center gap-2.5 pl-3 pr-1.5">{o.kind === "shell" ? <Icon name="term" className="size-4 flex-none text-muted-foreground" /> : <AgentMark agent={o.kind} size="sm" />}<span className="min-w-0 flex-1 truncate">{o.title}</span>{sure === o.id ? <><Button className={cn("press", phone && "h-11")} onClick={() => setSure("")}>Keep</Button><Button variant="danger" className={cn("press", phone && "h-11")} onClick={() => (killOpen(o.id), setSure(""))}>Kill</Button></> : <Button variant="ghost" className={cn("press", phone && "h-11")} aria-label={`Kill ${o.title}`} onClick={() => setSure(o.id)}>Kill</Button>}</div>)}
      {!opens.length && <p className="px-3 py-1.5 text-muted-foreground">Nothing is running.</p>}
    </section>
  );
}
