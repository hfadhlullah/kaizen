// What Simple draws, kept in one store: the tasks by state, everything that is open (agents, terminals, browsers, editors) and
// the projects. Worked out from the server store (lib/server, the one poller) and this device's own open tabs; nothing asks
// the server from here.
import { create } from "zustand";
import { isHomeDir } from "@lib/rail";
import { leaves, type Screen } from "@lib/run";
import { useServer } from "@lib/server";
import type { TaskView } from "@lib/task";
import { base, last, needsYou, onItsWay, toItems, toSessions, type Item, type Session } from "./model.ts";
import { HOME, useSimple, type Local } from "./store.ts";

export type Open = Omit<Session, "kind"> & {
  kind: Session["kind"] | "browser" | "editor";
  wsk: string; // its own address or files, apart from Full's workspaces
  item?: string; // the task it belongs to
};
export type Tree = { path: string; branch: string; main?: boolean };
export type Project = { dir: string; name: string; logo: boolean; trees: Tree[] };
type View = {
  ready: boolean;
  settled: boolean; // every session is known: a layout may be put in order by this list
  items: Item[];
  opens: Open[];
  projects: Project[];
  need: number;
  home: string;
};
export const useView = create<View>()(() => ({
  ready: false,
  settled: false,
  items: [],
  opens: [],
  projects: [],
  need: 0,
  home: "",
}));
export const getView = useView.getState;
export const itemOf = (key: string | null | undefined) =>
  key ? getView().items.find((i) => i.key === key) : undefined;
export const projectName = (dir: string) => getView().projects.find((p) => p.dir === dir)?.name ?? last(base(dir));

/** Whether a session belongs to a place: a project, Home (kaizen's own folder, no project), or "" for all of them. */
export const inPlace = (o: Pick<Open, "dir">, place: string) =>
  !place || (place === HOME ? !o.dir || isHomeDir(o.dir) || o.dir === getView().home : o.dir === place);

/** The project to name beside a session, always, so it says whose it is wherever it is seen; "" only where its title says it. */
export const whereOf = (o: Pick<Open, "dir" | "project" | "title">) => {
  const name = inPlace(o, HOME) ? "Home" : o.project;
  return o.title.endsWith(", " + name) ? "" : name;
};

/** The open sessions as the menu lists them: those of a place with two or more stand together, where its first one was. */
export function byPlace(opens: Open[]): { place: string; name: string; list: Open[] }[] {
  const by = new Map<string, Open[]>();
  for (const o of opens) {
    const place = inPlace(o, HOME) ? HOME : o.dir;
    by.set(place, [...(by.get(place) ?? []), o]);
  }
  return [...by].map(([place, list]) => ({ place, name: place === HOME ? "Home" : list[0].project, list }));
}

/** The session the Terminal page shows in this place: the last one used if it is drawn there, else the first tab's own. */
export function onScreen(opens: Open[], place: string, at: string, screens: Screen[]): Open | undefined {
  const here = opens.filter((o) => inPlace(o, place)),
    tabs = screens.filter((s) => leaves(s.tree).some((id) => here.some((o) => o.key === id))),
    tab = tabs.find((s) => leaves(s.tree).includes(at)) ?? tabs[0],
    key = tab && (leaves(tab.tree).includes(at) ? at : tab.focus);
  return here.find((o) => o.key === at) ?? opens.find((o) => o.key === key) ?? here[0];
}
/** The same, for the page as it is now. A phone has one session a tab, so the computer's layout does not count there. */
export function useOnScreen(phone: boolean) {
  const opens = useView((s) => s.opens),
    { at, hidden, screens, project, home } = useSimple();
  return onScreen(
    opens.filter((o) => !hidden.includes(o.key)),
    home ? HOME : project,
    at,
    phone ? [] : screens,
  );
}

export const wskOf = (id: string) => "simple:" + id;
const localOpen = (o: Local): Open => ({
  key: o.id,
  kind: o.kind,
  agent: "",
  title: o.title,
  dir: o.dir,
  ws: o.ws,
  project: o.dir ? projectName(o.dir) : "",
  state: "idle",
  item: o.item,
  wsk: wskOf(o.id),
  tree: o.dir && o.ws !== base(o.dir) ? last(o.ws) : undefined,
});
// The task an open agent works for: by its run.
export const taskOfRun = (items: Item[], dir: string, run?: string) =>
  run ? items.find((i) => i.task && i.dir === dir && i.run === run)?.key : undefined;

export function derive() {
  const { every, tasks, shells, shellsRead } = useServer.getState(),
    { outside, opens, sent, ended } = useSimple.getState();
  if (!every || !tasks) return;
  const projects = [...new Map(every.projects.filter((p) => !p.home).map((p) => [p.dir, p] as const)).values()].map(
      (p) => ({
        dir: p.dir,
        name: last(p.label || base(p.dir)),
        logo: !!p.logo,
        trees: p.workspaces ?? [],
      }),
    ),
    homeDir = [...every.agents, ...shells].map((x) => x.dir).find(isHomeDir) ?? "",
    sessions = toSessions(every.agents, shells, homeDir).filter((x) => !ended.includes(x.key)),
    items = toItems(tasks as unknown as TaskView[], every.cards, sessions, outside).map((i) =>
      sent[i.key]
        ? onItsWay(
            i,
            sent[i.key],
            every.cards.find((c) => c.id === i.run && c.state === i.dir),
          )
        : i,
    );
  useView.setState({ projects, home: every.projects.find((p) => p.home)?.dir ?? "" });
  useView.setState({
    ready: true,
    settled: shellsRead,
    items,
    need: items.filter(needsYou).length,
    opens: [
      ...sessions.map((s): Open => ({
        ...s,
        wsk: wskOf(s.key),
        item: taskOfRun(items, s.dir, s.run?.split(":").pop()),
      })),
      ...opens.map(localOpen),
    ],
  });
}
/** Starts keeping the store up to date. Returns the function that stops it. */
export function startView() {
  let due = false;
  const soon = () => {
    if (due) return;
    due = true;
    queueMicrotask(() => ((due = false), derive()));
  };
  const a = useServer.subscribe((s, p) => {
      if (s.every !== p.every || s.tasks !== p.tasks || s.shells !== p.shells || s.shellsRead !== p.shellsRead) soon();
    }),
    b = useSimple.subscribe((s, p) => {
      if (s.outside !== p.outside || s.opens !== p.opens || s.sent !== p.sent || s.ended !== p.ended) soon();
    });
  derive();
  return () => (a(), b());
}

// Claude Code open outside kaizen (GET /claude-sessions): asked for while the page is seen, since nothing tells the board.
const OUTSIDE_EVERY = 10_000;
export function watchOutside() {
  let last = "";
  const read = async () => {
    if (document.hidden) return;
    try {
      const r = await fetch("/claude-sessions");
      if (!r.ok) return;
      const text = await r.text();
      if (text === last) return;
      last = text;
      useSimple.setState({ outside: JSON.parse(text) });
    } catch {
      /* the list keeps what it had */
    }
  };
  void read();
  const t = setInterval(() => void read(), OUTSIDE_EVERY);
  addEventListener("visibilitychange", read);
  return () => (clearInterval(t), removeEventListener("visibilitychange", read));
}
