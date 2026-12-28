// Global search: the "Search" entry on top of the side menu, and Ctrl/Cmd+K anywhere, open one palette over what the side
// menu and the Tasks page list: workspaces and tasks. The app's pages and actions show only when their name is typed.
// This file builds the rows from the side menu's data and says what each does. The palette itself is React
// (components/search/search-palette.tsx). The board mounts it; the Notebook page loads it on its own (notebook/kit.ts) and
// opens it in place; Video, which carries no React, sends the person to the board with the palette open (?search=1).
import { age, host, leave } from "@lib/core";
import type { RailData } from "@lib/server";
import { openAdd } from "@lib/project/add-project.ts";
import {
  ALLF,
  cardHref,
  currentWs,
  projName,
  railFolders,
  railGroups,
  taskDot,
  titleOf,
  useRail,
  wsHref,
  wsOfCard,
} from "@lib/rail";
import { openFolder, railActions } from "@lib/rail/rail-actions.ts";
import { kitFor } from "@lib/rail/rail-boot.ts";
import { menuGo } from "@lib/router";
import { toggleRail, toggleTheme, setHelp } from "@lib/shell";
import { newTask } from "@lib/board";
import { taskHref, taskTitle } from "@lib/task/tasks.ts";
import { focusKeeper } from "./focus-back.ts";
import { useSearch } from "./search.ts";
import type { Item } from "./search-match.ts";

// Set when the board starts (initSearch): the Notebook and Video are not the board.
let onBoard = () => false;
// A page load: the Notebook writes the note it has open first (leave), the board has nothing to write.
const go = (href: string) => (onBoard() ? void (location.href = href) : leave(href));
// A menu entry's own click: in place on the board, a page load elsewhere.
const page = (v: string, href: string) => () => (onBoard() ? menuGo(v) : go(href));

// What a task is doing, in words beside its project (the dot alone has to be decoded).
const STATUS: Record<string, string> = {
  wait: "needs you",
  build: "in progress",
  idle: "not started",
  stalled: "stopped",
  done: "done",
  aband: "abandoned",
};
export function buildRows(data: RailData, now = Date.now()): Item[] {
  const { cards, projects = [] } = data,
    out: Item[] = [],
    cur = currentWs(location.search, cards, projects);
  // When each workspace last had a run move.
  const latest = new Map<string, number>();
  for (const c of cards) {
    const k = c.state + "\0" + wsOfCard(c, projects);
    latest.set(k, Math.max(latest.get(k) ?? 0, c.moved ?? 0));
  }
  // The side menu's own rows, folded projects opened and its filter off, so search never lists something the menu does not.
  for (const g of railGroups(data, { filt: ALLF, pins: useRail.getState().pins, folded: [], open: {}, now })) {
    const logo = { dir: g.dir, has: projects.some((p) => p.dir === g.dir && !!p.logo) };
    for (const r of g.rows) {
      const home = g.home && r.w.main,
        at = latest.get(g.dir + "\0" + r.path),
        here = cur.dir === g.dir && cur.ws === r.path;
      out.push({
        group: "Workspaces",
        title: home ? "Home" : r.label,
        sub: home ? "chats and terminals" : g.name,
        name: g.name,
        when: here ? "open now" : at ? age(at, now) : undefined,
        hay: home ? "" : r.folder,
        at: at ?? 0,
        ico: home ? "home" : "ws",
        logo: home ? undefined : logo,
        act: () => {
          if (!host.open.ws({ dir: g.dir, ws: r.path })) go(wsHref(g.dir, r.path));
        },
      });
    }
  }
  for (const f of railFolders(data, ALLF))
    out.push({
      group: "Workspaces",
      title: f.name,
      sub: "not used with kaizen yet",
      hay: "",
      ico: "proj",
      logo: { dir: f.dir, has: false },
      act: () => void openFolder(f.dir, f.path),
    });
  // The Tasks page's own list, without what was archived. Work from before Tasks existed (`legacy`) is still a run or an inbox
  // line: it is named and opened as the Board does, because opening its task page would make a new task of it.
  const runs = new Map(cards.filter((c) => c.kind === "run").map((c) => [c.state + "\0" + c.id, c]));
  for (const t of data.tasks ?? []) {
    const name = projName(t.dir, projects),
      at = Number(new Date(t.updatedAt ?? t.created ?? 0)) || 0,
      run = t.legacy?.kind === "run" ? runs.get(t.dir + "\0" + t.legacy.id) : undefined,
      st = run?.status === "abandoned" ? "aband" : taskDot(t);
    if (run?.archived) continue;
    out.push({
      group: "Tasks",
      title: (run && titleOf(run)) || taskTitle(t),
      sub: [name, STATUS[st]].filter(Boolean).join(" · "),
      when: at ? age(at, now) : undefined,
      hay: "",
      at,
      dot: st,
      ico: "idea",
      act: () => {
        if (t.legacy) {
          const card = { kind: t.legacy.kind === "run" ? "run" : "idea", state: t.dir, id: t.legacy.id, text: t.title };
          if (!host.open.card({ dir: t.dir, id: t.legacy.id, text: t.title })) go(cardHref(card));
        } else if (!host.open.task({ id: t.id, dir: t.dir })) go("/" + taskHref(t));
      },
    });
  }
  // Pages and actions. Each clicks the side menu's own control, so it behaves the same.
  // [title, icon, what it does, keywords]: each has its own icon (the sprite's name, or one the palette draws).
  const acts: [string, string, () => void, string?][] = [
    ["Chat", "chat", page("home", "/"), "home"],
    ["Icebox", "inbox", page("sources", "/?view=icebox"), "requests sources gathered capture inbox later add note"],
    ["Tasks", "idea", page("tasks", "/?view=tasks"), "backlog"],
    ["Board", "board", page("board", "/?view=board"), "kanban runs"],
    ["Notes", "doc", () => go("/notebook"), "notebook docs"],
    ["Settings", "gear", page("settings", "/?view=settings"), "preferences config"],
    ["New task", "plus", () => (onBoard() ? newTask() : go("/?view=board")), "create add run"],
    ["Add a project", "proj", () => openAdd({ dir: null }), "clone folder create workspace"],
    ["Toggle theme", "moon", toggleTheme, "dark light"],
    ["Collapse or expand menu", "side", toggleRail, "sidebar rail"],
    ["Keyboard shortcuts", "kbd", () => setHelp(true), "keys help"],
    ["Report an issue", "bug", () => open("/issue", "_blank", "noopener"), "bug feedback"],
  ];
  for (const [title, ico, act, kw] of acts) out.push({ group: "Go to", title, hay: kw ?? "", ico, act });
  return out;
}

