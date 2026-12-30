// The side menu: Everything, Tasks and Search, your projects, every open session, and at the bottom the usage and the
// computer you are on. The quieter pages and the way back to Full are behind the three dots.
import { useState, type ReactNode } from "react";
import { IconButton } from "@components/shared";
import { Wordmark } from "@components/shell";
import { cn, toast } from "@lib/core";
import { call } from "@lib/project";
import { load } from "@lib/server";
import {
  few,
  goProject,
  goTab,
  needsYou,
  setSimple,
  showOpen,
  switchUi,
  goHome,
  HOME,
  inPlace,
  scopeOf,
  useSimple,
  useView,
  whereOf,
  WORD,
  type Open,
  type Project,
  type Tab,
} from "@lib/simple";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
} from "@web/ui";
import { AddMenu } from "./add-menu.tsx";
import { Computers } from "./computers.tsx";
import { Branch, Count, Logo, More, OpenMark, PhoneMenu, row, small, useNarrow } from "./parts.tsx";

/** The pages behind the three dots. The Board needs a wide screen, so a phone does not list it. */
export const EXTRA: Partial<Record<Tab, string>> = {
  board: "Board",
  notes: "Notes",
  icebox: "Icebox",
  older: "Older chats",
  settings: "Settings",
};
const NAV: { id: Tab; label: string; icon: string; sprite: "r" | "i"; keys?: string }[] = [
  { id: "chat", label: "Everything", icon: "chat", sprite: "r" },
  { id: "tasks", label: "Tasks", icon: "bulb", sprite: "r" },
  { id: "search", label: "Search", icon: "search", sprite: "i", keys: "Ctrl K" },
];
const RANK = { input: 0, working: 1, idle: 2, stopped: 3 },
  STATE = { input: "Needs input", working: "Working", idle: "Open", stopped: "Stopped" },
  FEW = 5,
  LONG = 6; // more than this, and the ones that need you come first
const find = "h-9 min-w-0 rounded-md bg-muted px-2.5 outline-none max-[640px]:h-11 max-[640px]:text-[16px]";
const counted = (n: number) => (n ? `${n} session${n > 1 ? "s" : ""}` : "No sessions");
const Head = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="mt-5 flex h-8 items-center pl-2.5 max-[640px]:h-11">
    <h2 className="flex-1 text-[13px] font-medium text-muted-foreground max-[640px]:text-[15px]">{title}</h2>
    {children}
  </div>
);
const URL_ = /^(https?:\/\/|git@|ssh:\/\/)\S+/,
  PATH = /^(~|\/|[A-Za-z]:[\\/])/;
