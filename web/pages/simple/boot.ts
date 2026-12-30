// What the Simple view starts: the same stores and event stream as the board, with every project in them, and the host's
// functions pointed at Simple's own pages. The board's engines (its cards, workspaces and router pages) do not run.
import { askNotify, notifier, notifyUser, setHost } from "@lib/core";
import { getHome } from "@lib/home";
import {
  askingNow,
  cardKey,
  load,
  newlyAsking,
  setEngine,
  setOnRestart,
  setServer,
  startEvents,
  startRailFeed,
} from "@lib/server";
import {
  getSimple,
  getView,
  goTab,
  itemKey,
  openItem,
  placeOf,
  sendNow,
  showOpen,
  startView,
  watchOutside,
  useView,
  type Tab,
} from "@lib/simple";

export function hostSimple() {
  document.documentElement.dataset.ui = "simple";
  setServer({ all: true });
  setHost({
    open: {
      card: ({ dir, id }) => {
        const i = getView().items.find((x) => x.dir === dir && id && x.run === id);
        if (i) openItem(i.key);
        return !!i;
      },
      ws: ({ dir, ws }) => {
        const o = getView().opens.find((x) => x.dir === dir && x.ws === placeOf(dir, ws).ws);
        if (o) showOpen(o.key);
        return !!o;
      },
      term: (a) => (a.key ? (showOpen(String(a.key)), true) : false),
      tab: () => false,
      task: (a) => (openItem(itemKey({ dir: String(a.dir ?? ""), id: String(a.id ?? "") })), true),
      homeStart: () => false,
      homeFocus: () => false,
    },
    go: () => {},
    // The chat names its project; Simple shows every project at once, so there is none to switch the board to.
    scopeDir: () => getSimple().project,
    currentDir: () => getSimple().project,
    pickProject: () => Promise.resolve(),
    openSettings: () => goTab("settings"),
    notify: askNotify,
  });
}

const VIEWS: Record<string, Tab> = {
  tasks: "tasks",
  terminal: "terminal",
  icebox: "icebox",
  sources: "icebox",
  settings: "settings",
  notes: "notes",
};
// A link to one of the board's pages opens Simple's own page for it.
function openAddress() {
  const p = new URLSearchParams(location.search),
    view = p.get("view") ?? "",
    task = p.get("task"),
    run = p.get("run"),
    dir = p.get("dir") ?? "";
  if (VIEWS[view]) goTab(VIEWS[view]);
  if (location.search) history.replaceState(null, "", "/");
  if (!task && !run) return;
  const find = () => getView().items.find((i) => (!dir || i.dir === dir) && (task ? i.id === task : i.run === run)),
    go = () => {
      const i = find();
      if (i) openItem(i.key);
      return !!i;
    };
  if (go()) return;
  const off = useView.subscribe((s) => s.ready && (off(), void go()));
}

export function startSimple() {
  const due = notifier();
  let asked: Set<string> | null = null;
  // The notices the board gives (lib/board/on-state.ts), without its cards.
  setEngine((next) => {
    for (const c of next.cards)
      if (c.kind === "run" && !c.archived && due(cardKey(c), c.notice, c.status === "done", next.now))
        notifyUser(c.notice);
    const now = askingNow(next.cards);
    if (document.hidden)
      for (const c of newlyAsking(asked, now))
        notifyUser(
          `${c.kind === "run" ? c.id : String(c.text).split("\n")[0].slice(0, 80)} needs you`,
          "ask:" + c.pty.key,
        );
    asked = new Set(now.keys());
  });
  // A restarted board has a new page: it is taken once no reply is on its way and nothing is being typed.
  setOnRestart(() => {
    const free = () => {
      const el = document.activeElement;
      return !getHome().sending && !(el instanceof HTMLElement && el.matches("textarea,input,[contenteditable]"));
    };
    const go = () => (sendNow(), location.reload());
    if (free()) return go();
    const t = setInterval(() => (free() || document.hidden) && !getHome().sending && (clearInterval(t), go()), 1000);
  });
  // A decision still in its five seconds goes at once when the page is left.
  addEventListener("visibilitychange", () => document.hidden && sendNow());
  addEventListener("pagehide", sendNow);
  startView();
  useView.subscribe((s) => void (document.title = s.need ? `(${s.need}) kaizen` : "kaizen"));
  startRailFeed(true);
  void load();
  startEvents();
  watchOutside();
  openAddress();
}