function newTaskWith(text: string) {
  if (!onBoard()) return void go("/?view=board");
  newTask(undefined, text);
}

// The rows are the palette's own (useSearchRows); this opens it.
// The palette's store: this bundle's own on the board; on the Notebook page the loaded kit's, which the mounted palette reads.
let S = useSearch;
export function openSearch() {
  if (onBoard()) return show();
  kitFor().then(
    (k) => {
      S = k.useSearch;
      show();
    },
    () => leave("/?view=board&search=1"),
  );
}
function show() {
  // Before the palette takes the focus: where the person was typing, to go back to.
  S.setState({ open: true, newTask: newTaskWith, back: focusKeeper() });
}
const toggle = () => (S.getState().open ? S.setState({ open: false }) : openSearch());

export function initSearch(board: boolean) {
  onBoard = () => board;
  railActions.search = openSearch;
  const mac = /Mac|iP(hone|ad)/.test(navigator.platform);
  let asked: ReturnType<typeof setTimeout> | undefined;
  // Arriving from the notebook or Video with the palette asked for.
  if (onBoard() && new URLSearchParams(location.search).get("search") === "1") {
    const q = new URLSearchParams(location.search);
    q.delete("search");
    history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
    asked = setTimeout(openSearch, 400);
  }
  // Ctrl/Cmd+K anywhere, and Orca's own Cmd+J (Ctrl+Shift+J is the browser's console).
  const onKey = (e: KeyboardEvent) => {
    // Ctrl+Shift+Space works in a terminal too: no shell or agent needs it.
    if (e.ctrlKey && e.shiftKey && e.code === "Space") {
      e.preventDefault();
      e.stopPropagation();
      return void toggle();
    }
    // A terminal keeps its keys: Ctrl+K there is the shell's kill-line.
    if ((e.target as Element)?.closest?.(".xterm")) return;
    const mod = mac ? e.metaKey : e.ctrlKey;
    const k = e.key.toLowerCase();
    if (mod && !e.altKey && ((k === "k" && !e.shiftKey) || (mac && k === "j" && !e.shiftKey))) {
      e.preventDefault();
      e.stopPropagation();
      toggle();
    }
  };
  addEventListener("keydown", onKey, true);
  return () => (clearTimeout(asked), removeEventListener("keydown", onKey, true));
}
