// What a task shows to decide on (the plan's steps, what the result changed, a question) and the buttons that answer it.
import { useState } from "react";
import { MarkdownBlocks } from "@components/markdown";
import { PlanText } from "@components/decision";
import { cn } from "@lib/core";
import { planQuestions } from "@lib/decision";
import { attach, parse, preview } from "@lib/markdown";
import { fileUrl, localPort, openFile, parseProgress, shotName, splitShots, type Shot } from "@lib/run";
import {
  agentOpen,
  allow,
  approve,
  askOf,
  canFix,
  canResume,
  fix,
  lead,
  later,
  next,
  openBrowser,
  pageOf,
  place,
  placeOf,
  plain,
  planSteps,
  readDetail,
  resume,
  runApp,
  say,
  setSimple,
  showAgent,
  takeBack,
  useSimple,
  useView,
  type Detail,
  type Item,
} from "@lib/simple";
import { cleanRequest, isImage, sizeLabel, sortedResults, storedUrl, webUrl } from "@lib/task";
import type { Begin, Next, TaskResult } from "@lib/task";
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
export const askedText = (i: Item, d: Detail) =>
  d.sessionRequest ||
  cleanRequest(
    d.data?.task.messages?.find((m) => m.role === "user")?.text || d.run?.request || i.task?.goal || "",
  ).trim();
