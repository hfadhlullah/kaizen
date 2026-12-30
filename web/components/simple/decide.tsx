// What a task shows to decide on (the plan's steps, what the result changed, a question) and the buttons that answer it.
import { useState } from "react";
import { MarkdownBlocks } from "@components/markdown";
import { PlanText } from "@components/decision";
import { cn } from "@lib/core";
import { planQuestions } from "@lib/decision";
import { attach, parse, preview } from "@lib/markdown";
import { parseProgress, shotName, splitShots, type Shot } from "@lib/run";
import {
  agentOpen,
  allow,
  approve,
  askOf,
  canResume,
  lead,
  later,
  openBrowser,
  pageOf,
  place,
  placeOf,
  plain,
  planSteps,
  readDetail,
  resume,
  say,
  setSimple,
  showAgent,
  takeBack,
  useSimple,
  useView,
  type Detail,
  type Item,
} from "@lib/simple";
import { cleanRequest, isImage, sizeLabel, sortedResults, storedUrl, webUrl, type TaskResult } from "@lib/task";
import { Button, Icon, Skeleton, Spinner } from "@web/ui";
import { pill, small, tall, useNarrow } from "./parts.tsx";
import { Questions } from "./questions.tsx";

/** A long part, cut to a few lines until asked for all of it. */
export function Long({
  children,
  long,
  lines = "max-h-[180px]",
}: {
  children: React.ReactNode;
  long: boolean;
  lines?: string;
}) {
  const [all, setAll] = useState(false);
  return (
    <div>
      <div
        className={cn(long && !all && cn(lines, "overflow-hidden [mask-image:linear-gradient(#000_70%,transparent)]"))}
      >
        {children}
      </div>
      {long && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className={cn(small, "min-h-8 hover:text-foreground max-[640px]:min-h-11")}
        >
          {all ? "Show less" : "Show all"}
        </button>
      )}
    </div>
  );
}
/** What you asked for, in your own words. */
export function Asked({ i, d }: { i: Item; d: Detail }) {
  const said = d.data?.task.messages?.find((m) => m.role === "user")?.text,
    full = cleanRequest(said || d.run?.request || i.task?.goal || "").trim(),
    // The title is right above: only what follows it.
    text = full.startsWith(i.title + "\n") ? full.slice(i.title.length).trim() : full;
  if (!text || text === i.title) return null;
  return (
    <div>
      <h3 className={small}>You asked</h3>
      <Long long={text.length > 280} lines="max-h-[4.6em]">
        <p className="whitespace-pre-wrap text-pretty [overflow-wrap:anywhere]">{text}</p>
      </Long>
    </div>
  );
}
const planOf = (i: Item, d: Detail) => {
  const p = d.data?.task.decision ?? i.task?.decision;
  return d.run?.plan || (p?.kind === "proposal" ? p.details || p.text : "") || "";
};
/** The plan as numbered steps, ticked as the work moves on; the whole text is one press away. */
export function Plan({ i, d }: { i: Item; d: Detail }) {
  const text = planOf(i, d),
    now = i.state === "working" ? parseProgress(d.run?.progress ?? "") : null,
    steps = now
      ? now.steps.map((s) => ({ st: s.st, text: plain(s.text) }))
      : planSteps(text).map((t) => ({ st: "", text: t })),
    said = (d.data?.task.decision ?? i.task?.decision)?.summary;
  if (!steps.length && !text)
    return d.loaded ? <p className={small}>No plan yet.</p> : <Skeleton className="h-16 rounded-md" />;
  return (
    <div className="flex flex-col gap-2">
      {said && !now && <p className="text-pretty">{said}</p>}
      {!steps.length ? (
        <Long long={text.length > 500}>
          <PlanText text={text} />
        </Long>
      ) : (
        <ol className="flex flex-col">
          {steps.map((s, n) => (
            <li
              key={n}
              className={cn(
                "relative grid grid-cols-[20px_minmax(0,1fr)] gap-3",
                n < steps.length - 1 && "pb-3",
                now && s.st !== "doing" && "text-muted-foreground",
              )}
            >
              {n < steps.length - 1 && (
                <span aria-hidden="true" className="absolute bottom-0.5 left-[9.5px] top-[1.6em] w-px bg-border" />
              )}
              <span className="grid h-[1.5em] place-items-center">
                {s.st === "done" ? (
                  <Icon name="check" className="size-4 text-success" />
                ) : s.st === "doing" ? (
                  <Spinner className="size-4" />
                ) : now ? (
                  <span className="size-2.5 rounded-full border border-muted-foreground" />
                ) : (
                  <span className="text-[13px] tabular-nums text-muted-foreground">{n + 1}</span>
                )}
              </span>
              <span className={cn("leading-[1.5] [overflow-wrap:anywhere]", s.st === "doing" && "font-medium")}>
                {s.text}
              </span>
            </li>
          ))}
        </ol>
      )}
      {!!steps.length && text && <Whole text={text} />}
    </div>
  );
}
export function Whole({ text, what = "plan" }: { text: string; what?: "plan" | "review" }) {
  const [on, setOn] = useState(false);
  return (
    <div>
      <button
        type="button"
        aria-expanded={on}
        onClick={() => setOn(!on)}
        className={cn(small, "min-h-8 hover:text-foreground max-[640px]:min-h-11")}
      >
        {on ? `Hide the whole ${what}` : `The whole ${what}`}
      </button>
      {on &&
        (what === "plan" ? (
          <PlanText text={text} className="pt-1" />
        ) : (
          <MarkdownBlocks blocks={parse(text)} className="pt-1 [overflow-wrap:anywhere] [&_h3]:text-[12px]" />
        ))}
    </div>
  );
}
export const resultOf = (d: Detail): TaskResult | undefined => {
  const all = sortedResults(d.data?.results);
  return all.find((r) => r.id === d.data?.task.currentResultId) ?? all.at(-1);
};
export const linkOf = (d: Detail) => {
  const r = resultOf(d);
  return (r?.liveUrl && webUrl(r.liveUrl)) || pageOf(d.run?.impl) || undefined;
};
function Picture({ s }: { s: Shot }) {
  return (
    <a
      href={s.src}
      target="_blank"
      rel="noopener noreferrer"
      className="press block overflow-hidden rounded-lg border border-border"
    >
      <img
        src={s.src}
        alt={shotName(s)}
        loading="lazy"
        className="block max-h-[220px] w-full object-cover object-top"
      />
    </a>
  );
}
/** The way to a task's agent: its terminal, or a new start when the last one is gone. One that works in a terminal outside
 *  kaizen can only be said, never opened or started a second time. */
