// A task in the chat: one line that keeps itself up to date. A plan or a result opens in place on desktop and rises as a
// sheet on a phone; a question is asked as a message, with its answers to tap under it.
import { useState } from "react";
import { cn } from "@lib/core";
import { Button, Icon } from "@web/ui";
import { Bubble } from "@base/chat.tsx";
import { Answers, Body, By, Mark, progress, Ship, usePhone } from "@base/bits.tsx";
import { danger, decide, retry, useKz, type Task } from "@base/data.ts";

export function TaskCard({ t, onOpen }: { t: Task; onOpen: () => void }) {
  const phone = usePhone(), newest = useKz((s) => s.tasks.filter((x) => x.ask && x.ask !== "question").sort((a, b) => b.when.localeCompare(a.when))[0]?.id === t.id);
  const [set, setSet] = useState(newest), can = !!t.ask && t.ask !== "question", open = can && !phone && set && !t.pending;
  return (
    <>
      <article aria-label={t.title} className="w-full max-w-[520px] self-start rounded-[16px] border border-border bg-card text-[14px] max-[640px]:text-[16px]">
        <div className="flex items-center gap-3 py-2 pl-3.5 pr-2">
          <Mark t={t} />
          <button type="button" onClick={onOpen} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center text-left"><b className="max-w-full truncate text-[15px] font-semibold max-[640px]:text-[17px]">{t.title}</b><span className="max-w-full truncate text-muted-foreground">{progress(t)}</span></button>
          {can && !t.pending && (phone ? <Button variant="primary" className="press h-11 rounded-full px-4" onClick={onOpen}>Open</Button> : <button type="button" aria-expanded={open} aria-label={open ? "Close details" : "Show details"} onClick={() => setSet(!open)} className="grid size-9 flex-none place-items-center rounded-full text-muted-foreground hover:bg-muted"><Icon name="chev" className={cn("size-4 transition-transform duration-150 motion-reduce:transition-none", open && "rotate-180")} /></button>)}
          {t.state === "failed" && <Button className="press" onClick={() => retry(t.id)}>{t.off ? "Continue" : "Try again"}</Button>}
          <Ship t={t} className="mr-1" />
        </div>
        {t.pending && <div className="border-t border-border/60 px-3.5 py-2"><Answers t={t} /></div>}
        {open && <div className="flex flex-col gap-3 border-t border-border/60 px-3.5 py-3"><Body t={t} /><div className="flex flex-wrap items-center justify-between gap-2"><By t={t} /><Answers t={t} /></div></div>}
      </article>
      {t.ask === "question" && !t.pending && <><Bubble from="kaizen">{t.question}</Bubble><div className="flex flex-wrap gap-2">{t.options!.map((o) => <Button key={o} variant={danger(o) ? "danger" : undefined} className="press h-9 rounded-full px-4 text-base max-[640px]:h-11 max-[640px]:text-[15px]" onClick={() => decide(t.id, o)}>{o}</Button>)}</div></>}
    </>
  );
}