/** What you asked for, in your own words. */
export function Asked({ i, d }: { i: Item; d: Detail }) {
  const full = askedText(i, d),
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
export function Plan({ i, d, still }: { i: Item; d: Detail; still?: boolean }) {
  const text = planOf(i, d),
    now = i.state === "working" && !still ? parseProgress(d.run?.progress ?? "") : null,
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
    // Full size over the page (FileViewer catches only links it knows, and opens a picture in a tab).
    <button
      type="button"
      aria-label={`Open ${shotName(s)}`}
      onClick={() => openFile(s.src)}
      className="press block w-full overflow-hidden rounded-lg border border-border"
    >
      <img
        src={s.src}
        alt={shotName(s)}
        loading="lazy"
        className="block max-h-[220px] min-h-[72px] w-full object-cover object-top"
      />
    </button>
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
/** Opens the app as the work left it: the page the task names, or its folder's own dev server, started when it is not
 *  running. Nothing to open: null (its pictures are listed beside it). */
export const seeResult = (i: Item, d: Detail, phone: boolean) => {
  const url = linkOf(d);
  if (!url) return null;
  return () => {
    if (phone) setSimple({ look: { url, item: i.key, dir: i.dir } });
    else if (!localPort(url)) void openBrowser(placeOf(i.dir), url, i);
    else void runApp(placeOf(i.dir), d.run?.impl, i);
  };
};
export const useSeeResult = (i: Item, d: Detail) => seeResult(i, d, useNarrow());
/** The page or picture its agent wants you to look at now: designs to pick from, a screen it made. */
export function SeeShown({ i, d, what }: { i: Item; d: Detail; what: string }) {
  const phone = useNarrow(),
    s = d.run?.shown;
  if (!s) return null;
  const go = () => {
    if (s.image) openFile(fileUrl(i.dir, s.image));
    else if (phone) setSimple({ look: { url: s.url!, item: i.key, dir: i.dir } });
    else void openBrowser(placeOf(i.dir), s.url!, i);
  };
  return (
    <Button variant="primary" className={cn(tall, "self-start")} onClick={go}>
      {what}
    </Button>
  );
}
/** The plan, or what exploring found, in a few words for the card in the chat: the whole of it is one press away. */
export function PlanLead({ i, d, explore, onOpen }: { i: Item; d: Detail; explore?: boolean; onOpen: () => void }) {
  const said = explore ? lead(d.run?.explore) : (d.data?.task.decision ?? i.task?.decision)?.summary,
    n = planSteps(planOf(i, d)).length;
  return (
    <div>
      {said && (
        <Long long={said.length > 220} lines="max-h-[4.5em]">
          <p className="text-pretty">{plain(said)}</p>
        </Long>
      )}
      <button
        type="button"
        onClick={onOpen}
        className={cn(small, "min-h-8 underline underline-offset-4 hover:text-foreground max-[640px]:min-h-11")}
      >
        {explore ? "Read what it found" : "Read the plan"}
        {!explore && n ? `, ${n} step${n === 1 ? "" : "s"}` : ""}
      </button>
    </div>
  );
}
const shotsOf = (i: Item, d: Detail) => {
  const pv = d.run && preview(d.run.impl);
  return splitShots(
    pv ? parse(attach(pv.replace(/^\s*<?https?:\/\/\S+>?\s*$/gm, ""), { state: i.dir, kind: "run", id: i.run })) : [],
  );
};
const madeBy = (d: Detail) => (resultOf(d)?.artifacts ?? []).filter((a) => storedUrl(a.url) && !a.missing);
const picturesOf = (i: Item, d: Detail): Shot[] => [
  ...madeBy(d)
    .filter(isImage)
    .map((a) => ({ src: a.url!, alt: a.name })),
  ...shotsOf(i, d).shots,
];
/** What the work made, in parts: a few words, its pictures, its files and how to try it. */
export function madeOf(i: Item, d: Detail) {
  const r = resultOf(d),
    pv = (d.run && preview(d.run.impl)) ?? "",
    { blocks } = shotsOf(i, d);
  return {
    summary: r?.summary && r.title !== "Existing result" ? r.summary : lead(d.run?.impl),
    pics: picturesOf(i, d),
    files: madeBy(d).filter((a) => !isImage(a)),
    test: blocks.length ? { blocks, long: pv.length > 500 } : null,
  };
}
type Made = ReturnType<typeof madeOf>;
export const Pictures = ({ pics }: { pics: Shot[] }) => (
  <div className="flex flex-col gap-2">
    {pics.slice(0, 1).map((s) => (
      <Picture key={s.src} s={s} />
    ))}
    {pics.length > 1 && (
      <div className="grid grid-cols-3 gap-2 [&_img]:h-[72px]">
        {pics.slice(1).map((s) => (
          <Picture key={s.src} s={s} />
        ))}
      </div>
    )}
  </div>
);
export const MadeFiles = ({ files }: { files: Made["files"] }) => (
  <div className="flex flex-col">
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
  </div>
);
export const HowTo = ({ test, className }: { test: NonNullable<Made["test"]>; className?: string }) => (
  <MarkdownBlocks blocks={test.blocks} className={cn("[overflow-wrap:anywhere] [&_h3]:text-[12px]", className)} />
);
/** All of it under each other, for a card in the chat. */
export function Result({ i, d }: { i: Item; d: Detail }) {
  if (!d.loaded) return <Skeleton className="h-24 rounded-md" />;
  const { summary, pics, files, test } = madeOf(i, d);
  return (
    <div className="flex flex-col gap-3">
      {summary && <p className="text-pretty">{summary}</p>}
      {!!pics.length && <Pictures pics={pics.slice(0, 7)} />}
      <PageLink i={i} d={d} />
      {!!files.length && <MadeFiles files={files} />}
      {test && (
        <Long long={test.long}>
          <HowTo test={test} />
        </Long>
      )}
      {!summary && !pics.length && !linkOf(d) && !files.length && !test && (
        <p className="text-muted-foreground">It left no picture or summary. The changed files are under Build.</p>
      )}
    </div>
  );
}
/** The task's page, by its address. */
function PageLink({ i, d }: { i: Item; d: Detail }) {
  const phone = useNarrow(),
    url = linkOf(d);
  if (!url) return null;
  return (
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
  );
}
/** What the agent does now, from its own hooks. */
export function Doing({ d }: { d: Detail }) {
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
  if (ask === "concept") return <p>You chose a design. What next?</p>;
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

const BEGIN: [step: Begin, name: string, what: string][] = [
  ["explore", "Explore", "Look into the idea first"],
  ["concept", "Concept", "See designs and pick one"],
  ["plan", "Plan", "Read a plan before it builds"],
  ["build", "Just build", "No plan first"],
];
/** Where a task starts: the person picks, the one the chat (or Settings) advises is marked. */
export function StartAt({ i, off, onPick }: { i: Item; off: boolean; onPick: (step: Begin) => void }) {
  return (
    <div role="group" aria-label="Where to start" className="grid grid-cols-2 gap-2 max-[420px]:grid-cols-1">
      {BEGIN.map(([step, name, what]) => (
        <Button
          key={step}
          variant={step === (i.task?.suggest ?? "plan") ? "primary" : undefined}
          disabled={off}
          className="press h-auto min-h-14 flex-col items-start justify-center gap-0 whitespace-normal px-3.5 py-2 text-left"
          onClick={() => onPick(step)}
        >
          <b className="text-[15px] font-semibold">{name}</b>
          <span className="text-[13px] font-normal opacity-75">{what}</span>
        </Button>
      ))}
    </div>
  );
}
const NEXT: Record<Next, [name: string, sent: string]> = {
  explore: ["Explore", "Exploring"],
  concept: ["See designs", "Making designs"],
  plan: ["Make a plan", "Making a plan"],
  build: ["Just build", "Building it"],
  finish: ["Finish here", "Finished here"],
  continue: ["Continue", "Opened again"],
};
type Then = (label: string, run: () => Promise<unknown>) => void;
/** What comes after Explore or a concept, in the order the server gives. */
function NextSteps({ i, more, then }: { i: Item; more: () => void; then: Then }) {
  const list = i.task?.path?.next ?? [],
    advised = i.task?.suggest,
    first = advised && list.includes(advised) ? advised : "plan";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {list.map((s) => (
        <Button
          key={s}
          variant={s === first ? "primary" : undefined}
          className={cn("press", tall)}
          onClick={() => then(NEXT[s][1], () => next(i, s))}
        >
          {NEXT[s][0]}
        </Button>
      ))}
      <Button variant="ghost" className={cn("press", tall)} onClick={more}>
        {askOf(i) === "explore" ? "Explore more" : "Change it"}
      </Button>
    </div>
  );
}

/** The buttons of a decision, or the seconds left to take it back. */
export function Answers({
  i,
  d,
  wide,
  seen,
  form: shown = false,
  onRevise,
}: {
  i: Item;
  d: Detail;
  wide?: boolean;
  seen?: boolean; // the button to look at the result stands above, and comes first
  form?: boolean; // a plan's questions stand open from the start (the card in the chat)
  onRevise?: () => void;
}) {
  const waits = useSimple((s) => s.pending[i.key]),
    projects = useView((s) => s.projects),
    [form, setForm] = useState(shown),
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
  if (i.task?.path?.next.length && (ask === "explore" || ask === "concept"))
    return <NextSteps i={i} more={revise} then={then} />;
  const questions = ask === "plan" ? planQuestions(d.run?.plan ?? undefined) : [],
    label = ask === "explore" || ask === "concept" ? "Making a plan" : "Approved",
    // A plan can be all that was wanted.
    end = ask === "plan" && i.task?.path?.next.includes("finish") && (
      <Button
        variant="ghost"
        className={cn("press self-center", tall)}
        onClick={() => then(NEXT.finish[1], () => next(i, "finish"))}
      >
        Finish here
      </Button>
    ),
    // What the review found and nobody fixed is said before a yes, with the way to have it fixed.
    left = ask === "result" && canFix(i) ? (d.run?.findings ?? []).filter((f) => !f.done).map((f) => f.n) : [];
  if (form && questions?.length)
    return (
      <>
        <Questions
          questions={questions}
          button={b}
          // Under the browser (onRevise) it is a footer and scrolls by itself; elsewhere the page around it scrolls.
          className={onRevise ? "max-h-[60vh] overflow-auto" : "flex-none"}
          back={shown ? "Revise" : undefined}
          onCancel={shown ? revise : () => setForm(false)}
          onApprove={(answers) => (setForm(shown), then(label, () => approve(i, answers)))}
        />
        {end}
      </>
    );
  return (
    <div className="flex flex-wrap gap-2">
      <Button className={b} onClick={revise}>
        {ask === "explore" ? "Explore more" : "Revise"}
      </Button>
      {!!left.length && (
        <Button className={b} onClick={() => then("Approved", () => approve(i))}>
          Accept anyway
        </Button>
      )}
      {left.length ? (
        <Button
          variant="primary"
          className={b}
          onClick={() => then(left.length === 1 ? "Fixing it" : `Fixing ${left.length}`, () => fix(i, left))}
        >
          {left.length === 1 ? "Fix it" : `Fix all ${left.length}`}
        </Button>
      ) : (
        <Button
          variant={seen ? undefined : "primary"}
          className={b}
          disabled={!d.loaded}
          onClick={() => (questions?.length ? setForm(true) : then(label, () => approve(i)))}
        >
          {ask === "explore" || ask === "concept" ? "Make a plan" : ask === "plan" ? "Approve plan" : "Approve result"}
        </Button>
      )}
      {end}
    </div>
  );
}
