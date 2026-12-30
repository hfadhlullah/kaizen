// Every task by what it needs from you. Active is grouped; the other tabs are plain lists.
import { useState } from "react";
import { cn } from "@lib/core";
import { IconButton } from "@components/shared";
import { Icon, Skeleton } from "@web/ui";
import { Initial, Mark, progress, WORD } from "@base/bits.tsx";
import { AgentMark } from "@components/task";
import { Options, optsOf } from "@base/run.tsx";
import { direct, patch, send, showOpen, useKz, type Opts, type State, type Task } from "@base/data.ts";

const TABS: { id: string; label: string; has: State[] }[] = [
  { id: "active", label: "Active", has: ["review", "input", "failed", "working", "todo"] }, { id: "next", label: "Up next", has: ["next"] },
  { id: "scheduled", label: "Scheduled", has: ["scheduled"] }, { id: "done", label: "Resolved", has: ["done"] },
];
export function TasksPanel({ project, onOpen, onClose }: { project: string | null; onOpen: (id: string) => void; onClose?: () => void }) {
  const own = useKz((s) => s.tasks), opens = useKz((s) => s.opens), [more, setMore] = useState<string[]>([]), load = useKz((s) => s.load), all = [...own, ...(load === "ready" ? direct(opens) : [])].filter((t) => !project || t.project === project), prefs = useKz((s) => s.prefs), [opts, setOpts] = useState<Opts | null>(null), [tab, setTab] = useState("active"), has = TABS.find((t) => t.id === tab)!.has;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="chrome flex h-[52px] flex-none items-center gap-1 pl-5 pr-3 max-[640px]:hidden"><h2 className="flex-1 text-[15px] font-semibold">Tasks</h2>{onClose && <IconButton icon="x" label="Hide tasks" onClick={onClose} />}</header>
      <div role="tablist" aria-label="Which tasks" className="flex flex-none gap-1 overflow-x-auto px-3 pb-2">
        {TABS.map((t) => <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={cn("h-8 flex-none rounded-md px-3 text-[13px] font-medium text-muted-foreground hover:text-foreground max-[640px]:h-11 max-[640px]:text-[15px]", tab === t.id && "bg-muted text-foreground")}>{t.label}</button>)}
      </div>
      <div role="tabpanel" aria-label={tab} className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        <form onSubmit={(e) => { e.preventDefault(); const i = e.currentTarget.elements[0] as HTMLInputElement; if (i.value.trim()) (send(i.value.trim(), project ?? undefined, true), (i.value = ""), opts && (patch(useKz.getState().tasks[0]!.id, { opts, agent: opts.agent }), setOpts(null))); }} className="flex h-10 items-center gap-3 rounded-md px-2 text-[14px] focus-within:bg-muted max-[640px]:h-12 max-[640px]:text-[17px]"><Icon name="plus" className="size-4 flex-none text-muted-foreground" /><input aria-label="Add a task" placeholder="Add a task and kaizen starts on it" className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground" /><button type="button" aria-expanded={!!opts} onClick={() => setOpts(opts ? null : optsOf(prefs))} className="h-9 flex-none rounded-md px-2 text-[13px] text-muted-foreground hover:text-foreground max-[640px]:h-11 max-[640px]:text-[15px]">{opts ? "Less" : "More"}</button></form>
        {opts && <div className="py-2"><Options value={opts} onChange={setOpts} /></div>}
        {load === "loading" && [0, 1, 2, 3].map((i) => <Skeleton key={i} className="mt-3 block h-10 rounded-md" />)}
        {load === "ready" && has.map((s) => { const list = all.filter((t) => t.state === s); return !!list.length && (
          <div role="group" key={s} className="pt-3"><h3 className="flex gap-2 px-2 pb-1 text-[13px] font-semibold max-[640px]:text-[15px]">{WORD[s]}<span className="font-normal tabular-nums text-muted-foreground">{list.length}</span></h3>
            {(more.includes(s) ? list : list.slice(0, list.length > 7 ? 6 : 7)).map((t) => <Row key={t.id} t={t} onOpen={() => (t.direct === "kaizen" ? showOpen(t.id) : onOpen(t.id))} />)}
            {list.length > 7 && !more.includes(s) && <button type="button" onClick={() => setMore([...more, s])} className="h-9 rounded-md px-2 pl-9 text-[13px] text-muted-foreground hover:text-foreground max-[640px]:h-12 max-[640px]:text-[15px]">Show {list.length - 6} more</button>}</div>); })}
        {load === "ready" && !all.some((t) => has.includes(t.state)) && <p className="px-2 pt-6 text-muted-foreground">Nothing here.</p>}
      </div>
    </div>
  );
}
const Row = ({ t, onOpen }: { t: Task; onOpen: () => void }) => (
  <button type="button" onClick={onOpen} className="grid w-full grid-cols-[16px_minmax(0,1fr)] items-start gap-x-3 rounded-md px-2 py-2 text-left hover:bg-muted max-[640px]:py-2.5">
    <span className="grid h-[1.5em] place-items-center text-base"><Mark t={t} /></span>
    <span className="flex min-w-0 flex-col gap-0.5"><span className="truncate text-[14px] font-medium max-[640px]:text-[17px]">{t.title}</span><span className="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground max-[640px]:text-[15px]"><Initial name={t.project} className="size-3.5" /><span className="min-w-0 flex-1 truncate">{progress(t)}</span>{t.direct && <span className="flex flex-none items-center gap-1.5"><AgentMark agent={t.agent} size="sm" />{t.direct === "kaizen" ? "Terminal" : "Outside kaizen"}</span>}</span></span>
  </button>
);
