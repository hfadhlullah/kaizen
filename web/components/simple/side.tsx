// The side menu: Everything, Tasks and Search, your projects, every open session, and at the bottom the usage and the
// computer you are on. The quieter pages and the way back to Full are behind the three dots.
import { useRef, useState, type ReactNode } from "react";
import { create } from "zustand";
import { IconButton } from "@components/shared";
import { Wordmark } from "@components/shell";
import { cn, post, toast } from "@lib/core";
import { call, openWsMenu } from "@lib/project";
import { orderProjects, saveOrder, useRankDrag } from "@lib/rail";
import { load } from "@lib/server";
import {
  base,
  byPlace,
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
  isIn,
  openEditor,
  openTerminal,
  scopeOf,
  useEmptyJoke,
  useSimple,
  useView,
  whereOf,
  type Open,
  type Project,
  type Tab,
} from "@lib/simple";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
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
  FEW = 5,
  LONG = 6; // longer session lists put the ones that need you first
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
// ---- What a right-click on a project offers: its details, its files in the editor, and its folder on this computer.
const useAbout = create<{ dir: string }>()(() => ({ dir: "" }));
const shut = () => useAbout.setState({ dir: "" });
// A folder opens on the computer kaizen runs on, so only a page that is on that computer offers it.
const onThis = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const edit = (p: Project) => showOpen(openEditor({ dir: p.dir, ws: base(p.dir) }));
const folder = (p: Project) => post("/open-folder", { dir: p.dir }); // says itself why it could not
const copy = (text: string) =>
  navigator.clipboard.writeText(text).then(
    () => toast("Copied"),
    () => toast("Could not copy"),
  );
export function projectMenu(e: { clientX: number; clientY: number; preventDefault(): void }, p: Project) {
  const items = [
    { label: "Project details", run: () => useAbout.setState({ dir: p.dir }) },
    { label: "Open in the editor", run: () => edit(p) },
    ...(onThis() ? [{ label: "Open folder", run: () => void folder(p) }] : []),
    { label: "New terminal", run: () => void openTerminal({ dir: p.dir, ws: base(p.dir) }) },
    { label: "Copy path", run: () => void copy(base(p.dir)) },
  ];
  e.preventDefault();
  openWsMenu(Math.min(e.clientX, innerWidth - 190), Math.min(e.clientY, innerHeight - items.length * 34 - 16), items);
}

