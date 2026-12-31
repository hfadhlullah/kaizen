// The run behind a task as one line of steps that open: what you asked, the plan, the build with its changed lines, the review
// with the findings to have fixed, and the end. Also the task's own menu.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MarkdownBlocks } from "@components/markdown";
import { PlanText } from "@components/decision";
import { AttachButton, IconButton } from "@components/shared";
import { ask, cn, post } from "@lib/core";
import { attach, parse } from "@lib/markdown";
import { noteBody, parseNotes } from "@lib/notes";
import { flat, parseProgress } from "@lib/run";
import { dataUrls } from "@lib/shared";
import {
  choosing,
  abandon,
  addTask,
  askOf,
  canResume,
  discard,
  fix,
  fullHref,
  goneLater,
  inWords,
  plain,
  leftLines,
  markDone,
  next,
  openEditor,
  placeOf,
  readDetail,
  remove,
  reopen,
  reopenSession,
  reviewNote,
  saidIn,
  saveNotes,
  setSimple,
  showOpen,
  stepStates,
  useSimple,
  useView,
  type Detail,
  type Concept,
  type Item,
  type Said,
  type StepId,
  type StepState,
} from "@lib/simple";
import {
  Button,
  Checkbox,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  Input,
  Skeleton,
} from "@web/ui";
import {
  Answers,
  askedText,
  Body,
  Doing,
  HowTo,
  Long,
  madeOf,
  MadeFiles,
  Pictures,
  Plan,
  PlanLead,
  SeeShown,
  useSeeResult,
  Whole,
} from "./decide.tsx";
import { dropFiles, FileChips, onPasteFiles, useFiles } from "./files.tsx";
import { Dot, Fold, HEAD, Line, PhoneMenu, reveal, small, tall, TREE, Twig } from "./parts.tsx";
import { Send } from "./ship.tsx";

/** A step only the full view has: a link there, for this one visit. */
export const InFull = ({ children, to }: { children: ReactNode; to: Record<string, string> }) => (
  <a
    href={fullHref(to)}
    className="flex min-h-11 w-full items-center gap-3 py-2 text-left text-muted-foreground no-underline hover:text-foreground max-[640px]:min-h-[52px]"
  >
    <span className="min-w-0 flex-1">{children}</span>
    <span className={cn(small, "flex-none")}>Open in Full</span>
  </a>
);

/** What the review found: all ticked at first. Untick some, or none. */
function Findings({ i, d }: { i: Item; d: Detail }) {
  const all = d.run!.findings,
    open = all.filter((f) => !f.done),
    [off, setOff] = useState<number[]>([]),
    [going, setGoing] = useState(false),
    picks = open.filter((f) => !off.includes(f.n)),
    every = picks.length === open.length,
    can = i.state !== "working";
  if (!all.length) return null;
  return (
    <div className="flex flex-col gap-1">
      {all.map((f) => (
        <label
          key={f.n}
          className={cn(
            "flex min-h-9 items-start gap-3 py-1.5 max-[640px]:min-h-11",
            f.done && "text-muted-foreground",
          )}
        >
          <Checkbox
            checked={f.done || !off.includes(f.n)}
            disabled={f.done || !can}
            onCheckedChange={(v) => setOff(v === true ? off.filter((x) => x !== f.n) : [...off, f.n])}
            aria-label={flat(f.text)}
            className="mt-[3px] flex-none"
          />
          <span className="min-w-0 flex-1 text-pretty [overflow-wrap:anywhere]">{flat(f.text)}</span>
          {f.done && <span className={cn(small, "flex-none")}>Fixed</span>}
        </label>
      ))}
      {!!open.length && can && (
        <div className="flex justify-between gap-2 pt-2">
          <Button variant="ghost" className={tall} onClick={() => setOff(every ? open.map((f) => f.n) : [])}>
            {every ? "Select none" : "Select all"}
          </Button>
          <Button
            className={tall}
            disabled={!picks.length || going}
            onClick={() => {
              setGoing(true);
              void fix(
                i,
                picks.map((f) => f.n),
              ).finally(() => (setGoing(false), void readDetail(i)));
            }}
          >
            {every ? "Fix all" : `Fix ${picks.length} selected`}
          </Button>
        </div>
      )}
    </div>
  );
}
const tone = (l: string) =>
  l[0] === "+"
    ? "bg-success/10 text-success"
    : l[0] === "-"
      ? "bg-danger/10 text-danger"
      : l[0] === "@"
        ? "text-muted-foreground"
        : "";
