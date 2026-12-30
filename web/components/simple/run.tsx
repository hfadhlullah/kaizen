// The run behind a task, as rows that open: Explore, Plan, Review with the findings to have fixed, Changes, what it left to
// do and your notes. Also the task's own menu.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MarkdownBlocks } from "@components/markdown";
import { PlanText } from "@components/decision";
import { AttachButton, IconButton } from "@components/shared";
import { ask, cn, post } from "@lib/core";
import { parse } from "@lib/markdown";
import { noteBody, parseNotes } from "@lib/notes";
import { flat } from "@lib/run";
import { dataUrls } from "@lib/shared";
import {
  abandon,
  addTask,
  askOf,
  discard,
  fix,
  fullHref,
  goneLater,
  plain,
  leftLines,
  markDone,
  openEditor,
  placeOf,
  readDetail,
  remove,
  reopen,
  saveNotes,
  useView,
  type Detail,
  type Item,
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
import { Long, Plan, Whole } from "./decide.tsx";
import { dropFiles, FileChips, onPasteFiles, useFiles } from "./files.tsx";
import { PhoneMenu, reveal, small, tall } from "./parts.tsx";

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
export function Details({ i, d }: { i: Item; d: Detail }) {
  const [open, setOpen] = useState(""),
    here = useRef<HTMLDivElement>(null),
    r = d.run,
    ask0 = askOf(i),
    over = i.state === "review" || i.state === "done" || i.state === "failed";
  useEffect(() => {
    if (open) reveal(here.current);
  }, [open]);
  if (!r) return null;
  const left = leftLines(r.backlog).filter((x) => !x.done).length,
    found = r.findings.filter((f) => !f.done).length,
    files = r.git?.rows?.length ?? 0,
    notes = parseNotes(r.notes ?? "").length,
    rows: [string, ReactNode, ReactNode?][] = [];
  if (r.explore && ask0 !== "explore") rows.push(["Explore", <PlanText text={r.explore} />]);
  if (over && r.plan) rows.push(["Plan", <Plan i={i} d={d} />]);
  if (r.review)
    rows.push([
      "Review",
      <div className="flex flex-col gap-3">
        <Findings i={i} d={d} />
        {r.findings.length ? (
          <Whole text={r.review} what="review" />
        ) : (
          <Long long={r.review.length > 700}>
            <MarkdownBlocks blocks={parse(r.review)} className="[overflow-wrap:anywhere] [&_h3]:text-[12px]" />
          </Long>
        )}
      </div>,
      found ? `${found} open` : undefined,
    ]);
  if (files) rows.push(["Changes", <Changes i={i} d={d} />, files]);
  if (left) rows.push(["Left to do", <Left i={i} d={d} />, left]);
  rows.push(["Notes", <Notes i={i} d={d} />, notes]);
  return (
    <div className="flex flex-col border-t border-border">
      {rows.map(([name, body, n]) => (
        <div key={name} ref={open === name ? here : undefined} className="border-b border-border">
          <button
            type="button"
            aria-expanded={open === name}
            onClick={() => setOpen(open === name ? "" : name)}
            className="flex min-h-11 w-full items-center gap-3 text-left font-medium max-[640px]:min-h-[52px]"
          >
            <span className="flex-1">{name}</span>
            {!!n && <span className={cn(small, "font-normal tabular-nums")}>{n}</span>}
            <Icon
              name="chev"
              className={cn(
                "size-4 text-muted-foreground transition-transform duration-150",
                open !== name && "-rotate-90",
              )}
            />
          </button>
          {open === name && <div className="in-up pb-4">{body}</div>}
        </div>
      ))}
    </div>
  );
}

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
