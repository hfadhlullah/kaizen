// Workspace tabs that stand in the Home window: an Editor, a Browser or a note, moved there by hand or opened from Home's +.
// Each keeps the workspace it is about, so its files and its page are the same ones. (Terminals need no entry: the server says
// where each one is.) Kept in localStorage, an Editor with its open files. In a folder of its own: lib/run and lib/home both read it.
import { create } from "zustand";
import type { SavedTab } from "@lib/run";

export type Guest = SavedTab & { key: string; wsk: string; dir: string; ws: string };
export const HOME_WSK = "home"; // the Browser opened from Home's own +
const KEY = "kz-home-guests";
export const GUEST_KINDS = ["editor", "local", "note"];
export const readGuests = (raw: string | null): Guest[] => {
  try {
    const l = JSON.parse(raw ?? "[]");
    return Array.isArray(l)
      ? l.filter(
          (g) =>
            typeof g?.key === "string" &&
            typeof g.id === "string" &&
            typeof g.wsk === "string" &&
            GUEST_KINDS.includes(g.kind),
        )
      : [];
  } catch {
    return [];
  }
};
const stored = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
export const useGuests = create<{ list: Guest[] }>()(() => ({ list: readGuests(stored()) }));
export const guests = () => useGuests.getState().list;
const put = (list: Guest[]) => {
  useGuests.setState({ list });
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {}
};
export function addGuest(g: Omit<Guest, "key">): Guest {
  const guest = { ...g, key: "g:" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) };
  put([...guests(), guest]);
  return guest;
}
export const dropGuest = (key: string) => put(guests().filter((g) => g.key !== key));
export const guestOf = (wsk: string, id: string) => guests().find((g) => g.wsk === wsk && g.id === id);
export const patchGuest = (wsk: string, id: string, p: Partial<SavedTab>) =>
  guestOf(wsk, id) && put(guests().map((g) => (g.wsk === wsk && g.id === id ? { ...g, ...p } : g)));