/** One file's changed lines, read when it opens. */
function Lines({ i, path }: { i: Item; path: string }) {
  const [got, setGot] = useState<{ lines: string[]; more?: boolean } | string | null>(null);
  useEffect(() => {
    let on = true;
    const q = new URLSearchParams({ dir: i.dir, id: i.run!, path });
    fetch("/run-diff?" + q)
      .then(async (r) => ({ ok: r.ok, v: await r.json() }))
      .then(
        ({ ok, v }) => on && setGot(ok ? v : v.error || "Could not read this file"),
        () => on && setGot("The board did not answer"),
      );
    return () => {
      on = false;
    };
  }, [i.key, path, i.at]);
  if (!got) return <Skeleton className="h-16 rounded-md" />;
  if (typeof got === "string") return <p className={small}>{got}</p>;
  if (!got.lines.length) return <p className={small}>No lines to show for this file.</p>;
  return (
    <>
      <pre className="max-h-[420px] overflow-auto rounded-md border border-border bg-background py-2 font-mono text-[12px] leading-relaxed max-[640px]:text-[13px]">
        {got.lines.map((l, n) => (
          <span key={n} className={cn("block w-fit min-w-full px-3", tone(l))}>
            {l || " "}
          </span>
        ))}
      </pre>
      {!!got.more && <p className={small}>The rest of this file is in the editor.</p>}
    </>
  );
}
function Changes({ i, d }: { i: Item; d: Detail }) {
  const [open, setOpen] = useState(""),
    rows = d.run?.git?.rows ?? [],
    tree = useView((s) => s.projects)
      .find((p) => p.dir === i.dir)
      ?.trees.find((t) => !t.main && !!d.run?.branch && t.branch === d.run.branch.branch)?.path;
  return (
    <div className="flex flex-col gap-1">
      {rows.map((f) => (
        <div key={f.path}>
          <button
            type="button"
            aria-expanded={open === f.path}
            onClick={() => setOpen(open === f.path ? "" : f.path)}
            className="flex min-h-9 w-full items-center gap-2.5 text-left font-mono text-[13px] max-[640px]:min-h-11 max-[640px]:text-[14px]"
          >
            <Icon
              name="chev"
              className={cn("size-3.5 flex-none text-muted-foreground", open !== f.path && "-rotate-90")}
            />
            <span className="min-w-0 flex-1 truncate" title={f.path}>
              {f.path}
            </span>
            <span className="tabular-nums text-success">+{f.add}</span>
            {!!f.del && <span className="tabular-nums text-danger">−{f.del}</span>}
          </button>
          {open === f.path && (
            <div className="flex flex-col gap-2 pb-3">
              <Lines i={i} path={f.path} />
              <div className="flex gap-2">
                <Button className={tall} onClick={() => openEditor(placeOf(i.dir, tree), f.path)}>
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  className={cn(tall, "text-danger")}
                  onClick={async () => {
                    const yes = await ask({
                      title: `Discard the changes to ${f.path.split("/").pop()}?`,
                      description:
                        f.code === "?" || f.code === "??"
                          ? "This deletes the new file. It cannot be undone."
                          : "The file goes back to how it was. It cannot be undone.",
                      confirmLabel: "Discard",
                      danger: true,
                    });
                    if (yes && (await discard(i, f.path))) void readDetail(i);
                  }}
                >
                  Discard
                </Button>
              </div>
            </div>
          )}
        </div>
      ))}
      {!!rows.length && <InFull to={{ view: "board", run: i.run!, dir: i.dir }}>Pick files one by one</InFull>}
    </div>
  );
}
function Left({ i, d }: { i: Item; d: Detail }) {
  const [done, setDone] = useState<number[]>([]),
    items = useView((s) => s.items),
    made = (text: string) => items.some((x) => x.dir === i.dir && x.task && plain(x.task.goal ?? "").trim() === text),
    list = leftLines(d.run?.backlog).filter((x) => !x.done);
  return (
    <div role="list" className="flex flex-col">
      {list.map((x) => (
        <div role="listitem" key={x.n} className="flex min-h-11 items-center gap-3 py-1">
          <span className="min-w-0 flex-1 text-pretty [overflow-wrap:anywhere]">{x.text}</span>
          {done.includes(x.n) || made(x.text) ? (
            <span className={small}>In To do</span>
          ) : (
            <Button
              className={tall}
              onClick={async () => {
                setDone((s) => [...s, x.n]);
                if (!(await addTask(i.dir, x.text, undefined, false))) setDone((s) => s.filter((n) => n !== x.n));
              }}
            >
              Make task
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
function Notes({ i, d }: { i: Item; d: Detail }) {
  const [v, setV] = useState(""),
    pics = useFiles(`note:${i.key}`),
    list = parseNotes(d.run?.notes ?? ""),
    again = () => readDetail(i);
  return (
    <div className="flex flex-col gap-2">
      {list.map((x, n) => (
        <div key={n} className="flex items-start gap-3">
          <Icon name="note" className="mt-1 size-4 flex-none text-muted-foreground" />
          <span className="min-w-0 flex-1 whitespace-pre-wrap text-pretty [overflow-wrap:anywhere]">{x.text}</span>
          <IconButton
            size="sm"
            icon="x"
            label="Remove this note"
            className="max-[640px]:size-11"
            onClick={() => {
              const text = list
                .filter((y) => y !== x)
                .map((y) => (y.at ? `[${y.at}] ` : "") + y.text.replace(/\n/g, "\n  "))
                .join("\n");
              void saveNotes(i, text ? text + "\n" : "").then(again);
            }}
          />
        </div>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const text = v.trim();
          const files = pics.files;
          if (!text && !files.length) return;
          setV("");
          pics.set([]);
          void dataUrls(files)
            .then((f) => post("/note", noteBody({ kind: "run", state: i.dir, id: i.run }, text, f)))
            .then((r) => (r.ok ? again() : (setV(text), pics.set(files))));
        }}
        {...dropFiles(pics.add)}
      >
        <FileChips {...pics} />
        <div className="flex items-center gap-1">
          <AttachButton onFiles={pics.add} className="size-9 flex-none max-[640px]:size-11" />
          <Input
            value={v}
            onChange={(e) => setV(e.target.value)}
            aria-label="Add a note"
            placeholder="Something the agent should know"
            onPaste={onPasteFiles(pics.add)}
            className="h-10 text-[14px] max-[640px]:h-11 max-[640px]:text-[16px]"
          />
        </div>
      </form>
    </div>
  );
}
type Sub = {
  key: string;
  text: ReactNode;
  st?: "done" | "doing";
  right?: ReactNode;
  body?: ReactNode;
  go?: () => void;
};
type Step = {
  id: StepId | `concept${number}`;
  st?: StepState; // a concept's own; a step's comes from stepStates
  name: string;
  note?: string;
  subs: Sub[];
  body?: ReactNode;
  under?: ReactNode;
};
/** A chosen design: what it is for and its screens; while you still choose, the cards. */
const ConceptBody = ({ i, c }: { i: Item; c: Concept }) => (
  <div className="flex flex-col gap-3">
    {c.text && (
      <Long long={c.text.length > 600}>
        <MarkdownBlocks blocks={parse(c.text)} className="[overflow-wrap:anywhere] [&_h3]:text-[12px]" />
      </Long>
    )}
    {!!c.shots.length && (
      <Pictures
        pics={c.shots.map((p) => ({
          src: `/concept-shot?dir=${encodeURIComponent(i.dir)}&name=${encodeURIComponent(c.name ?? "")}&p=${encodeURIComponent(p)}`,
          alt: "",
        }))}
      />
    )}
    {!c.text && !c.shots.length && <p className={small}>Its details stand in the plan.</p>}
  </div>
);
/** What happened in a step; one with more behind it opens in place. `on`: the line goes on below it. */
function Small({ s, open, onOpen, on }: { s: Sub; open: boolean; onOpen: () => void; on: boolean }) {
  const line = (
    <>
      <span className={cn("min-w-0 flex-1", !open && "line-clamp-2", s.st === "doing" && "text-foreground")}>
        {s.text}
      </span>
      {s.right && <span className="flex-none tabular-nums">{s.right}</span>}
      {s.body && (
        <Icon
          name="chev"
          className={cn(
            "mt-0.5 size-3.5 flex-none max-[640px]:mt-1 transition-transform duration-150",
            !open && "-rotate-90",
          )}
        />
      )}
    </>
  );
  const row = cn(
    small,
    "relative flex min-h-[38px] w-full items-start gap-3 py-[10px] pl-11 text-left leading-[18px] max-[640px]:min-h-12 max-[640px]:py-[13px] max-[640px]:leading-[22px]",
  );
  return (
    <li className="relative">
      {on && <Line className="inset-y-0" />}
      <Fold open enter>
        <div className="relative">
          <Twig doing={s.st === "doing"} />
          {s.body || s.go ? (
            <button
              type="button"
              aria-expanded={s.body ? open : undefined}
              onClick={s.go ?? onOpen}
              className={cn(row, "hover:text-foreground")}
            >
              {line}
            </button>
          ) : (
            <div className={row}>{line}</div>
          )}
          {s.body && (
            <Fold open={open}>
              <div className="pb-4 pl-11 pt-1">{s.body}</div>
            </Fold>
          )}
        </div>
      </Fold>
    </li>
  );
}
const FEW = 6;
/** A step's small dots. Of a long list the first few, and while it works the newest. */
function Smalls({
  subs,
  open,
  toggle,
  last,
}: {
  subs: Sub[];
  open: string;
  toggle: (k: string) => void;
  last: boolean; // no step follows: the line ends at the last dot
}) {
  const [all, setAll] = useState(false),
    steps = subs.filter((s) => s.st),
    hidden = all || steps.length <= FEW + 1 ? 0 : steps.length - FEW,
    newest = steps.some((s) => s.st === "doing"),
    more: Sub[] = hidden
      ? [{ key: "more", text: `${hidden} ${newest ? "earlier" : "more"}`, go: () => setAll(true) }]
      : [],
    show = [
      ...(newest ? more : []),
      ...(newest ? steps.slice(hidden) : steps.slice(0, steps.length - hidden)),
      ...(newest ? [] : more),
      ...subs.filter((s) => !s.st),
    ];
  return (
    <ul className="flex flex-col gap-0 p-0">
      {show.map((s, n) => (
        <Small key={s.key} s={s} open={open === s.key} onOpen={() => toggle(s.key)} on={last && n < show.length - 1} />
      ))}
    </ul>
  );
}
const Talk = ({ list }: { list: Said[] }) => (
  <div className="flex flex-col gap-3">
    {list.map(({ m, user }) => (
      <div key={m.id}>
        <div className={small}>{user ? "You" : "kaizen"}</div>
        <p className="whitespace-pre-wrap text-pretty [overflow-wrap:anywhere]">{m.text}</p>
      </div>
    ))}
  </div>
);
/** The task's story on one line: a big dot for each step, small ones for what happened in it. Each opens where it stands.
 *  Every task has it, and it holds only what the task has reached: one not started is what you asked and an empty dot to
 *  start from, and the line grows from there. `now` is what can be done at the step it stands at (start it, stop it).
 *  With `onStep` it is the short one of the card in the chat: a step opens the task's page there, and only what happens now
 *  or waits for you stands under it. `asked`: the chat asks about it. */
export function Trail({
  i,
  d,
  onAsk,
  now,
  onStep,
  asked: waits,
}: {
  i: Item;
  d: Detail;
  onAsk?: () => void;
  now?: ReactNode;
  onStep?: (id: string) => void;
  asked?: boolean;
}) {
  const [picked, setOpen] = useState<string | null>(null),
    [all, setAll] = useState(false),
    here = useRef<HTMLLIElement>(null),
    had = useRef<number | null>(null),
    r = d.run,
    said = saidIn(d.data?.task),
    count = Object.values(said).reduce((n, x) => n + x.length, 0),
    ask0 = askOf(i),
    full = askedText(i, d) || i.title,
    // The title stands above: what follows it, and the whole when the title is too long to show.
    asked = full.startsWith(i.title + "\n") ? full.slice(i.title.length).trim() : full,
    made = madeOf(i, d),
    see = useSeeResult(i, d),
    // Its pictures are on the page, when it is nothing that opens by itself.
    look = see ?? (onStep && (made.pics.length || made.files.length) ? () => onStep("done") : null),
    going = i.state !== "done" && i.state !== "todo",
    path = i.task?.path,
    ended = i.state === "done" ? path?.ended : undefined, // you finished it after that step
    // The concept at work, by its place among those shown: the one you still choose, or the chosen one while nothing follows it.
    shown = (r?.concepts ?? []).filter((c) => going || !c.choosing),
    still = shown.findIndex((c) => c.choosing),
    choice = still < 0 && going && path?.step === "concept" ? shown.findLastIndex((c) => !c.earlier) : still,
    // What you are asked about is open from the start.
    open =
      picked ??
      (choice >= 0 ? `concept${choice}` : null) ??
      (ask0 === "plan" || ask0 === "explore"
        ? ask0
        : ask0 === "result"
          ? "made"
          : i.state === "todo" && asked && asked !== i.title
            ? "request"
            : ""),
    toggle = (k: string) => setOpen(open === k ? "" : k),
    step = useSimple((s) => (!onStep && s.open === i.key ? s.step : null));
  // A step pressed on the card in the chat is open here.
  useEffect(() => {
    if (!step || (step === "concept" && !shown.length)) return; // a concept is known once the run is read
    if (step !== "done") setOpen(step === "concept" ? `concept${Math.max(0, shown.length - 1)}` : step); // the result stands open by itself
    setSimple({ step: null });
  }, [step, shown.length]);
  useEffect(() => {
    // once it has its height
    const t = picked && setTimeout(() => reveal(here.current), 380);
    return () => clearTimeout(t || undefined);
  }, [picked]);
  // A message that comes in, yours or its answer, opens where it was said.
  useEffect(() => {
    if (!d.loaded) return;
    const newest = Object.entries(said)
      .flatMap(([k, x]) => x.map((y) => ({ k, at: Number(new Date(y.m.at ?? 0)) })))
      .sort((a, b) => a.at - b.at)
      .at(-1);
    if (had.current !== null && count > had.current && newest) setOpen("said-" + newest.k);
    had.current = count;
  }, [count, d.loaded]);
  const found = r?.findings.filter((f) => !f.done) ?? [],
    open0 = shown[choice],
    base = stepStates(i, ask0, i.task?.runStage, {
      plan: !!r?.plan,
      impl: !!r?.impl,
      fixing: !!r?.review && !!found.length,
    }),
    pick = open0 ? choosing(base, open0.before) : { states: base, concept: "done" as StepState },
    states = pick.states,
    talk = (id: StepId): Sub[] =>
      said[id].length
        ? [
            {
              key: "said-" + id,
              text:
                said[id].length === 1
                  ? said[id][0]!.user
                    ? "Your message"
                    : "1 update"
                  : `${said[id].length} updates`,
              body: <Talk list={said[id]} />,
            },
          ]
        : [],
    // With no plan asked for, what was said before the build belongs to the step it was said in.
    before =
      !path?.steps?.length || path.steps.includes("plan")
        ? null
        : path.steps.includes("concept")
          ? "concept"
          : path.steps.includes("explore")
            ? "explore"
            : "build",
    left = leftLines(r?.backlog).filter((x) => !x.done).length,
    files = r?.git?.rows?.length ?? 0,
    notes = parseNotes(r?.notes ?? "").length,
    approved = d.data?.task.messages?.some((m) => m.type === "confirm"),
    accepted = d.data?.task.messages?.some((m) => m.type === "accept"),
    work = parseProgress(r?.progress ?? "")?.steps ?? [],
    steps: Step[] = [
      {
        id: "request",
        name: "You asked",
        // Opens on every task, also when the title is all there is.
        body: <p className="whitespace-pre-wrap text-pretty [overflow-wrap:anywhere]">{asked || full}</p>,
        subs:
          r && (notes || i.state !== "done")
            ? [
                {
                  key: "notes",
                  text: notes ? `${notes} note${notes === 1 ? "" : "s"} for the agent` : "Add a note for the agent",
                  body: <Notes i={i} d={d} />,
                },
              ]
            : [],
      },
      {
        id: "plan",
        name: i.state === "todo" ? "Where do you want to start?" : i.task ? "Plan" : "Work", // a session you gave work to yourself has no plan here
        note: approved && states.plan === "done" ? "You approved it" : undefined,
        body: r?.plan || ask0 === "plan" ? <Plan i={i} d={d} still /> : undefined,
        under:
          ask0 === "plan" ? (
            <div className="flex flex-col gap-3">
              {onStep && <PlanLead i={i} d={d} onOpen={() => onStep("plan")} />}
              {/* its questions are known once it is read */}
              {(!onStep || d.loaded) && <Answers i={i} d={d} wide form={!!onStep} />}
            </div>
          ) : undefined,
        subs: before ? [] : talk("plan"),
      },
      {
        id: "build",
        name: "Build",
        note: work.length ? `${work.filter((s) => s.st === "done").length} of ${work.length}` : undefined,
        // Its report; the steps below it are only there when the work kept a list.
        body: r?.impl ? (
          <Long long={r.impl.length > 700}>
            <MarkdownBlocks
              blocks={parse(attach(r.impl, { state: i.dir, kind: "run", id: i.run }))}
              className="[overflow-wrap:anywhere] [&_h3]:text-[12px]"
            />
          </Long>
        ) : undefined,
        subs: [
          // What is still to come stands in the plan; here only what was reached.
          ...work.flatMap((s, n): Sub[] => {
            const st = i.state === "done" ? "done" : s.st;
            return st === "todo" ? [] : [{ key: "w" + n, text: plain(s.text), st }];
          }),
          ...(before === "build" ? talk("plan") : []),
          ...talk("build"),
          ...(files
            ? [{ key: "files", text: `${files} file${files === 1 ? "" : "s"} changed`, body: <Changes i={i} d={d} /> }]
            : []),
        ],
      },
      {
        id: "review",
        name: "Review",
        note: r?.review ? reviewNote(r.findings, i.state) : undefined,
        body: r?.review ? (
          <div className="flex flex-col gap-3">
            <Findings i={i} d={d} />
            {r.findings.length ? (
              <Whole text={r.review} what="review" />
            ) : (
              <Long long={r.review.length > 700}>
                <MarkdownBlocks blocks={parse(r.review)} className="[overflow-wrap:anywhere] [&_h3]:text-[12px]" />
              </Long>
            )}
          </div>
        ) : undefined,
        subs: [
          ...talk("review"),
          ...(left ? [{ key: "left", text: `${left} left to do`, body: <Left i={i} d={d} /> }] : []),
        ],
      },
      {
        id: "done",
        name: i.state === "done" ? "Done" : "Result",
        note: accepted && i.state === "done" ? "You accepted it" : undefined,
        ...((i.state === "done" || ask0 === "result") && {
          under: (
            <div className="flex flex-col gap-4 empty:hidden">
              {made.summary && (
                <Long long={made.summary.length > 220} lines="max-h-[4.5em]">
                  <p className="text-pretty">{made.summary}</p>
                </Long>
              )}
              {ask0 === "result" && look && (
                <Button variant="primary" className={cn(tall, "self-start")} onClick={look}>
                  See the result
                </Button>
              )}
              {ask0 === "result" && <Answers i={i} d={d} wide seen={!!look} />}
              {i.state === "done" && <Send i={i} d={d} />}
            </div>
          ),
        }),
        subs: [
          ...(i.state === "done" || ask0 === "result"
            ? [
                ...(see && ask0 !== "result" ? [{ key: "see", text: "See the result", go: see }] : []),
                ...(made.pics.length
                  ? [
                      {
                        key: "made",
                        text: `${made.pics.length} picture${made.pics.length === 1 ? "" : "s"}`,
                        body: <Pictures pics={made.pics} />,
                      },
                    ]
                  : []),
                ...(made.files.length
                  ? [
                      {
                        key: "docs",
                        text: `${made.files.length} file${made.files.length === 1 ? "" : "s"} to read`,
                        body: <MadeFiles files={made.files} />,
                      },
                    ]
                  : []),
                ...(made.test
                  ? [
                      {
                        key: "test",
                        text: "How to test",
                        body: <HowTo test={made.test} className="[&>h3:first-child]:hidden" />,
                      },
                    ]
                  : []),
              ]
            : []),
          ...talk("done"),
          ...(onAsk ? [{ key: "ask", text: "Ask for a change", go: onAsk }] : []),
          ...(i.state === "done" && !i.session && canResume(i)
            ? [
                {
                  key: "again",
                  text: "Continue its session, with all it knows about this task",
                  go: () => void reopenSession(i).then((key) => key && showOpen(key)),
                },
              ]
            : []),
        ],
      },
    ];
  if (r?.explore || states.explore !== "done")
    steps.splice(1, 0, {
      id: "explore",
      name: "Explore",
      body: r?.explore ? <PlanText text={r.explore} /> : undefined,
      under:
        ask0 === "explore" ? (
          <div className="flex flex-col gap-3">
            {onStep && <PlanLead i={i} d={d} explore onOpen={() => onStep("explore")} />}
            <Answers i={i} d={d} wide />
          </div>
        ) : undefined,
      subs: [...talk("explore"), ...(before === "explore" ? talk("plan") : [])],
    });
  // A concept stands where it was chosen: before the plan, after it, or after any later step.
  shown.forEach((c, n) => {
    const k = c.before ? steps.findIndex((s) => s.id === c.before) : -1;
    steps.splice(k < 0 ? steps.length : k, 0, {
      id: `concept${n}`,
      st: c === open0 ? pick.concept : "done",
      name: "Concept",
      note: c.choosing ? undefined : c.earlier ? `${c.title}, chosen earlier` : c.title,
      body: <ConceptBody i={i} c={c} />,
      under:
        c === open0 && ask0 === "concept" ? (
          <div className="flex flex-col gap-3">
            <p>You chose {c.title}. What next?</p>
            <Answers i={i} d={d} wide />
          </div>
        ) : onStep && c === open0 && c.choosing && c.text ? (
          <ConceptBody i={i} c={c} />
        ) : undefined,
      subs: before === "concept" && n === shown.length - 1 ? talk("plan") : [],
    });
  });
  const stOf = (s: Step): StepState => s.st ?? states[s.id as StepId];
  // Only what the task has reached, and of that what left something behind.
  const reached = steps.filter((s) => {
      const st = stOf(s);
      // One not started has its next step as an empty dot, so the line is there from the beginning.
      if (i.state === "todo") return s.id === "request" || s.id === "plan";
      // Built without a plan to approve, or ended before the build: only the steps you used.
      if ((s.id === "plan" && path?.direct) || (s.id === "done" && ended)) return false;
      return (
        st !== "todo" &&
        (st !== "done" || s.id === "request" || s.id === "done" || !!(s.body || s.note || s.subs.length))
      );
    }),
    at = i.state === "todo" ? "plan" : reached.find((s) => stOf(s) !== "done")?.id,
    // A question, a stop or a missing project is asked at the step it stopped.
    asks = ask0 && !["plan", "explore", "concept", "result"].includes(ask0),
    // On the card, what is behind you folds into one row once it is more than two steps.
    behind = onStep && at ? reached.findIndex((s) => s.id === at) : 0,
    fold = behind > 2 && !all;
  // The card's small dots: what is being done, and what the review left open.
  const brief = (s: Step): Sub[] =>
    s.id === "review" && i.state === "review"
      ? [
          ...found.slice(0, 2).map((f) => ({ key: "f" + f.n, text: inWords(f.text), go: () => onStep!("review") })),
          ...(found.length > 2
            ? [{ key: "f-more", text: `${found.length - 2} more`, go: () => onStep!("review") }]
            : []),
        ]
      : s.subs.filter((x) => s.id === at && x.st === "doing");
  return (
    <ol aria-label="Progress" className={TREE}>
      {fold && (
        <li className="relative pb-(--g)">
          <Line className="top-(--h) h-full" />
          <button type="button" aria-expanded={false} onClick={() => setAll(true)} className={cn(HEAD, "relative")}>
            <Dot st="done" />
            <span className="flex-1 text-muted-foreground">{behind} steps done</span>
            <Icon name="chev" className="size-4 flex-none -rotate-90 text-muted-foreground" />
          </button>
        </li>
      )}
      {reached.map((s, n) => {
        if (fold && n < behind) return null;
        const at0 = stOf(s),
          st = waits && s.id === at && at0 === "now" ? "wait" : at0,
          on = !onStep && open === s.id,
          subs = onStep ? brief(s) : s.subs,
          end = n === reached.length - 1,
          note = st === "wait" ? "Waits for you" : st === "bad" ? "Stopped" : st === "todo" ? undefined : s.note,
          head = (
            <>
              <Dot st={st} />
              <span className={cn("flex-1 font-medium", st === "todo" && "text-muted-foreground")}>
                {s.name}
                <span className="sr-only">, {STANDS[st]}</span>
              </span>
              {note && (
                <span className={cn(small, "min-w-0 max-w-[65%] truncate font-normal tabular-nums")}>{note}</span>
              )}
              {s.body && !onStep && (
                <Icon
                  name="chev"
                  className={cn(
                    "size-4 flex-none text-muted-foreground transition-transform duration-150",
                    !on && "-rotate-90",
                  )}
                />
              )}
            </>
          ),
          row = HEAD;
        return (
          <li
            key={s.id}
            ref={on || subs.some((x) => x.key === open) ? here : undefined}
            aria-current={st === "now" || st === "wait" ? "step" : undefined}
            className={cn("grow-in relative", !end && "pb-(--g)")}
          >
            {!end && <Line className="top-(--h) h-full" />}
            <div className="relative">
              {end && !!subs.length && <Line className="bottom-0 top-(--h)" />}
              {onStep ? (
                <button type="button" onClick={() => onStep(s.id)} className={row}>
                  {head}
                </button>
              ) : s.body ? (
                <button type="button" aria-expanded={on} onClick={() => toggle(s.id)} className={row}>
                  {head}
                </button>
              ) : (
                <div className={row}>{head}</div>
              )}
              {s.body && !onStep && (
                <Fold open={on}>
                  <div className="pb-3 pl-11 pt-1">{s.body}</div>
                </Fold>
              )}
              {s.under && <div className="pb-3 pl-11 pt-1 empty:hidden">{s.under}</div>}
              {s.id === at && (
                <div className="flex flex-col gap-3 pb-3 pl-11 pt-1 empty:hidden">
                  {going && ask0 !== "result" && (
                    <SeeShown i={i} d={d} what={open0 || s.id === "plan" ? "See the designs" : "See the page"} />
                  )}
                  {asks && (
                    <>
                      <Body i={i} d={d} />
                      <Answers i={i} d={d} wide />
                    </>
                  )}
                  {st === "now" && !(onStep && subs.length) && <Doing d={d} />}
                  {now}
                </div>
              )}
            </div>
            {end && ended && !onStep && (
              <div className="pb-3 pl-11 pt-1">
                <Button className={tall} onClick={() => void next(i, "continue")}>
                  Continue
                </Button>
              </div>
            )}
            {!!subs.length && <Smalls subs={subs} open={open} toggle={toggle} last={end} />}
          </li>
        );
      })}
    </ol>
  );
}
const STANDS: Record<StepState, string> = {
  done: "done",
  now: "working on it",
  wait: "waits for you",
  bad: "stopped",
  todo: "not yet",
};

/** A task that was asked to go: hidden at once, gone when the Undo has passed. */
export const goneKey = (i: Item) => "gone\n" + i.key;
export function TaskMenu({ i, onEdit, onGone }: { i: Item; onEdit: () => void; onGone: () => void }) {
  const a = i.task?.actions,
    run = i.task?.legacy?.kind === "run",
    drop = (label: string, f: () => Promise<unknown>) => () => (onGone(), goneLater(goneKey(i), label, () => void f())),
    items = [
      ...(i.state === "todo" && !run ? [{ id: "edit", name: "Edit", run: onEdit }] : []),
      ...(a?.done ? [{ id: "done", name: "Mark done", run: () => void markDone(i) }] : []),
      ...(a?.reopen ? [{ id: "reopen", name: "Open again", run: () => void reopen(i) }] : []),
      ...(a?.delete
        ? [{ id: "delete", name: "Delete", run: drop("Task deleted", () => remove(i)) }]
        : a?.abandon || (run && i.state !== "done")
          ? [{ id: "abandon", name: "Abandon", run: drop("Task abandoned", () => abandon(i)) }]
          : []),
      {
        id: "full",
        name: "Open in Full",
        note: "Older results, run again, archive",
        // A run from before Tasks has no task page there, only its run.
        run: () =>
          location.assign(
            fullHref(run ? { view: "board", run: i.run!, dir: i.dir } : { view: "task", task: i.id, dir: i.dir }),
          ),
      },
    ],
    dots = <IconButton icon="more" label="Task menu" data-corner="" />;
  return (
    <PhoneMenu
      title={i.title}
      trigger={dots}
      items={items}
      desk={
        <DropdownMenu>
          <DropdownMenuTrigger asChild>{dots}</DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {items.map((x) => (
              <DropdownMenuItem key={x.id} onSelect={x.run}>
                {x.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      }
    />
  );
}