const Fact = ({ name, value }: { name: string; value: number }) => (
  <div className="rounded-md bg-muted px-3 py-2">
    <div className="text-[18px] font-semibold tabular-nums">{value}</div>
    <div className={small}>{name}</div>
  </div>
);
export function ProjectAbout() {
  const dir = useAbout((s) => s.dir),
    { projects, opens, items } = useView(),
    p = projects.find((x) => x.dir === dir);
  if (!p) return null;
  const tasks = items.filter((i) => i.task && isIn(i, p.dir)),
    path = base(p.dir),
    go = (run: () => void) => () => (shut(), run());
  return (
    <Dialog open onOpenChange={(o) => !o && shut()}>
      <DialogContent className="gap-4 p-5 text-[14px]">
        <div className="flex min-w-0 items-center gap-3">
          <Logo dir={p.dir} name={p.name} size={40} />
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate">{p.name}</DialogTitle>
            <DialogDescription title={path} className="truncate text-[13px]">
              {path}
            </DialogDescription>
          </div>
          <Button onClick={() => void copy(path)}>Copy path</Button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Fact name="Open sessions" value={opens.filter((o) => inPlace(o, p.dir)).length} />
          <Fact name="Active tasks" value={tasks.filter((i) => i.state !== "done").length} />
          <Fact name="Resolved tasks" value={tasks.filter((i) => i.state === "done").length} />
        </div>
        {!!p.trees.length && (
          <div>
            <h3 className={`${small} mb-1 font-medium`}>{p.trees.length > 1 ? "Folders and branches" : "Branch"}</h3>
            <ul className="max-h-[180px] overflow-y-auto">
              {p.trees.map((t) => (
                <li key={t.path} title={t.path} className="flex h-8 min-w-0 items-center gap-2">
                  <Branch />
                  <span className="truncate">{t.branch || "No branch"}</span>
                  {!t.main && <span className={`${small} truncate`}>{t.path.split(/[\\/]/).at(-1)}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {onThis() && <Button onClick={() => void folder(p)}>Open folder</Button>}
          <Button onClick={go(() => edit(p))}>Open in the editor</Button>
          <Button variant="primary" onClick={go(() => goProject(p.dir))}>
            Open project
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
function Projects() {
  const { items, opens, projects } = useView(),
    tab = useSimple((s) => s.tab),
    project = useSimple(scopeOf),
    [adding, setAdding] = useState(false),
    [q, setQ] = useState<string | null>(null),
    [all, setAll] = useState(false),
    phone = useNarrow(),
    need = new Map<string, number>(),
    here = (p: Project) => project === p.dir;
  for (const i of items) if (needsYou(i)) need.set(i.dir, (need.get(i.dir) ?? 0) + 1);
  const query = (q ?? "").trim().toLowerCase(),
    found = projects.filter((p) => p.name.toLowerCase().includes(query)),
    visible = few(found, FEW, all || !!query, here),
    box = useRef<HTMLDivElement>(null),
    rank = useRankDrag(box, (order) => {
      if (query) return;
      // A collapsed list can include the active project below the first few. Keep hidden projects in their slots.
      const moved = new Set(order);
      let next = 0;
      const dirs = projects.map((p) => (moved.has(p.dir) ? order[next++] : p.dir));
      orderProjects(dirs);
      saveOrder(dirs);
    });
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
      <div
        ref={box}
        className="relative"
        onDragStart={(e) => e.preventDefault()}
        onClickCapture={(e) => rank.swallow() && (e.preventDefault(), e.stopPropagation())}
      >
        {visible.map((p, i) => {
          const n = opens.filter((o) => o.dir === p.dir).length,
            wait = need.get(p.dir);
          return (
            <div key={p.dir} className={cn("relative", !query && "pgrp")}>
              {rank.view.to === i && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-2 top-0 z-10 h-0.5 rounded-full bg-foreground"
                />
              )}
              <button
                data-proj={p.dir}
                type="button"
                aria-current={here(p) ? (tab === "chat" ? "page" : "true") : undefined}
                onClick={() => goProject(p.dir)}
                onContextMenu={(e) => !phone && projectMenu(e, p)}
                className={cn(
                  row,
                  "min-h-[54px] max-[640px]:min-h-[68px]",
                  !query && "proj select-none",
                  here(p) && "bg-muted",
                  rank.view.lift === p.dir && "cursor-grabbing opacity-45",
                )}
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
            </div>
          );
        })}
        {rank.view.to === visible.length && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-2 bottom-0 z-10 h-0.5 rounded-full bg-foreground"
          />
        )}
      </div>
      {query && !found.length && <p className={cn(small, "px-2.5 py-2")}>No project has “{q}”.</p>}
      {!query && (
        <More n={found.length - few(found, FEW, false, here).length} open={all} onClick={() => setAll(!all)} />
      )}
    </>
  );
}
const Needs = () => <span role="img" aria-label="needs you" className="size-2 flex-none rounded-full bg-foreground" />;
/** One session. `name`: it stands under its project's own row, which says whose it is. */
function Session({ o, name }: { o: Open; name?: string }) {
  const here = useSimple((s) => s.tab === "terminal" && s.at === o.key),
    title = name && o.title.endsWith(`, ${name}`) ? o.title.slice(0, -name.length - 2) : o.title,
    kind = { browser: "Browser", editor: "Editor", agent: "", shell: "" }[o.kind],
    // What it is and where, never a state: a session outlives its task, so the task's word would be wrong here.
    about = [name ? "" : whereOf(o), title.startsWith(kind) ? "" : kind].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      aria-current={here ? "page" : undefined}
      onClick={() => showOpen(o.key)}
      className={cn(
        row,
        name ? "min-h-9 py-1 pl-[42px] max-[640px]:min-h-12" : "min-h-[48px] max-[640px]:min-h-[60px]",
        here && "bg-muted",
      )}
    >
      <OpenMark o={o} />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{title}</span>
        {(about || o.tree) && (
          <span className={cn(small, "flex min-w-0 items-center gap-1.5")}>
            {about && <span className="truncate">{about}</span>}
            {o.tree && (
              <span title={`Worktree ${o.tree}`} className="flex min-w-0 items-center gap-1">
                <Branch />
                <span className="truncate">{o.tree}</span>
              </span>
            )}
          </span>
        )}
      </span>
      {o.state === "input" && <Needs />}
    </button>
  );
}
/** A project with several sessions: its row folds them. Folded, it carries their dot and the mark of the one in use. */
function Group({ place, name, list }: { place: string; name: string; list: Open[] }) {
  const [all, setAll] = useState(false),
    { tab, at, shut } = useSimple(),
    open = !shut.includes(place),
    here = (o: Open) => tab === "terminal" && at === o.key,
    shown = few(list, FEW, all, here);
  return (
    <div role="group" aria-label={`${name}, ${counted(list.length)}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setSimple({ shut: open ? [...shut, place] : shut.filter((x) => x !== place) })}
        className={cn(row, "h-10 max-[640px]:h-[52px]", !open && list.some(here) && "bg-muted")}
      >
        {place === HOME ? (
          <Icon name="home" className="size-5 flex-none text-muted-foreground" />
        ) : (
          <Logo dir={place} name={name} size={20} />
        )}
        <span className="min-w-0 truncate font-medium">{name}</span>
        <span className={cn(small, "flex-1")}>{list.length}</span>
        {!open && list.some((o) => o.state === "input") && <Needs />}
        <Icon
          name="chev"
          className={cn("size-3.5 flex-none text-muted-foreground transition-transform", !open && "-rotate-90")}
        />
      </button>
      {open && shown.map((o) => <Session key={o.key} o={o} name={name} />)}
      {open && <More n={list.length - few(list, FEW, false, here).length} open={all} onClick={() => setAll(!all)} />}
    </div>
  );
}
const SESSION_QUIPS = [
  "No sessions. The tabs called in sick.",
  "No sessions. The cursor clocked out.",
  "No sessions. The shell is on break.",
  "No sessions. Even the tabs are idle.",
  "No sessions. The agents went for coffee.",
  "No sessions. The tabs took the day off.",
  "No sessions. The keyboard gets a break.",
  "No sessions. The terminal is napping.",
] as const;

function Sessions() {
  const { opens, settled } = useView(),
    { tab, at } = useSimple(),
    project = useSimple(scopeOf),
    [all, setAll] = useState(false),
    here = (o: Open) => tab === "terminal" && at === o.key,
    mine = opens.filter((o) => inPlace(o, project)),
    os = opens.length > LONG ? [...mine].sort((a, b) => RANK[a.state] - RANK[b.state]) : mine,
    // Inside one project there is nothing to tell apart, so its sessions stand alone.
    gs = project ? os.map((o) => ({ place: o.key, name: "", list: [o] })) : byPlace(os),
    used = (g: (typeof gs)[number]) => g.list.some(here),
    empty = settled && !os.length,
    quip = useEmptyJoke(SESSION_QUIPS, empty, project);
  return (
    <>
      <Head title="Sessions">
        <AddMenu project={project} />
      </Head>
      {few(gs, FEW, all, used).map((g) =>
        g.list.length > 1 ? <Group key={g.place} {...g} /> : <Session key={g.list[0].key} o={g.list[0]} />,
      )}
      {empty && <p className={cn(small, "px-2.5 py-1")}>{quip}</p>}
      <More n={gs.length - few(gs, FEW, false, used).length} open={all} onClick={() => setAll(!all)} />
    </>
  );
}
export function Side() {
  const phone = useNarrow(),
    tab = useSimple((s) => s.tab),
    place = useSimple(scopeOf),
    need = useView((s) => s.items.filter((i) => i.task && needsYou(i)).length),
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
