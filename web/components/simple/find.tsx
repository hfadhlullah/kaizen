// Search, a page of its own: one field and a plain list. The matching is the board's (lib/search), over what Simple shows:
// projects, sessions, tasks and what was said. With nothing typed it lists sessions and tasks, what needs you first.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@lib/core";
import { send, useHome } from "@lib/home";
import { match, score, type Item as Hit } from "@lib/search";
import { goProject, needsYou, openOld, showOpen, useSimple, useView, WORD, type Item } from "@lib/simple";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList, Icon } from "@web/ui";
import { Logo, Mark, OpenMark } from "./parts.tsx";

type Row = Pick<Hit, "group" | "title" | "sub" | "when" | "hay" | "ico" | "act" | "dot"> & {
  mark?: ReactNode;
  all?: string;
};
const GROUPS = ["Projects", "Sessions", "Tasks", "Messages", "Chats"],
  FEW = 5,
  STATE = { input: "Needs input", working: "Working", idle: "Open", stopped: "Stopped" };
const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const Marked = ({ text, words }: { text: string; words: string[] }) =>
  words.length
    ? text.split(new RegExp(`(${words.map(esc).join("|")})`, "gi")).map((x, i) =>
        i % 2 ? (
          <b key={i} className="font-semibold text-strong">
            {x}
          </b>
        ) : (
          x
        ),
      )
    : text;