export function SeeAgent({ i, className = tall }: { i: Item; className?: string }) {
  const open = useView((s) => !!agentOpen(s.opens, i)),
    [going, setGoing] = useState(false);
  if (!open && !canResume(i)) return <p className={small}>Its agent has no terminal in kaizen.</p>;
  return (
    <Button
      className={className}
      disabled={going}
      onClick={() => {
        if (open) return void showAgent(i);
        setGoing(true);
        void resume(i).finally(() => setGoing(false));
      }}
    >
      <Icon name="term" className="size-4" />
      {open ? "See the agent" : "Start it again"}
    </Button>
  );
}
/** What the work made: its pictures, the page to open, what changed and how to try it. */
export function Result({ i, d }: { i: Item; d: Detail }) {
  const phone = useNarrow(),
    r = resultOf(d),
    pv = d.run && preview(d.run.impl),
    { blocks, shots } = splitShots(
      pv ? parse(attach(pv.replace(/^\s*<?https?:\/\/\S+>?\s*$/gm, ""), { state: i.dir, kind: "run", id: i.run })) : [],
    ),
    made = (r?.artifacts ?? []).filter((a) => storedUrl(a.url) && !a.missing),
    pics = [...made.filter(isImage).map((a) => ({ src: a.url!, alt: a.name })), ...shots],
    files = made.filter((a) => !isImage(a)),
    url = linkOf(d),
    summary = r?.summary && r.title !== "Existing result" ? r.summary : lead(d.run?.impl);
  if (!d.loaded) return <Skeleton className="h-24 rounded-md" />;
  return (
    <div className="flex flex-col gap-3">
      {summary && <p className="text-pretty">{summary}</p>}
      {pics.slice(0, 1).map((s) => (
        <Picture key={s.src} s={s} />
      ))}
      {pics.length > 1 && (
        <div className="grid grid-cols-3 gap-2 [&_img]:h-[72px]">
          {pics.slice(1, 7).map((s) => (
            <Picture key={s.src} s={s} />
          ))}
        </div>
      )}
      {url && (
        <button
          type="button"
          onClick={() =>
            phone ? setSimple({ look: { url, item: i.key, dir: i.dir } }) : openBrowser(placeOf(i.dir), url, i)
          }
          className="press flex h-10 w-full items-center gap-2 rounded-md border border-border bg-card px-3 text-left text-[13px] max-[640px]:h-11 max-[640px]:text-[15px]"
        >
          <Icon name="link" className="size-4 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-muted-foreground">{url}</span>
          <b className="font-medium">Open</b>
        </button>
      )}
      {files.map((a) => (
        <a
          key={a.id}
          href={a.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-9 items-center gap-2 hover:underline max-[640px]:min-h-11"
        >
          <Icon name="note" className="size-4 flex-none text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">{a.name}</span>
          <span className={small}>{sizeLabel(a.size)}</span>
        </a>
      ))}
      {!!blocks.length && (
        <Long long={(pv ?? "").length > 500}>
          <MarkdownBlocks blocks={blocks} className="[overflow-wrap:anywhere] [&_h3]:text-[12px]" />
        </Long>
      )}
      {!summary && !pics.length && !url && !files.length && !blocks.length && (
        <p className="text-muted-foreground">It left no picture or summary. The changed files are under Changes.</p>
      )}
    </div>
  );
}
/** What the agent does now, from its own hooks. */
function Doing({ d }: { d: Detail }) {
  const a = d.run?.activity?.at(-1);
  if (!a) return null;
  const s = Math.max(0, Math.round((Date.now() - a.t) / 1000)),
    live = s < 45;
  return (
    <p className={cn(small, "flex items-center gap-2")}>
      <span
        aria-hidden="true"
        className={cn(
          "size-2 flex-none rounded-full",
          live ? "bg-foreground motion-safe:animate-pulse" : "bg-muted-foreground",
        )}
      />
      <span className="min-w-0 flex-1 truncate">{a.text}</span>
      <span className="flex-none">{live ? "now" : s < 90 ? `${s} s ago` : `${Math.round(s / 60)} min ago`}</span>
    </p>
  );
}
/** Whatever the task asks you to look at. */
export function Body({ i, d }: { i: Item; d: Detail }) {
  const ask = askOf(i),
    q = i.task?.decision;
  if (ask === "retry") return <p className="text-pretty">{i.task?.error || i.line}</p>;
  if (ask === "question")
    return (
      <p className="whitespace-pre-wrap text-pretty">
        {q?.summary && q.summary !== q.text ? `${q.summary}\n${q.text}` : q?.text}
      </p>
    );
  if (ask === "project") return <p>Which project is this for?</p>;
  if (ask === "allow")
    return <p className="text-pretty">The agent asks before it runs something. Its terminal shows what.</p>;
  if (ask === "look") return <p className="text-pretty">The agent waits for you in its terminal.</p>;
  if (ask === "explore")
    return d.run?.explore ? (
      <Long long={d.run.explore.length > 600}>
        <PlanText text={d.run.explore} />
      </Long>
    ) : (
      <Skeleton className="h-16 rounded-md" />
    );
  if (ask === "plan") return <Plan i={i} d={d} />;
  if (i.state === "working")
    return (
      <div className="flex flex-col gap-3">
        <Doing d={d} />
        {(d.run?.progress || d.run?.plan) && <Plan i={i} d={d} />}
      </div>
    );
  if (ask === "result" || i.state === "done") return <Result i={i} d={d} />;
  return null;
}
const risky = (o: string) => /\b(delete|remove|drop|overwrite|discard|wipe)\b/i.test(o);

/** The buttons of a decision, or the seconds left to take it back. */
export function Answers({ i, d, wide, onRevise }: { i: Item; d: Detail; wide?: boolean; onRevise?: () => void }) {
  const waits = useSimple((s) => s.pending[i.key]),
    projects = useView((s) => s.projects),
    [form, setForm] = useState(false),
    ask = askOf(i),
    b = cn("press", wide && "h-11 flex-1 text-lg"),
    then = (label: string, run: () => Promise<unknown>) =>
      later(i.key, label, () => void run().then(() => readDetail(i)));
  if (waits)
    return (
      <div role="status" className="flex min-h-10 items-center gap-2">
        <Icon name="check" className="size-4 flex-none text-success" />
        <span className="min-w-0 flex-1 truncate">
          {waits.label}, sending in <span className="tabular-nums">{waits.left}</span> s
        </span>
        <Button className={tall} onClick={() => takeBack(i.key)}>
          Undo
        </Button>
      </div>
    );
  const see = <SeeAgent i={i} className={b} />;
  if (!ask) return null;
  if (ask === "retry")
    return (
      <Button variant="primary" className={b} onClick={() => void resume(i)}>
        Continue
      </Button>
    );
  if (ask === "look") return see;
  if (ask === "allow")
    return (
      <div className="flex flex-wrap gap-2">
        {see}
        <Button className={b} onClick={() => void allow(i, false)}>
          Do not allow
        </Button>
        <Button variant="primary" className={b} onClick={() => void allow(i, true)}>
          Allow
        </Button>
      </div>
    );
  if (ask === "project")
    return (
      <div className="flex flex-wrap gap-2">
        {projects.slice(0, 12).map((p) => (
          <Button key={p.dir} className={pill} onClick={() => void place(i, p.dir)}>
            {p.name}
          </Button>
        ))}
      </div>
    );
  const revise = () => (setSimple({ to: i.key }), onRevise?.());
  if (ask === "question")
    return (
      <div className="flex flex-wrap gap-2">
        {(i.task?.decision?.options ?? []).map((o) => (
          <Button
            key={o}
            variant={risky(o) ? "danger" : undefined}
            className={cn(pill, "h-auto min-h-9 whitespace-normal py-1.5 text-left")}
            onClick={() => then(o, () => say(i, o))}
          >
            {o}
          </Button>
        ))}
        <Button variant="ghost" className={pill} onClick={revise}>
          Write an answer
        </Button>
      </div>
    );
  const questions = ask === "plan" ? planQuestions(d.run?.plan ?? undefined) : [],
    label = ask === "explore" ? "Making a plan" : "Approved";
  if (form && questions?.length)
    return (
      <Questions
        questions={questions}
        button={b}
        // Under the browser (onRevise) it is a footer and scrolls by itself; elsewhere the page around it scrolls.
        className={onRevise ? "max-h-[60vh] overflow-auto" : "flex-none"}
        onCancel={() => setForm(false)}
        onApprove={(answers) => (setForm(false), then(label, () => approve(i, answers)))}
      />
    );
  return (
    <div className="flex flex-wrap gap-2">
      <Button className={b} onClick={revise}>
        {ask === "explore" ? "Explore more" : "Revise"}
      </Button>
      <Button
        variant="primary"
        className={b}
        disabled={!d.loaded}
        onClick={() => (questions?.length ? setForm(true) : then(label, () => approve(i)))}
      >
        {ask === "explore" ? "Make a plan" : ask === "plan" ? "Approve plan" : "Approve result"}
      </Button>
    </div>
  );
}
