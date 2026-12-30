// The parts every concept shares, made of kaizen's own kit: the shell, the side menu's look, the message box, status marks,
// what a decision shows, the Undo line, the phone's floating bar and its menu. How they are arranged is each concept's.
import { cloneElement, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { cn, setPortalRoot } from "@lib/core";
import { IconButton, StatusMark } from "@components/shared";
import { Wordmark, Sprite } from "@components/shell";
import { AgentMark } from "@components/task";
import { BottomSheetContent, Button, Icon, Popover, PopoverContent, PopoverTrigger, Sheet, SheetTitle, Spinner, TooltipProvider } from "@web/ui";
import { Shot } from "./work.tsx";
import { bindSheetSwipe } from "@lib/phone/sheet-swipe.ts";
import { openNew, direct, act, askTask, danger, decide, needs, PROJECTS, retry, scene, send, ship, still, taskOf, undo, useKz, type State, type Task } from "./data.ts";

export const useMedia = (q: string) => {
  const [on, setOn] = useState(() => matchMedia(q).matches);
  useEffect(() => { const m = matchMedia(q), f = () => setOn(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, [q]);
  return on;
};
export const usePhone = () => useMedia("(max-width:640px)");

export function Shell({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false); // sheets need their container before the first one opens
  return (
    <TooltipProvider delayDuration={400}>
      <Sprite />
      <div className="kz-ui flex h-dvh w-full min-w-0 text-foreground max-[640px]:flex-col">{ready && children}{ready && <Toast />}</div>
      <div className="kz-ui" ref={(el) => { setPortalRoot(el); if (el) setReady(true); }} />
    </TooltipProvider>
  );
}

const MARK: Record<State, string> = { review: "done", input: "wait", working: "run", todo: "idea", next: "start", scheduled: "start", done: "done", failed: "stall" };
export const WORD: Record<State, string> = { review: "Ready for review", input: "Needs input", working: "Working", todo: "To do", next: "Up next", scheduled: "Scheduled", done: "Done", failed: "Stopped" };
export function Mark({ t, className }: { t: Task; className?: string }) {
  if (t.state === "working") return <Spinner className={cn("size-4 text-muted-foreground", className)} />;
  if (t.state === "next" || t.state === "scheduled") return <Icon name="clock" className={cn("size-4 text-muted-foreground", className)} />;
  if (t.state === "review") return <Icon name="eye" className={cn("size-4 text-success", className)} />;
  if (t.state === "failed") return <Icon name="x" className={cn("size-4 text-danger", className)} />;
  return <StatusMark name={MARK[t.state]} className={cn("size-4 [&_svg]:size-4", className)} />;
}
export const progress = (t: Task) => act(t) || (t.state === "working" && t.plan && t.step !== undefined ? `Step ${t.step + 1} of ${t.plan.length}: ${t.line}` : t.line);

// The side menu's own look (board.css .rail), as links of this page.
export function RailLink({ icon, sprite = "r", label, on, n, onClick, children }: { icon?: string; sprite?: "r" | "i"; label: string; on?: boolean; n?: number; onClick?: () => void; children?: ReactNode }) {
  return (
    <button type="button" aria-current={on ? "page" : undefined} onClick={onClick}
      className={cn("flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left text-base font-medium text-muted-foreground hover:bg-muted hover:text-foreground max-[640px]:h-11 max-[640px]:gap-3 max-[640px]:text-[16px] max-[640px]:text-foreground", on && "bg-primary/14 text-foreground")}>
      {children ?? (icon && <Icon sprite={sprite} name={icon} className="size-4 flex-none fill-none stroke-current stroke-[1.8]" />)}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {!!n && <span className="min-w-5 rounded-full bg-warning/20 px-1.5 text-center text-xs font-semibold tabular-nums text-foreground" aria-label={`${n} need you`}>{n}</span>}
    </button>
  );
}
export function Rail({ children, foot }: { children: ReactNode; foot?: ReactNode }) {
  const [dark, setDark] = useState(document.documentElement.dataset.theme !== "light");
  return (
    <nav aria-label="Main" className="flex w-[248px] flex-none flex-col gap-0.5 px-3 pb-3 pt-5 max-[640px]:hidden">
      <div className="px-2 pb-4"><Wordmark label="kaizen" /></div>
      {children}
      <div className="flex-1" />
      {foot}
      <div className="flex items-center"><RailLink sprite="i" icon="gear" label="Settings" /><IconButton icon={dark ? "moon" : "sun"} label={dark ? "Switch to light" : "Switch to dark"} onClick={() => { document.documentElement.dataset.theme = dark ? "light" : "dark"; setDark(!dark); }} /></div>
    </nav>
  );
}
export const Initial = ({ name, className }: { name: string; className?: string }) => (
  <span aria-hidden="true" className={cn("inline-grid size-4 flex-none place-items-center rounded-xs bg-muted text-[10px] font-semibold text-muted-foreground", className)}>{name[0]!.toUpperCase()}</span>
);

// The message box, Home's composer. With a task picked (`about`) the words go to that task.
export function Composer({ project, task, placeholder = "Message kaizen", className }: { project?: string; task?: string; placeholder?: string; className?: string }) {
  const picked = useKz((s) => s.about), about = task && picked !== task ? null : picked, t = about ? taskOf(about) : null, [v, setV] = useState(""), box = useRef<HTMLTextAreaElement>(null), phone = usePhone();
  const talkTo = useKz((s) => s.to), to = !task && !about && talkTo ? taskOf(talkTo) : null; // the one box beside an open task: who gets the words
  useEffect(() => { if (about || to) box.current?.focus(); }, [about, to?.id]);
  const [files, setFiles] = useState<string[]>([]), pick = useRef<HTMLInputElement>(null), [talk, setTalk] = useState(scene === "voice" && !task ? 0 : -1);
  // Dictation as it is today: your words appear as you say them, and after three quiet seconds they are sent.
  const WORDS = "Show the daily total on every receipt".split(" "), quiet = WORDS.length, left = quiet + 3 - talk;
  useEffect(() => {
    if (talk < 0) return;
    if (talk < quiet) { const x = setTimeout(() => (setV(WORDS.slice(0, talk + 1).join(" ")), setTalk(talk + 1)), still ? 0 : 260); return () => clearTimeout(x); }
    if (still) return;
    const x = setTimeout(() => (left <= 1 ? (setTalk(-1), go()) : setTalk(talk + 1)), 1000); return () => clearTimeout(x);
  }, [talk]);
  const go = () => { setFiles([]); setTalk(-1); if (v.trim()) { if (task && !about) askTask(task, v.trim()); else if (to) askTask(to.id, v.trim()); else send(v.trim(), project ?? t?.project); setV(""); } };
  return (
    <form onSubmit={(e) => (e.preventDefault(), go())} className={cn("flex flex-col rounded-[14px] border border-border bg-card p-1.5 focus-within:border-muted-foreground max-[640px]:rounded-[26px] max-[640px]:shadow-md", className)}>
      {t && (
        <div className="flex items-center gap-2 px-2.5 pb-1 pt-0.5 text-sm text-muted-foreground">
          <Icon name="pen" className="size-3.5" /><span className="min-w-0 flex-1 truncate">Change <b className="font-medium text-foreground">{t.title}</b></span>
          <IconButton size="sm" icon="x" label="Cancel" onClick={() => useKz.setState({ about: null })} />
        </div>
      )}
      {to && <div className="flex items-center gap-2 px-2.5 pb-1 pt-0.5 text-sm text-muted-foreground"><Mark t={to} className="size-3.5" /><span className="min-w-0 flex-1 truncate">To <b className="font-medium text-foreground">{to.title}</b></span><IconButton size="sm" icon="x" label="Back to kaizen" onClick={() => useKz.setState({ to: null })} /></div>}
      {talk >= 0 && <div role="status" className="flex items-center gap-2 px-2.5 pb-1 text-[14px]"><Icon name="mic" className="size-4 text-danger" /><span className="flex-1 tabular-nums">{talk < quiet ? "Listening" : `Sending in ${left} s`}</span><Button className="press" onClick={() => (setTalk(-1), setV(""))}>Cancel</Button></div>}
      {!!files.length && <div className="flex flex-wrap gap-1.5 px-2 pb-1">{files.map((f) => <span key={f} className="flex h-8 items-center gap-1 rounded-md bg-muted pl-2.5 text-[13px]"><span className="max-w-[180px] truncate">{f}</span><IconButton size="sm" icon="x" label={`Remove ${f}`} onClick={() => setFiles(files.filter((x) => x !== f))} /></span>)}</div>}
      <input ref={pick} type="file" multiple hidden onChange={(e) => (setFiles([...files, ...[...(e.target.files ?? [])].map((f) => f.name)]), (e.target.value = ""))} />
      <div className="flex items-end gap-1">
        <IconButton icon="plus" label="Attach files" onClick={() => pick.current?.click()} className="size-9 rounded-md max-[640px]:rounded-full" />
        <textarea ref={box} rows={1} value={v} onChange={(e) => (setV(e.target.value), setTalk(-1))} aria-label={t ? `What to change in ${t.title}` : to ? `Message about ${to.title}` : placeholder} placeholder={t ? "What should change?" : to ? "Message about this task" : placeholder}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !phone) (e.preventDefault(), go()); if (e.key === "Escape") (e.stopPropagation(), useKz.setState({ about: null, to: null })); }}
          className="max-h-40 min-h-9 min-w-0 flex-1 resize-none bg-transparent px-1 py-1.5 text-[15px] leading-6 outline-none [field-sizing:content] max-[640px]:min-h-10 max-[640px]:py-2 max-[640px]:text-[16px]" />
        <IconButton icon="mic" label="Dictate" onClick={() => (setV(""), setTalk(talk < 0 ? 0 : -1))} className="size-9 rounded-full" />
        <button type="submit" aria-label="Send" disabled={!v.trim()} className="press grid size-9 flex-none place-items-center rounded-md bg-primary max-[640px]:rounded-full text-primary-foreground disabled:opacity-35 max-[640px]:size-10"><Icon name="send" className="size-4" /></button>
      </div>
    </form>
  );
}

