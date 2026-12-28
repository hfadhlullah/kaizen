// The Search palette (Ctrl/Cmd+K and the side menu's Search): whether it is open, what its New task row does, how to give the
// focus back, its size, and which rows show. Rows are built from the side menu's data (search-rows.ts, use-search-rows.ts);
// the typing and choosing are the palette's own.
import { create } from "zustand";
import { match, score, type Item } from "./search-match.ts";

// newTask: what the New task row does with the typed text (the board knows how to open its form).
// back: puts the focus where it was before the palette opened.
export const useSearch = create<{ open: boolean; newTask: (text: string) => void; back: () => void }>()(() => ({
  open: false,
  newTask: () => {},
  back: () => {},
}));

// How big the palette is, kept by this browser (Settings, Appearance).
export const SEARCH_SIZES = ["small", "medium", "large"] as const;
export type SearchSize = (typeof SEARCH_SIZES)[number];
const SIZE = "kz-search-size";
export function searchSize(): SearchSize {
  try {
    const v = localStorage.getItem(SIZE) as SearchSize;
    if (SEARCH_SIZES.includes(v)) return v;
  } catch {}
  return "medium";
}
export function setSearchSize(v: string) {
  try {
    localStorage.setItem(SIZE, v);
  } catch {}
}

// What the empty palette offers in place of results: one list to look through, with how many are in it.
export type Scope = "need" | "ws" | "task";
export const SCOPES: { id: Scope; label: string; has: (i: Item) => boolean }[] = [
  { id: "need", label: "Needs you", has: (i) => i.group === "Tasks" && i.dot === "wait" },
  { id: "ws", label: "Workspaces", has: (i) => i.group === "Workspaces" },
  { id: "task", label: "Tasks", has: (i) => i.group === "Tasks" },
];
export const scopeOptions = (all: Item[]) =>
  SCOPES.map((s) => ({ ...s, n: all.filter(s.has).length })).filter((s) => s.n > 0);

// What shows for `q`. Nothing typed and no list chosen: nothing, the palette shows its options. A list chosen: that list,
// latest first, narrowed by what is typed. Typed: workspaces and tasks, a few of each with a way to the rest, the group with
// the best match first (so Enter takes it), and a page or action when its name is what is typed.
const ORDER = ["Workspaces", "Tasks", "Go to"];
const FEW = 5,
  MANY = 100;
export function shownRows(all: Item[], q: string, newTask: (text: string) => void, scope: Scope | null = null): Item[] {
  const t = q.trim(),
    only = SCOPES.find((s) => s.id === scope);
  const create: Item = { group: "Create", title: `New task "${t}"`, hay: "", ico: "plus", act: () => newTask(t) };
  if (only) {
    const list = all.filter(only.has);
    const rows = t ? match(list, t) : [...list].sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
    return [...rows.slice(0, MANY).map((i) => ({ ...i, group: only.label })), ...(t && scope !== "ws" ? [create] : [])];
  }
  if (!t) return [];
  const words = t.toLowerCase().split(/\s+/);
  // A page or action is a way out of the list, not a result: only for a word of its own name or keywords, begun as typed.
  const named = (i: Item) => {
    const own = (i.title + " " + i.hay).toLowerCase().split(/\s+/);
    return t.length > 2 && words.every((w) => own.some((x) => x.startsWith(w)));
  };
  const hit = match(
    all.filter((i) => i.group !== "Go to" || named(i)),
    t,
  );
  const groups = ORDER.map((g) => ({ g, list: hit.filter((i) => i.group === g) }))
    .filter((x) => x.list.length)
    .sort((a, b) => score(a.list[0]!, t) - score(b.list[0]!, t));
  const rows = groups.flatMap(({ g, list }) => {
    const more = SCOPES.find((s) => s.label === g);
    return list.length > FEW && more
      ? [
          ...list.slice(0, FEW),
          { group: g, title: `Show all ${list.length}`, hay: "", ico: "", scope: more.id, act: () => {} },
        ]
      : list.slice(0, FEW);
  });
  return [...rows, create];
}