/** A name makes a new project, a folder adds the one that is there, a Git URL is cloned. */
function AddProject({ onDone }: { onDone: () => void }) {
  const [v, setV] = useState(""),
    [going, setGoing] = useState(false),
    t = v.trim(),
    git = URL_.test(t);
  const add = async () => {
    if (!t || going) return;
    setGoing(true);
    const r = git
      ? await call("/clone", { url: t })
      : PATH.test(t)
        ? await call("/add-project", { path: t })
        : await call("/new-project", { name: t });
    setGoing(false);
    if (!r.ok) return toast(r.d.error);
    await load(true);
    onDone();
    if (r.d.dir) goProject(r.d.dir);
  };
  return (
    <form onSubmit={(e) => (e.preventDefault(), void add())} className="mb-1 flex gap-1.5">
      <input
        autoFocus
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onDone()}
        aria-label="New project"
        placeholder="Name, folder or Git URL"
        className={cn(find, "flex-1")}
      />
      <Button type="submit" variant="primary" className="press h-9 max-[640px]:h-11" disabled={!t || going}>
        {git ? (going ? "Cloning" : "Clone") : "Add"}
      </Button>
    </form>
  );
}
function Projects() {
  const { items, opens, projects } = useView(),
    tab = useSimple((s) => s.tab),
    project = useSimple(scopeOf),
    [adding, setAdding] = useState(false),
    [q, setQ] = useState<string | null>(null),
    [all, setAll] = useState(false),
    need = new Map<string, number>(),
    here = (p: Project) => project === p.dir;
  for (const i of items) if (needsYou(i)) need.set(i.dir, (need.get(i.dir) ?? 0) + 1);
  const found = projects.filter((p) => p.name.toLowerCase().includes((q ?? "").trim().toLowerCase())),
    ps = projects.length > LONG ? [...found].sort((a, b) => +!!need.get(b.dir) - +!!need.get(a.dir)) : found;
  return (
    <>
      <Head title="Projects">
        <IconButton size="sm" icon="search" label="Find a project" onClick={() => setQ(q === null ? "" : null)} />
        <IconButton size="sm" icon="plus" label="New project" onClick={() => setAdding(!adding)} />
      </Head>
      {adding && <AddProject onDone={() => setAdding(false)} />}
      {q !== null && (
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setQ(null)}
          aria-label="Find a project"
          placeholder="Find a project"
          className={cn(find, "mb-1 w-full")}
        />
      )}
      {q === null && (
        <button
          type="button"
          title="Agents and terminals with no project (Ctrl+Alt+A)"
          aria-current={project === HOME ? "page" : undefined}
          onClick={goHome}
          className={cn(row, "min-h-[54px] max-[640px]:min-h-[68px]", project === HOME && "bg-muted")}
        >
          <span className="grid size-8 flex-none place-items-center rounded-xs bg-muted text-muted-foreground">
            <Icon name="home" className="size-[18px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">Home</span>
            <span className={cn(small, "block truncate")}>{counted(opens.filter((o) => inPlace(o, HOME)).length)}</span>
          </span>
          {opens.some((o) => o.state === "input" && inPlace(o, HOME)) && (
            <span role="img" aria-label="needs you" className="size-2 flex-none rounded-full bg-foreground" />
          )}
        </button>
      )}
      {few(ps, FEW, all || !!q, here).map((p) => {
        const n = opens.filter((o) => o.dir === p.dir).length,
          wait = need.get(p.dir);
        return (
          <button
            key={p.dir}
            type="button"
            aria-current={here(p) ? (tab === "chat" ? "page" : "true") : undefined}
            onClick={() => goProject(p.dir)}
            className={cn(row, "min-h-[54px] max-[640px]:min-h-[68px]", here(p) && "bg-muted")}
          >
            <Logo dir={p.dir} name={p.name} size={32} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{p.name}</span>
              <span className={cn(small, "block truncate")}>{counted(n)}</span>
            </span>
            {!!wait && (
              <span
                role="img"
                title={`${wait} waiting for you`}
                aria-label={`${wait} waiting for you`}
                className="size-2 flex-none rounded-full bg-foreground"
              />
            )}
          </button>
        );
      })}
      {q && !ps.length && <p className={cn(small, "px-2.5 py-2")}>No project has “{q}”.</p>}
      {!q && <More n={ps.length - few(ps, FEW, false, here).length} open={all} onClick={() => setAll(!all)} />}
    </>
  );
}
function Sessions() {
  const { opens, items } = useView(),
    { tab, at } = useSimple(),
    project = useSimple(scopeOf),
    [all, setAll] = useState(false),
    here = (o: Open) => tab === "terminal" && at === o.key,
    mine = opens.filter((o) => inPlace(o, project)),
    os = opens.length > LONG ? [...mine].sort((a, b) => RANK[a.state] - RANK[b.state]) : mine;
  return (
    <>
      <Head title="Sessions">
        <AddMenu project={project} />
      </Head>
      {few(os, FEW, all, here).map((o) => {
        const t = o.item && items.find((i) => i.key === o.item);
        return (
          <button
            key={o.key}
            type="button"
            aria-current={here(o) ? "page" : undefined}
            onClick={() => showOpen(o.key)}
            className={cn(row, "min-h-[48px] max-[640px]:min-h-[60px]", here(o) && "bg-muted")}
          >
            <OpenMark o={o} />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{o.title}</span>
              <span className={cn(small, "flex min-w-0 items-center gap-1.5")}>
                {whereOf(o, project) && (
                  <>
                    <span className="truncate">{whereOf(o, project)}</span>
                    <span aria-hidden>·</span>
                  </>
                )}
                <span className="flex-none">
                  {o.kind === "browser"
                    ? "Browser"
                    : o.kind === "editor"
                      ? "Editor"
                      : t
                        ? WORD[t.state]
                        : STATE[o.state]}
                </span>
                {o.tree && (
                  <span title={`Worktree ${o.tree}`} className="flex min-w-0 items-center gap-1">
                    <Branch />
                    <span className="truncate">{o.tree}</span>
                  </span>
                )}
              </span>
            </span>
            {o.state === "input" && (
              <span aria-label="needs you" className="size-2 flex-none rounded-full bg-foreground" />
            )}
          </button>
        );
      })}
      {!os.length && <p className={cn(small, "px-2.5 py-1")}>Nothing is open.</p>}
      <More n={os.length - few(os, FEW, false, here).length} open={all} onClick={() => setAll(!all)} />
    </>
  );
}
export function Side() {
  const phone = useNarrow(),
    tab = useSimple((s) => s.tab),
    place = useSimple(scopeOf),
    need = useView((s) => s.need),
    pages = (Object.entries(EXTRA) as [Tab, string][]).filter(([k]) => k !== "board" || !phone),
    // In a terminal the place it belongs to stays marked: a project, Home, or Everything.
    on = (id: Tab) => (id === "chat" ? (tab === "chat" || tab === "terminal") && !place : tab === id),
    dots = <IconButton icon="more" label="More" />;
  return (
    <div role="navigation" aria-label="Main" className="chrome flex h-full w-full flex-col">
      <div className="flex h-[52px] flex-none items-center gap-2 pl-4 pr-2 max-[640px]:h-[72px] max-[640px]:pl-5">
        {!phone && (
          <IconButton icon="side" label="Hide the menu" className="-ml-2" onClick={() => setSimple({ fold: true })} />
        )}
        <span className="flex-1">
          <button
            type="button"
            aria-label="kaizen, start page"
            onClick={() => goProject("")}
            className="block rounded-md"
          >
            <Wordmark />
          </button>
        </span>
        <PhoneMenu
          title="More"
          trigger={dots}
          items={[
            ...pages.map(([k, name]) => ({ id: k, name, run: () => goTab(k) })),
            { id: "full", name: "Full view", note: "kaizen with everything", run: () => switchUi("full") },
          ]}
          desk={
            <DropdownMenu>
              <DropdownMenuTrigger asChild>{dots}</DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {pages.map(([k, name]) => (
                  <DropdownMenuItem key={k} onSelect={() => goTab(k)}>
                    {name}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => switchUi("full")}>Full view</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          }
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-1 text-[14px] max-[640px]:px-3 max-[640px]:text-[17px]">
        {NAV.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-current={on(x.id) ? "page" : undefined}
            onClick={() => (x.id === "chat" ? goProject("") : goTab(x.id))}
            className={cn(row, "h-9 font-medium max-[640px]:h-12", on(x.id) && "bg-muted")}
          >
            <Icon
              sprite={x.sprite}
              name={x.icon}
              className="size-[18px] flex-none fill-none stroke-current stroke-[1.7]"
            />
            <span className="flex-1 truncate">{x.label}</span>
            {x.id === "tasks" && <Count n={need} />}
            {x.keys && <kbd className="font-sans text-[12px] text-muted-foreground max-[640px]:hidden">{x.keys}</kbd>}
          </button>
        ))}
        <Projects />
        <Sessions />
      </div>
      <Computers />
    </div>
  );
}
