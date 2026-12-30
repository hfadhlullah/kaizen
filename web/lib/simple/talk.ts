// Which chat a place has: Everything has one, and so has every project. This device remembers the last one it used for each;
// the others are under Older chats. The chat itself is Home's store (lib/home).
import { dropShow, getHome, refreshChats, setHome, show, useHome, type Msg } from "@lib/home";
import { needsYou, type Item } from "./model.ts";

const KEY = "kz-simple-chat";
const read = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
};
let here: string | null = null; // the place whose chat is open; null while one is being opened
const keep = (place: string, id: string | null) => {
  const all = read();
  all[place] = id ?? "new"; // a new chat was asked for: the newest old one is not opened in its place
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {}
};
useHome.subscribe((s, p) => {
  if (here !== null && s.cur?.id && s.cur.id !== p.cur?.id) keep(here, s.cur.id);
});
// A new chat gets its id inside the open chat object, so the list's next read is when it shows.
const settle = () => {
  const id = getHome().cur?.id;
  if (here !== null && id && read()[here] !== id) keep(here, id);
};
useHome.subscribe((s, p) => {
  if (s.chats !== p.chats) settle();
});

/** The chat a place opens: the one kept for it, else its newest. Never another project's, whatever was kept. */
export function chatOf(chats: { id: string; project?: string | null }[], mine: string | undefined, project: string) {
  if (mine === "new") return undefined;
  const own = chats.filter((c) => (c.project ?? "") === project);
  return (own.find((c) => c.id === mine) ?? own[0])?.id;
}
let opening = 0; // the newest opening: one that a later one overtook must not say which place is open
export async function openPlace(project: string) {
  const n = ++opening;
  here = null;
  dropShow();
  setHome({ simple: true });
  await refreshChats();
  if (n !== opening) return;
  const id = chatOf(getHome().chats, read()[project], project);
  if (id && getHome().cur?.id !== id) await show(id);
  else if (!id) setHome({ cur: null, files: [], remoteBusy: false, here: project || null });
  if (n === opening) here = project;
}
export async function openOld(id: string, project: string) {
  const n = ++opening;
  here = null;
  keep(project, id); // first: going to its project opens the chat kept for it
  await show(id);
  if (n === opening) here = project;
}
export function freshChat(project: string) {
  dropShow();
  keep(project, null);
  setHome({ cur: null, files: [], remoteBusy: false, here: project || null });
}

// ---- the chat as one line of time: what was said, and the tasks it is about
export type Entry = { k: string; at: number; m?: Msg; n?: number; item?: Item };
const CARDS = 6; // tasks nobody spoke of here: the newest few, the rest are in Tasks
const time = (v: unknown) => (typeof v === "number" ? v : Date.parse(String(v ?? "")) || 0);
export function timeline(messages: Msg[], items: Item[], project: string): Entry[] {
  const out: Entry[] = [],
    said = new Set<string>(),
    byKey = new Map(items.map((i) => [i.key, i]));
  // A task spoken of more than once shows once, at the last place it was.
  const lastAt = new Map<string, number>();
  messages.forEach((m, n) => m.steps?.forEach((s) => s.task && lastAt.set(s.task.dir + "\n" + s.task.id, n)));
  messages.forEach((m, n) => {
    out.push({ k: "m" + n, at: time(m.at), m, n });
    for (const s of m.steps ?? []) {
      const key = s.task && s.task.dir + "\n" + s.task.id,
        item = key ? byKey.get(key) : undefined;
      if (!item || said.has(item.key) || lastAt.get(item.key) !== n) continue;
      said.add(item.key);
      out.push({ k: item.key, at: time(m.at), item });
    }
  });
  const loose = items
    .filter((i) => i.task && !said.has(i.key) && (!project || i.dir === project))
    .filter((i) => needsYou(i) || i.state === "working")
    .sort((a, b) => b.at - a.at)
    .slice(0, CARDS)
    .sort((a, b) => a.at - b.at);
  // Each goes in front of the first message said after it, so what was said keeps its order.
  for (const item of loose) {
    const at = out.findIndex((e) => e.m && e.at > item.at),
      e = { k: item.key, at: item.at, item };
    if (at < 0) out.push(e);
    else out.splice(at, 0, e);
  }
  return out;
}