// What there is to decide on: the plan's steps, or what the result changed.
export function Plan({ t }: { t: Task }) {
  return (
    <ol className="flex flex-col">
      {t.plan?.map((p, i) => {
        const done = t.step !== undefined && i < t.step, now = t.state === "working" && i === t.step, last = i === t.plan!.length - 1;
        return (
          <li key={i} className={cn("relative grid grid-cols-[20px_minmax(0,1fr)] gap-3", !last && "pb-3", (done || (t.state === "working" && !now)) && "text-muted-foreground")}>
            {!last && <span aria-hidden="true" className="absolute bottom-0.5 left-[9.5px] top-[1.6em] w-px bg-border" />}
            <span className="grid h-[1.5em] place-items-center">{done ? <Icon name="check" className="size-4 text-success" /> : now ? <Spinner className="size-4" /> : t.state === "working" ? <span className="size-2.5 rounded-full border border-muted-foreground" /> : <span className="text-[13px] tabular-nums text-muted-foreground">{i + 1}</span>}</span>
            <span className={cn("leading-[1.5]", now && "font-medium")}>{p}</span>
          </li>
        );
      })}
    </ol>
  );
}
export function Files({ t }: { t: Task }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="mb-2 text-pretty">{t.sum}</p>
      <Shot t={t} />
      {t.files?.map(([f, a, d]) => (
        <button type="button" key={f} title="Open in the Editor" onClick={() => openNew("editor", t.project, undefined, undefined, f)} className="flex w-full items-baseline gap-3 text-left font-mono text-sm hover:underline max-[640px]:min-h-11 max-[640px]:items-center"><span className="min-w-0 flex-1 truncate">{f}</span><span className="tabular-nums text-success">+{a}</span><span className="w-7 text-right tabular-nums text-danger">{d ? "−" + d : ""}</span></button>
      ))}
      <p className="mt-1 flex items-center gap-2"><Icon name="check" className="size-4 text-success" />{t.tests} tests pass</p>
      {t.note && <p className="flex items-start gap-2"><Icon name="note" className="mt-0.5 size-4 flex-none text-muted-foreground" />{t.note}</p>}
    </div>
  );
}
export const Body = ({ t }: { t: Task }) => (t.state === "failed" ? <p>{t.line}</p> : t.ask === "result" ? <Files t={t} /> : t.ask === "explore" ? <dl className="flex flex-col gap-3">{t.brief!.map(([k, v]) => <div key={k}><dt className="text-[13px] text-muted-foreground max-[640px]:text-[15px]">{k}</dt><dd className="text-pretty">{v}</dd></div>)}</dl> : t.ask === "question" ? <p className="text-pretty">{t.question}</p> : <Plan t={t} />);

