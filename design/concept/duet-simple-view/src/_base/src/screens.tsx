// Screens every concept has: one task's own page, search and the terminals as they are today.
import { useEffect, useRef, useState } from "react";
import { cn } from "@lib/core";
import { IconButton } from "@components/shared";
import { Button, Icon, Input } from "@web/ui";
import { Asked, Answers, Body, By, Composer, Mark, Files, Plan, progress, Ship, WORD } from "./bits.tsx";
import { scene, continueHere, patch, retry, showOpen, showTaskAgent, start, stop, useKz, type Task } from "./data.ts";
import { Bubble } from "./chat.tsx";
import { Details, Full, Options, optsOf, reveal, Send, TaskMenu } from "./run.tsx";

/** One task: what it is, its steps, what it asks of you, and a box that answers in it. `ids` are its neighbours. */
export function TaskView({ id, ids, onPick, onBack, onClose, back = "Back", one }: { onClose?: () => void; one?: boolean; /* the chat's box is beside it: no second box here */ id: string; ids?: string[]; onPick?: (id: string) => void; onBack: () => void; back?: string }) {
  const t = useKz((s) => s.tasks.find((x) => x.id === id)), at = ids?.indexOf(id) ?? -1;
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("[role=dialog]") && !useKz.getState().about) onBack(); }; addEventListener("keydown", f); return () => removeEventListener("keydown", f); });
  const to = useKz((s) => s.to), end = useRef<HTMLDivElement>(null), said = t?.thread?.length ?? 0, had = useRef(said);
  useEffect(() => { if (said > had.current) reveal(end.current); had.current = said; }, [said]);
  const [name, setName] = useState<string | null>(null), [more, setMore] = useState(scene === "options"), prefs = useKz((s) => s.prefs);
  if (!t) return null;
  const talk = (t.thread ?? []).slice(t.thread?.[0]?.from === "you" ? 1 : 0); // your first words are at the top
  return (
    <div role="region" aria-label={t.title} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="chrome flex h-[52px] flex-none items-center gap-0.5 px-2 max-[640px]:h-14"><IconButton icon="chev" label={back} className="[&_svg]:rotate-90" onClick={onBack} /><span className="flex-1" />{!t.direct && <TaskMenu t={t} onEdit={() => setName(t.title)} onGone={onBack} />}
        {ids && at >= 0 && ids.length > 1 && <><span className="px-1 text-[13px] tabular-nums text-muted-foreground max-[640px]:text-[15px]">{at + 1} of {ids.length}</span><IconButton icon="chev" label="Previous task" disabled={!at} className="disabled:opacity-35 [&_svg]:rotate-90" onClick={() => onPick!(ids[at - 1]!)} /><IconButton icon="chev" label="Next task" disabled={at === ids.length - 1} className="disabled:opacity-35 [&_svg]:-rotate-90" onClick={() => onPick!(ids[at + 1]!)} /></>}{onClose && <IconButton icon="x" label="Hide tasks" onClick={onClose} />}</div>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 pb-5 pt-1 text-[15px] max-[640px]:px-5 max-[640px]:text-[17px]">
        <div>{name === null ? <h2 className="text-balance text-[22px] font-semibold leading-tight text-strong max-[640px]:text-[26px]">{t.title}</h2> : <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) (patch(id, { title: name.trim() }), setName(null)); }} className="flex flex-col gap-2"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") (e.stopPropagation(), setName(null)); }} aria-label="Task" className="h-11 text-[16px]" /><div className="flex justify-end gap-2"><Button className="press max-[640px]:h-11" onClick={() => setName(null)}>Cancel</Button><Button type="submit" variant="primary" className="press max-[640px]:h-11">Save</Button></div></form>}<div className="flex flex-wrap items-center justify-between gap-3 pt-3"><span className="flex items-center gap-2"><Mark t={t} />{WORD[t.state]}</span><By t={t} /></div></div>
        <Asked t={t} />
        {t.direct && <p className="text-pretty text-muted-foreground">You gave this to {t.agent === "claude" ? "Claude" : "Codex"} directly, in ~/Projects/{t.project}. {t.state === "done" ? "" : t.state === "input" ? "It is open in another terminal, so answer it there." : "It is open in another terminal, so here you can only follow it."}</p>}
        {t.direct && t.state === "done" && <Button variant="primary" className="press self-start max-[640px]:h-11" onClick={() => continueHere(id)}>Continue here</Button>}
        {t.state === "failed" && <p>{t.line}</p>}
        {t.state === "working" && !t.direct && <div className="flex gap-2"><Button className="press max-[640px]:h-11" onClick={() => showTaskAgent(id)}><Icon name="term" className="size-4" />See the agent</Button><Button className="press max-[640px]:h-11" onClick={() => stop(id)}>Stop</Button></div>}
        {/* the changed files are in Changes, below */}{t.state === "done" && t.files ? <Files t={{ ...t, files: undefined }} /> : t.ask ? <Body t={t.ask === "result" ? { ...t, files: undefined } : t} /> : t.plan ? <Plan t={t} /> : !t.ship && <p className="text-muted-foreground">{progress(t)}</p>}
        {t.ask && <Answers t={t} wide />}
        {t.state === "failed" && <Button className="press self-start" onClick={() => retry(id)}>{t.off ? "Continue" : "Try again"}</Button>}
        {["todo", "next"].includes(t.state) && <><div className="flex gap-2"><Button variant="primary" className="press max-[640px]:h-11" onClick={() => start(id)}>Start now</Button><Button className="press max-[640px]:h-11" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Less" : "More"}</Button></div>{more && <Options value={t.opts ?? { ...optsOf(prefs), agent: t.agent }} onChange={(o) => patch(id, { opts: o, agent: o.agent })} />}</>}
        {t.state === "scheduled" && <div className="flex gap-2"><Button className="press max-[640px]:h-11" onClick={() => start(id)}>Run now</Button><Button className="press max-[640px]:h-11" onClick={() => patch(id, t.off ? { off: false, line: "Every Monday, 7:00" } : { off: true, line: "Paused" })}>{t.off ? "Resume" : "Pause"}</Button></div>}
        <Send t={t} />
        {t.state === "scheduled" && <Full>Change the day, time or words</Full>}
        <Details t={t} />
        {!!talk.length && <div className={cn("flex flex-col gap-2", t.direct && "border-t border-border pt-5")}>{talk.map((m, i) => <Bubble key={i} from={m.from}>{m.text}</Bubble>)}<div ref={end} /></div>}
      </div>
      {!t.direct && one && <div className="flex-none border-t border-border p-3"><Button className="press h-10 w-full" aria-pressed={to === id} onClick={() => useKz.setState({ to: id, about: null })}><Icon name="ask" className="size-4" />Message about this task</Button></div>}
      {!t.direct && !one && <Composer project={t.project} task={id} placeholder="Message about this task" className="mx-3 mb-3 flex-none max-[640px]:mb-[calc(14px+env(safe-area-inset-bottom))]" />}
    </div>
  );
}
export function Search({ onOpen }: { onOpen: (id: string) => void }) {
  const [q, setQ] = useState(""), { tasks, chat, opens } = useKz(), hit = (s = "") => s.toLowerCase().includes(q.trim().toLowerCase());
  const ts = tasks.filter((t) => hit(t.title + " " + t.project)), os = opens.filter((o) => !o.task && hit(o.title + " " + o.project)), ms = q.trim() ? chat.filter((m) => m.text && hit(m.text)) : [];
  return (
    <div role="region" aria-label="Search" className="flex min-h-0 flex-1 flex-col px-4 pt-3">
      <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search tasks and messages" placeholder="Search tasks and messages" className="mx-auto h-11 w-full max-w-[760px] flex-none text-[16px]" />
      <div className="mx-auto min-h-0 w-full max-w-[760px] flex-1 overflow-y-auto py-3">
        {ts.map((t) => <button key={t.id} type="button" onClick={() => onOpen(t.id)} className="flex min-h-12 w-full items-center gap-3 rounded-md px-2 text-left hover:bg-muted"><Mark t={t} /><span className="min-w-0 flex-1 truncate text-lg max-[640px]:text-[16px]">{t.title}</span><span className="text-base text-muted-foreground">{WORD[t.state]}</span></button>)}
        {os.map((o) => <button key={o.id} type="button" onClick={() => showOpen(o.id)} className="flex min-h-12 w-full items-center gap-3 rounded-md px-2 text-left hover:bg-muted"><Icon name={o.kind === "browser" ? "link" : "term"} className="size-4 flex-none text-muted-foreground" /><span className="min-w-0 flex-1 truncate text-lg max-[640px]:text-[16px]">{o.title}</span><span className="text-base text-muted-foreground">{o.project}</span></button>)}
        {ms.map((m) => <p key={m.id} className="flex min-h-11 items-center gap-3 px-2 text-lg max-[640px]:text-[16px]"><Icon name="ask" className="size-4 flex-none text-muted-foreground" />{m.text}</p>)}
        {!ts.length && !os.length && !ms.length && <p className="px-2 pt-4 text-lg text-muted-foreground">Nothing has “{q}”.</p>}
      </div>
    </div>
  );
}
export { Terminals } from "./work.tsx";
