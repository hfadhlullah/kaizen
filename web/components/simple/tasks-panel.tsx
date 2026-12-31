// Every task by what it needs from you. Active is grouped; Resolved is the finished ones; Scheduled is what starts by itself.
import { useEffect, useState } from "react";
import { AttachButton, IconButton } from "@components/shared";
import { ask, cn, toast } from "@lib/core";
import {
  addTask,
  fullHref,
  grouped,
  isIn,
  useEmptyJoke,
  useSimple,
  useView,
  WORD,
  type Choice,
  type Item,
} from "@lib/simple";
import { Button, Icon, Skeleton } from "@web/ui";
import { dropFiles, FileChips, onPasteFiles, useFiles } from "./files.tsx";
import { Options } from "./options.tsx";
import { Logo, Mark, small, tall } from "./parts.tsx";
import { goneKey } from "./run.tsx";

const TABS = [
  { id: "active", label: "Active" },
  { id: "scheduled", label: "Scheduled" },
  { id: "done", label: "Resolved" },
] as const;
const TASK_JOKES = {
  active: [
    "No active tasks. The to-do list took a day off.",
    "No active tasks. The backlog is suspiciously quiet.",
    "No active tasks. Even the checkboxes are on break.",
    "No active tasks. The office plant is doing all the work.",
    "No active tasks. This is what delegation dreams of.",
    "No active tasks. The queue is enjoying the view.",
  ],
  scheduled: [
    "No schedules. The clock is here for decoration.",
    "No schedules. The alarm clock can sleep in.",
    "No schedules. The calendar took the week off.",
    "No schedules. Nothing has a wake-up call.",
    "No schedules. The timer is between gigs.",
    "No schedules. The automations are off the clock.",
  ],
  done: [
    "Nothing resolved yet. The victory lap is warming up.",
    "Nothing resolved yet. The confetti is still in the box.",
    "Nothing resolved yet. The rubber stamp is bored.",
    "Nothing resolved yet. The trophy shelf has room.",
    "Nothing resolved yet. The checkmarks are on standby.",
    "Nothing resolved yet. The finish line is looking lonely.",
  ],
} as const;
const PAGE = 40; // rows added per press: there can be hundreds of finished tasks
export function TasksPanel({
  project,
  onOpen,
  onClose,
}: {
  project: string;
  onOpen: (i: Item) => void;
  onClose?: () => void;
}) {
  const { items, ready, projects } = useView(),
    pending = useSimple((s) => s.pending),
    [tab, setTab] = useState<(typeof TABS)[number]["id"]>("active"),
    [more, setMore] = useState<Record<string, number>>({}),
    [opts, setOpts] = useState<Choice | null>(null),
    [adding, setAdding] = useState(false),
    [where, setWhere] = useState(""),
    [text, setText] = useState(""),
    pics = useFiles("new-task"),
    dir = project || where || projects[0]?.dir || "",
    list = items.filter((i) => i.task && isIn(i, project) && !pending[goneKey(i)]),
    groups = grouped(list, tab === "done" ? ["done"] : undefined),
    empty = ready && tab !== "scheduled" && !groups.length,
    joke = useEmptyJoke(TASK_JOKES[tab], empty, project);
  const add = async () => {
    const goal = text.trim();
    if (!goal || !dir) return;
    const files = pics.files;
    setText("");
    pics.set([]);
    const t = await addTask(dir, goal, opts ?? undefined, true, files);
    if (!t) return (setText(goal), pics.set(files));
    setAdding(false);
    setOpts(null);
  };
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="chrome flex h-[52px] flex-none items-center gap-1 pl-[max(20px,calc(50%-390px))] pr-3 max-[640px]:hidden">
        <h2 className="flex-1 text-[15px] font-semibold">Tasks</h2>
        {onClose && <IconButton icon="x" label="Hide tasks" onClick={onClose} />}
      </header>
      <div
        role="tablist"
        aria-label="Which tasks"
        className="flex flex-none gap-1 overflow-x-auto px-[max(12px,calc(50%-398px))] pb-2"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "h-8 flex-none rounded-md px-3 text-[13px] font-medium text-muted-foreground hover:text-foreground max-[640px]:h-11 max-[640px]:text-[15px]",
              tab === t.id && "bg-muted text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div
        key={tab}
        role="tabpanel"
        aria-label={TABS.find((t) => t.id === tab)!.label}
        className="in-up min-h-0 flex-1 overflow-y-auto px-[max(12px,calc(50%-398px))] pb-4"
      >
        {tab === "active" && (
          <form onSubmit={(e) => (e.preventDefault(), void add())} {...dropFiles(pics.add)}>
            <div className="flex h-10 items-center gap-3 rounded-md px-2 text-[14px] focus-within:bg-muted max-[640px]:h-12 max-[640px]:text-[17px]">
              <Icon name="plus" className="size-4 flex-none text-muted-foreground" />
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                onFocus={() => setAdding(true)}
                onPaste={onPasteFiles(pics.add)}
                aria-label="Add a task"
                placeholder="Add a task and kaizen starts on it"
                className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
              />
            </div>
            {(adding || text || !!pics.files.length) && (
              <div className="flex flex-col gap-2 px-2 py-2">
                <FileChips {...pics} />
                <div className="flex items-center gap-2">
                  <AttachButton onFiles={pics.add} className="size-9 max-[640px]:size-11" />
                  {!project && (
                    <select
                      aria-label="Project for the task"
                      value={dir}
                      onChange={(e) => (setWhere(e.target.value), setOpts(null))}
                      className="h-9 min-w-0 flex-1 rounded-md border border-border bg-card px-2 text-[13px] max-[640px]:h-11 max-[640px]:text-[16px]"
                    >
                      {projects.map((p) => (
                        <option key={p.dir} value={p.dir}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <span className="flex-1" />
                  <Button
                    type="button"
                    variant="ghost"
                    className={tall}
                    aria-expanded={!!opts}
                    onClick={() => setMore((m) => ({ ...m, opts: m.opts ? 0 : 1 }))}
                  >
                    {more.opts ? "Less" : "More"}
                  </Button>
                  <Button type="submit" variant="primary" className={tall} disabled={!text.trim() || !dir}>
                    Start
                  </Button>
                </div>
                {!!more.opts && <Options dir={dir} value={opts ?? undefined} onChange={setOpts} />}
              </div>
            )}
          </form>
        )}
        {!ready && [0, 1, 2, 3].map((n) => <Skeleton key={n} className="mt-3 block h-10 rounded-md" />)}
        {tab === "scheduled" ? (
          <Scheduled project={project} />
        ) : (
          ready &&
          groups.map((g) => {
            const max = (g.state === "done" ? 20 : 6) + (more[g.state] ?? 0) * PAGE,
              cut = g.list.length > max + 1;
            return (
              <div role="group" aria-label={WORD[g.state]} key={g.state} className="pt-3">
                <h3 className="flex gap-2 px-2 pb-1 text-[13px] font-semibold max-[640px]:text-[15px]">
                  {WORD[g.state]}
                  <span className="font-normal tabular-nums text-muted-foreground">{g.list.length}</span>
                </h3>
                {(cut ? g.list.slice(0, max) : g.list).map((i) => (
                  <Row key={i.key} i={i} onOpen={() => onOpen(i)} />
                ))}
                {cut && (
                  <button
                    type="button"
                    onClick={() => setMore((m) => ({ ...m, [g.state]: (m[g.state] ?? 0) + 1 }))}
                    className={cn(small, "h-9 rounded-md px-2 pl-9 hover:text-foreground max-[640px]:h-12")}
                  >
                    Show {Math.min(PAGE, g.list.length - max)} more
                  </button>
                )}
              </div>
            );
          })
        )}
        {empty && <p className="px-2 pt-6 text-muted-foreground">{joke}</p>}
      </div>
    </div>
  );
}
const Row = ({ i, onOpen }: { i: Item; onOpen: () => void }) => (
  <button
    type="button"
    onClick={onOpen}
    className="grid w-full grid-cols-[16px_minmax(0,1fr)] items-start gap-x-3 rounded-md px-2 py-2 text-left hover:bg-muted max-[640px]:py-2.5"
  >
    <span className="grid h-[1.5em] place-items-center text-base">
      <Mark i={i} />
    </span>
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="truncate text-[14px] font-medium max-[640px]:text-[17px]">{i.title}</span>
      <span className={cn(small, "flex min-w-0 items-center gap-2")}>
        <Logo dir={i.dir} name={i.project} size={14} />
        <span className="min-w-0 flex-1 truncate">{i.line}</span>
      </span>
    </span>
  </button>
);

type Rule = { id: string; name: string; text: string; cron: string; enabled: boolean; next?: number; dir: string };
const when = (at: number) =>
  new Date(at).toLocaleString([], {
    weekday: "long",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
/** Work that starts by itself. Each project keeps its own list, so this reads them when the tab opens. */
function Scheduled({ project }: { project: string }) {
  const projects = useView((s) => s.projects),
    [rules, setRules] = useState<Rule[] | null>(null),
    [n, again] = useState(0),
    dirs = project ? [project] : projects.map((p) => p.dir),
    joke = useEmptyJoke(TASK_JOKES.scheduled, rules?.length === 0, project);
  useEffect(() => {
    let on = true;
    void Promise.all(
      dirs.map((dir) =>
        fetch("/automations", { headers: { "x-kz-dir": dir } })
          .then((r) => r.json())
          .then((j) => (j.rules ?? []).map((r: Rule) => ({ ...r, dir })))
          .catch(() => []),
      ),
    ).then((all) => on && setRules(all.flat()));
    return () => {
      on = false;
    };
  }, [dirs.join(), n]);
  const op = async (r: Rule, op: string) => {
    if (op === "delete" && !(await ask({ title: `Delete ${r.name}?`, confirmLabel: "Delete", danger: true }))) return;
    const j = await fetch("/automations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-kz-dir": r.dir },
      body: JSON.stringify({ op, id: r.id }),
    })
      .then((x) => x.json())
      .catch(() => ({ error: "The board did not answer" }));
    if (j.error || j.why) toast(j.error || j.why);
    else if (op === "run") toast("Started");
    again((x) => x + 1);
  };
  if (!rules) return <Skeleton className="mt-3 block h-14 rounded-md" />;
  return (
    <div className="flex flex-col pt-2">
      {rules.map((r) => (
        <div key={r.dir + r.id} className="flex flex-col gap-2 border-b border-border px-2 py-3 last:border-0">
          <div>
            <b className="block truncate text-[14px] font-medium max-[640px]:text-[17px]">{r.name}</b>
            <span className={cn(small, "flex min-w-0 items-center gap-2")}>
              <Logo dir={r.dir} name={projects.find((p) => p.dir === r.dir)?.name ?? "?"} size={14} />
              <span className="truncate">{!r.enabled ? "Paused" : r.next ? when(r.next) : "Never runs"}</span>
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button className={tall} onClick={() => void op(r, "run")}>
              Run now
            </Button>
            <Button className={tall} onClick={() => void op(r, r.enabled ? "pause" : "resume")}>
              {r.enabled ? "Pause" : "Resume"}
            </Button>
            <Button variant="ghost" className={tall} onClick={() => void op(r, "delete")}>
              Delete
            </Button>
          </div>
        </div>
      ))}
      {!rules.length && <p className="px-2 pt-4 text-muted-foreground">{joke}</p>}
      <a
        href={fullHref({ view: "settings", page: "automations", ...(project ? { dir: project } : {}) })}
        className={cn(small, "flex min-h-11 items-center px-2 no-underline hover:text-foreground")}
      >
        Add or change one in Full
      </a>
    </div>
  );
}