/** The buttons of a decision, or the 5 seconds to take it back. */
export function Answers({ t, wide, onRevise, undoElsewhere }: { t: Task; wide?: boolean; undoElsewhere?: boolean; onRevise?: () => void }) {
  if (t.pending)
    return (
      <div role="status" className="flex min-h-10 items-center gap-2">
        <Icon name="check" className="size-4 text-success" />
        <span className="min-w-0 flex-1 truncate">{t.pending.label}, sending in <span className="tabular-nums">{t.pending.left}</span> s</span>
        {!undoElsewhere && <Button className="press" onClick={() => undo(t.id)}>Undo</Button>}
      </div>
    );
  const b = cn("press", wide && "h-11 flex-1 text-lg");
  if (t.state === "failed") return <Button variant="primary" className={b} onClick={() => retry(t.id)}>{t.off ? "Continue" : "Try again"}</Button>;
  if (t.ask === "question") return <div className="flex flex-wrap gap-2">{t.options!.map((o) => <Button key={o} variant={danger(o) ? "danger" : undefined} className={b} onClick={() => decide(t.id, o)}>{o}</Button>)}</div>;
  return (
    <div className="flex gap-2">
      <Button className={b} onClick={() => (useKz.setState({ about: t.id }), onRevise?.())}>{t.ask === "explore" ? "Explore more" : "Revise"}</Button>
      <Button variant="primary" className={b} onClick={() => decide(t.id, t.ask === "explore" ? "Making a plan" : "Approved")}>{t.ask === "explore" ? "Make a plan" : t.ask === "plan" ? "Approve plan" : "Approve result"}</Button>
    </div>
  );
}
export const By = ({ t }: { t: Task }) => (
  <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground"><Initial name={t.project} /><span className="truncate">{t.project}</span><AgentMark agent={t.agent} size="sm" className="ml-1" /></span>
);

