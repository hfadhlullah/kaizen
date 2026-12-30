// The chat's scroll, bubbles and states. What a task looks like in it is the concept's (`task`).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@lib/core";
import { TypingDots } from "@components/task";
import { Button, Icon, Skeleton, Spinner } from "@web/ui";
import { Shot } from "./work.tsx";
import { openNew, doNow, editTo, planIt, send, useKz, type Msg, type Task } from "./data.ts";

export const Bubble = ({ from, children, className }: { from: "you" | "kaizen"; children: ReactNode; className?: string }) => (
  <div className={cn("w-fit max-w-[min(85%,560px)] whitespace-pre-wrap rounded-[20px] px-4 py-2.5 text-[15px] leading-[1.5] [overflow-wrap:anywhere] max-[640px]:rounded-[22px] max-[640px]:text-[17px]", from === "you" ? "self-end rounded-br-xs bg-primary text-primary-foreground" : "self-start bg-muted", className)}>{children}</div>
);
/** Loading and "not answering", the same for every page that shows tasks or messages. */
export function NotReady({ load, className }: { load: string; className?: string }) {
  if (load === "loading") return <div aria-busy="true" aria-label="Loading the chat" className={cn("flex flex-1 flex-col justify-end gap-3 px-4 pb-4", className)}><Skeleton className="h-10 w-3/5 rounded-[18px]" /><Skeleton className="h-24 w-4/5 rounded-[18px]" /><Skeleton className="h-10 w-2/5 self-end rounded-[18px]" /><Skeleton className="h-16 w-3/5 rounded-[18px]" /></div>;
  return <div role="alert" className={cn("grid flex-1 place-content-center justify-items-center gap-3 p-6 text-center text-lg", className)}><Icon name="x" className="size-6 text-danger" /><p>kaizen is not answering on this computer.</p><Button className="press" onClick={() => useKz.setState({ load: "ready" })}>Try again</Button></div>;
}
const PILL = "press h-9 rounded-full px-4 text-base max-[640px]:h-11 max-[640px]:text-[15px]";
/** A change kaizen made right in the chat: a picture of the result, what changed, and a way back. No plan and no task. */
export function Edit({ m, bare }: { m: Msg; bare?: boolean }) {
  const e = m.edit!, [list, setList] = useState(false), gone = e.state === "undone", on = e.state !== "working";
  return (
    <div className={cn("flex w-full flex-col gap-2.5", !bare && "max-w-[400px]")}>
      {!bare && on && !gone && <div className="[&>button]:mb-0"><Shot t={{ title: e.title, project: m.project! }} from={m} /></div>}
      <button type="button" disabled={!on} aria-expanded={list} onClick={() => setList(!list)} className="flex min-h-8 w-fit items-center gap-2 text-[14px] text-muted-foreground max-[640px]:min-h-11 max-[640px]:text-[15px]"><span role="status" className="flex items-center gap-2">{!on ? <Spinner className="size-4" /> : <Icon name={gone ? "x" : "check"} className={cn("size-4", !gone && "text-success")} />}{!on ? "Working on it" : e.state === "new" ? e.file : e.state === "going" ? "Pushing" : e.state === "pushed" ? "Pushed to main" : "Undone"}</span>{on && <Icon name="chev" className={cn("size-3.5", list && "rotate-180")} />}</button>
      {list && e.files.map(([f, a, d]) => <button type="button" key={f} title="Open in the Editor" onClick={() => openNew("editor", m.project, undefined, undefined, f)} className="flex w-full max-w-[400px] items-baseline gap-3 text-left font-mono text-sm hover:underline max-[640px]:min-h-11 max-[640px]:items-center"><span className="min-w-0 flex-1 truncate">{f}</span><span className="tabular-nums text-success">+{a}</span><span className="w-7 text-right tabular-nums text-danger">{d ? "−" + d : ""}</span></button>)}
      {e.state === "new" && <div className="flex flex-wrap gap-2"><Button className={PILL} onClick={() => editTo(m, "undone")}>Undo</Button><Button className={PILL} onClick={() => editTo(m, "pushed")}>Commit & push</Button></div>}
    </div>
  );
}
const START = ["Fix something that is broken", "Add a small feature", "Explain a project to me"];
export function Chat({ task, only, className, end: tail, none }: { task: (t: Task, m: Msg) => ReactNode; only?: (m: Msg, t?: Task) => boolean; className?: string; end?: ReactNode; none?: string }) {
  const { chat, tasks, typing, load } = useKz(), end = useRef<HTMLDivElement>(null), first = useRef(true), low = useRef(true), [more, setMore] = useState(false);
  const list = chat.map((m) => [m, tasks.find((t) => t.id === m.task)] as const).filter(([m, t]) => (m.task ? !!t && chat.findLast((x) => x.task === m.task) === m : true) && (!only || only(m, t)));
  const bottom = (behavior: ScrollBehavior) => end.current?.closest("[role=log]")?.scrollTo({ top: 1e6, behavior }), mine = chat.at(-1)?.from === "you";
  // Never moves what you are reading: only the first paint, your own message, or a chat already at its end scrolls.
  useEffect(() => { if (first.current || mine || low.current) { const b = first.current ? "instant" : "smooth"; document.fonts.ready.then(() => bottom(b)); } else setMore(true); first.current = false; }, [chat, typing]);
  if (load !== "ready") return <NotReady load={load} className={className} />;
  if (!list.length && none) return <p className={cn("grid flex-1 place-content-center p-6 text-lg text-muted-foreground", className)}>{none}</p>;
  if (!list.length) return <div className={cn("grid flex-1 place-content-center justify-items-center gap-4 p-6 text-center", className)}><h2 className="text-[22px] font-semibold text-strong">What should we work on?</h2><div className="flex flex-col gap-2">{START.map((s) => <Button key={s} className="press h-11 rounded-full px-5 text-lg" onClick={() => send(s)}>{s}</Button>)}</div></div>;
  let at = "";
  return (
    <div className={cn("relative flex min-h-0 flex-1 flex-col", className)}>
    <div role="log" onScroll={(e) => { const x = e.currentTarget; low.current = x.scrollHeight - x.scrollTop - x.clientHeight < 60; if (low.current) setMore(false); }} aria-label="Chat" className={cn("flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain [scrollbar-gutter:stable_both-edges]")}>
      <div className="mx-auto mt-auto flex w-full max-w-[760px] flex-col gap-2 px-5 py-4 max-[640px]:px-4">
        {list.map(([m, t]) => {
          const time = m.at !== at && ((at = m.at), true);
          return (
            <div key={m.id} data-msg={m.id} className="in-up flex flex-col gap-2">
              {time && <time className="self-center pt-3 text-[12px] tabular-nums text-muted-foreground">{m.at}</time>}
              {t ? task(t, m) : m.edit ? <>{m.text && <Bubble from="kaizen">{m.text}</Bubble>}<Edit m={m} /></> : <Bubble from={m.from}>{m.text}</Bubble>}
              {m.choose && <div className="flex flex-wrap gap-2"><Button className={PILL} onClick={() => planIt(m.choose!, m.project!, m.id)}>Plan first</Button><Button variant="primary" className={PILL} onClick={() => doNow(m.project!, m.id, m.choose)}>Do it now</Button></div>}
            </div>
          );
        })}
        {typing && <TypingDots />}
        {tail}
        <div ref={end} />
      </div>
    </div>
      {more && <Button className="press absolute bottom-2 left-1/2 h-9 -translate-x-1/2 rounded-full px-4 shadow-md max-[640px]:h-11" onClick={() => (setMore(false), bottom("smooth"))}>New message</Button>}
    </div>
  );
}