export function Find({
  onLeave,
  onTask,
  onMessage,
}: {
  onLeave: () => void;
  onTask: (i: Item) => void;
  onMessage: (key: string) => void; // a line of the open chat
}) {
  const { items: tasks, opens, projects } = useView(),
    project = useSimple((s) => s.project),
    { cur, chats, tick } = useHome(),
    [q, setQ] = useState(""),
    [scope, setScope] = useState<string | null>(null),
    [sel, setSel] = useState("0"),
    field = useRef<HTMLInputElement>(null),
    t = q.trim();
  const all = useMemo<Row[]>(
    () => [
      ...projects.map((p) => ({
        group: "Projects",
        title: p.name,
        hay: "project " + p.dir,
        ico: "",
        mark: <Logo dir={p.dir} name={p.name} size={20} />,
        act: () => goProject(p.dir),
      })),
      ...opens.map((o) => ({
        group: "Sessions",
        title: o.title,
        sub: o.project,
        when: STATE[o.state],
        dot: o.state === "input" ? ("wait" as const) : undefined,
        hay: `${o.kind} ${o.agent} session terminal ${o.tree ?? ""}`,
        ico: "",
        mark: <OpenMark o={o} />,
        act: () => showOpen(o.key),
      })),
      // Every task: search finds the finished ones too.
      ...tasks
        .filter((i) => !i.session)
        .map((i) => ({
          group: i.outside ? "Sessions" : "Tasks",
          title: i.title,
          sub: i.outside ? i.project + ", outside kaizen" : i.project,
          when: WORD[i.state],
          dot: needsYou(i) ? ("wait" as const) : undefined,
          hay: `${i.agent} ${i.run ?? ""}`,
          ico: "",
          mark: <Mark i={i} />,
          act: () => onTask(i),
        })),
      ...(cur?.messages ?? [])
        .map((m, n) => ({
          group: "Messages",
          title: m.text.replace(/\s+/g, " ").trim(),
          hay: "",
          ico: "ask",
          act: () => onMessage("m" + n),
        }))
        .filter((r) => r.title)
        .reverse(),
      ...chats
        .filter((c) => c.id !== cur?.id)
        .map((c) => ({
          group: "Chats",
          title: c.title,
          sub: projects.find((p) => p.dir === c.project)?.name,
          hay: "chat",
          ico: "chat",
          act: () => (goProject(c.project ?? ""), void openOld(c.id, c.project ?? "")),
        })),
    ],
    [tasks, opens, projects, cur, chats, tick],
  );
  // Asked for again (Ctrl K on this page): the field takes the keyboard.
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") field.current?.focus();
    };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, []);
  const tell: Row = { group: "Create", title: `Tell kaizen “${t}”`, hay: "", ico: "send", act: () => void send(t) },
    first = (l: Row[]) => [...l].sort((a, b) => +!!b.dot - +!!a.dot),
    of = (g: string): Row[] => {
      const l = all.filter((i) => i.group === g);
      return t ? (match(l as Hit[], t) as Row[]) : first(l);
    };
  const rows: Row[] = scope
    ? of(scope)
    : [
        ...(t ? GROUPS : ["Sessions", "Tasks"])
          .map((g) => ({ g, list: of(g) }))
          .filter((x) => x.list.length)
          .sort((a, b) => (t ? score(a.list[0] as Hit, t) - score(b.list[0] as Hit, t) : 0))
          .flatMap(({ g, list }) =>
            list.length > FEW + 1
              ? [
                  ...list.slice(0, FEW),
                  { group: g, title: `Show all ${list.length}`, hay: "", ico: "", all: g, act: () => {} },
                ]
              : list,
          ),
        ...(t ? [tell] : []),
      ];
  const words = t.toLowerCase().split(/\s+/).filter(Boolean),
    choose = (s: string | null) => (setScope(s), setSel("0"), field.current?.focus()),
    pick = (r: Row) => {
      if (r.all) return choose(r.all);
      if (r.group === "Create") onLeave();
      r.act?.();
    },
    drawn = scope ? rows.slice(0, 200) : rows,
    shown = [...new Set(drawn.map((r) => r.group))];
  return (
    <Command
      role="region"
      aria-label="Search"
      shouldFilter={false}
      value={sel}
      onValueChange={setSel}
      loop
      className="flex min-h-0 flex-1 flex-col px-4 pt-3"
      onKeyDown={(e) => {
        if (e.key === "Escape") (e.preventDefault(), q ? setQ("") : scope ? choose(null) : onLeave());
        if (e.key === "Backspace" && !q && scope) (e.preventDefault(), choose(null));
      }}
    >
      <div className="mx-auto flex h-11 w-full max-w-[760px] flex-none items-center gap-2 rounded-md border border-border bg-card px-3 focus-within:border-muted-foreground max-[640px]:h-12">
        {scope && (
          <button
            type="button"
            aria-label={`Search everything, not only ${scope}`}
            onClick={() => choose(null)}
            className="flex h-7 flex-none items-center gap-1.5 rounded-sm bg-muted px-2 text-[13px] max-[640px]:h-9 max-[640px]:text-[15px]"
          >
            {scope}
            <Icon name="x" className="size-3.5 text-muted-foreground" />
          </button>
        )}
        <CommandInput
          ref={field}
          value={q}
          onValueChange={(v) => (setQ(v), setSel("0"))}
          placeholder={scope ? "Type to narrow" : "Search sessions, tasks and messages"}
          aria-label="Search"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          className="mb-0 h-full min-w-0 flex-1 border-0 bg-transparent px-0 text-[16px] outline-none focus-visible:border-0 max-[640px]:h-full"
        />
      </div>
      <CommandList className="mx-auto max-h-none min-h-0 w-full max-w-[760px] flex-1 overflow-y-auto py-3">
        {!drawn.some((r) => r.group !== "Create") && (
          <p className="px-2.5 py-4 text-[15px] text-muted-foreground">
            {t ? `Nothing has “${t}”.` : "Nothing here yet."}
          </p>
        )}
        {shown.map((g) => (
          <CommandGroup
            key={g}
            heading={g === "Create" || scope ? undefined : g}
            className={cn(
              "pb-2 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:text-[13px] [&_[cmdk-group-heading]]:text-muted-foreground max-[640px]:[&_[cmdk-group-heading]]:text-[15px]",
              g === "Create" && "border-t border-border pt-2",
            )}
          >
            {drawn.map(
              (r, n) =>
                r.group === g && (
                  <CommandItem
                    key={n}
                    value={String(n)}
                    onSelect={() => pick(r)}
                    className={cn(
                      "min-h-11 gap-3 rounded-md px-2.5 text-[15px] text-foreground max-[640px]:min-h-[56px] max-[640px]:text-[17px]",
                      (r.all || g === "Create") && "text-muted-foreground",
                    )}
                  >
                    <span className="grid w-5 flex-none place-items-center">
                      {r.mark ?? (r.ico && <Icon name={r.ico} className="size-4 text-muted-foreground" />)}
                    </span>
                    <span className="flex min-w-0 flex-1 items-baseline gap-2.5 max-[640px]:flex-col max-[640px]:gap-0">
                      <span className="min-w-0 max-w-full truncate">
                        <Marked text={r.title} words={r.all || g === "Create" ? [] : words} />
                      </span>
                      {r.sub && (
                        <span className="min-w-0 max-w-full flex-none truncate text-[13px] text-muted-foreground max-[640px]:text-[15px]">
                          <Marked text={r.sub} words={words} />
                        </span>
                      )}
                    </span>
                    {r.when && (
                      <span className="flex-none pl-2 text-[13px] text-muted-foreground max-[640px]:text-[15px]">
                        {r.when}
                      </span>
                    )}
                  </CommandItem>
                ),
            )}
          </CommandGroup>
        ))}
      </CommandList>
    </Command>
  );
}