export function FloatingBar({ tabs, on, onPick }: { tabs: { id: string; label: string; icon: string; sprite?: "r" | "i"; n?: number }[]; on: string; onPick: (id: string) => void }) {
  return (
    <nav aria-label="Main" className="mx-auto mb-[calc(10px+env(safe-area-inset-bottom))] mt-2 flex w-[calc(100%-48px)] max-w-[330px] flex-none rounded-full border border-border bg-card p-1 shadow-md">
      {tabs.map((t) => (
        <button key={t.id} type="button" aria-current={on === t.id ? "page" : undefined} onClick={() => onPick(t.id)}
          className={cn("press relative flex h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[12px] font-medium text-muted-foreground", on === t.id && "bg-muted text-foreground")}>
          <Icon sprite={t.sprite ?? "r"} name={t.icon} className="size-5 fill-none stroke-current stroke-[1.8]" />{t.label}
          {!!t.n && <span aria-label={`${t.n} need you`} className="absolute left-[calc(50%+7px)] top-0.5 min-w-[18px] rounded-full bg-foreground px-1 text-center text-[11px] font-semibold leading-[18px] tabular-nums text-background">{t.n}</span>}
        </button>
      ))}
    </nav>
  );
}
export const Round = ({ icon, sprite, label, onClick, className }: { icon: string; sprite?: "r" | "i"; label: string; onClick?: () => void; className?: string }) => (
  <button type="button" aria-label={label} onClick={onClick} className={cn("press grid size-11 flex-none place-items-center rounded-full border border-border bg-card text-foreground shadow-sm", className)}><Icon sprite={sprite} name={icon} className="size-[18px] fill-none stroke-current stroke-[1.8]" /></button>
);
export const useNeeds = () => useKz((s) => (s.load === "ready" ? [...s.tasks, ...direct(s.opens)].filter(needs).length : 0));
export { PROJECTS, Sheet, SheetTitle };
/** The kit's bottom sheet with a grabber, dragged down to close with the board's own swipe. */
export function DragSheet({ onClose, children, className }: { onClose: () => void; children: ReactNode; className?: string }) {
  const bind = (el: HTMLElement | null) => (el ? bindSheetSwipe({ panel: el, active: () => true, close: onClose, keep: "*" }) : undefined);
  return <BottomSheetContent ref={bind} aria-describedby={undefined} className={cn("rounded-t-[28px]", className)}><span aria-hidden="true" className="mx-auto mb-1 h-1.5 w-10 flex-none rounded-full bg-muted-foreground/40" />{children}</BottomSheetContent>;
}

/** What you asked for, in your own words: the start of a task, before Explore and the plan. A long one opens on a press. */
export function Asked({ t }: { t: Task }) {
  const m = t.thread?.[0], [all, setAll] = useState(false), long = (m?.text.length ?? 0) > 180;
  if (m?.from !== "you") return null;
  return <div><h3 className="text-[13px] text-muted-foreground max-[640px]:text-[15px]">You asked</h3><p className={cn("whitespace-pre-wrap text-pretty", long && !all && "line-clamp-3")}>{m.text}</p>{long && <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="min-h-8 text-[13px] text-muted-foreground hover:text-foreground max-[640px]:min-h-11 max-[640px]:text-[15px]">{all ? "Show less" : "Show all"}</button>}</div>;
}

/** A small menu on a phone: a sheet from the bottom, near the thumb, with full-size rows. Desktop keeps its popup (`desk`). */
export type Pick = { id: string; name: string; note?: string; mark?: ReactNode; on?: boolean; run: () => void };
export function PhoneMenu({ title, items, trigger, desk, start, empty }: { title: string; items: Pick[]; trigger: ReactElement<{ onClick?: () => void }>; desk: ReactNode; start?: boolean; empty?: string }) {
  const phone = usePhone(), [open, setOpen] = useState(!!start);
  if (!phone) return <>{desk}</>;
  return (
    <>
      {cloneElement(trigger, { onClick: () => setOpen(true), "aria-haspopup": "dialog", "aria-expanded": open } as object)}
      <Sheet open={open} onOpenChange={setOpen}><DragSheet onClose={() => setOpen(false)}>
        <SheetTitle className="px-3 pb-1 pt-2 text-[20px] font-semibold">{title}</SheetTitle>
        <div className="overflow-y-auto pb-[calc(8px+env(safe-area-inset-bottom))]">{items.map((x) => (
          <button key={x.id} type="button" aria-pressed={x.on} onClick={() => (setOpen(false), x.run())} className="flex min-h-14 w-full items-center gap-3.5 rounded-lg px-3 py-2 text-left active:bg-muted">
            {x.mark}<span className="min-w-0 flex-1"><span className="block truncate text-[17px]">{x.name}</span>{x.note && <span className="block truncate text-[14px] text-muted-foreground">{x.note}</span>}</span>{x.on && <Icon name="check" className="size-5 flex-none" />}
          </button>))}{!items.length && <p className="px-3 py-3 text-[16px]">{empty}</p>}</div>
      </DragSheet></Sheet>
    </>
  );
}

/** The same content as a popup on desktop and a sheet on a phone. */
export function Pop({ title, trigger, children, start, side, align, className }: { title: string; trigger: ReactElement<{ onClick?: () => void }>; children: (close: () => void) => ReactNode; start?: boolean; side?: "top" | "bottom"; align?: "start" | "end"; className?: string }) {
  const phone = usePhone(), [open, setOpen] = useState(!!start), close = () => setOpen(false);
  if (!phone) return <Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild>{trigger}</PopoverTrigger><PopoverContent aria-label={title} side={side} align={align} className={cn("max-h-[min(640px,80vh)] overflow-y-auto p-1.5", className)}>{children(close)}</PopoverContent></Popover>;
  return <>{cloneElement(trigger, { onClick: () => setOpen(true), "aria-haspopup": "dialog", "aria-expanded": open } as object)}<Sheet open={open} onOpenChange={setOpen}><DragSheet onClose={close}><SheetTitle className="px-3 pb-1 pt-2 text-[20px] font-semibold">{title}</SheetTitle><div className="overflow-y-auto pb-[calc(8px+env(safe-area-inset-bottom))]">{children(close)}</div></DragSheet></Sheet></>;
}
function Toast() {
  const t = useKz((s) => s.toast);
  return t && <div role="status" className="in-up fixed inset-x-0 bottom-[calc(92px+env(safe-area-inset-bottom))] z-[60] mx-auto flex h-12 w-fit max-w-[calc(100%-32px)] items-center gap-3 rounded-full border border-border bg-card pl-5 pr-2 text-[14px] shadow-md max-[640px]:text-[15px]"><span className="truncate">{t.text}</span>{t.back ? <Button className="press h-9 rounded-full px-4 max-[640px]:h-11" onClick={t.back}>Undo</Button> : <span className="w-2" />}</div>;
}

/** After an approved result: nothing leaves this computer until you press it, as today. */
export const Ship = ({ t, className }: { t: Task; className?: string }) => (t.ship === "no" ? <Button variant="primary" className={cn("press max-[640px]:h-11", className)} onClick={() => ship(t.id)}>Commit & push</Button> : t.ship === "going" ? <span role="status" className="flex h-9 items-center gap-2 text-[14px]"><Spinner className="size-4" />Pushing</span> : null);
