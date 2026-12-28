import { afterEach, expect, test } from "bun:test";
import { addGuest, dropGuest, guestOf, guests, patchGuest, readGuests, useGuests } from "@lib/tabs";

afterEach(() => useGuests.setState({ list: [] }));
const ed = { id: "editor", kind: "editor", title: "Editor", wsk: "p|w", dir: "p", ws: "w" };

test("a tab moved to Home keeps its workspace, takes what its pane saves, and leaves by its key", () => {
  const g = addGuest(ed);
  expect(guestOf("p|w", "editor")?.key).toBe(g.key);
  expect(guestOf("p|other", "editor")).toBeUndefined();
  patchGuest("p|w", "editor", { active: "a.ts" });
  expect(guests()[0]).toMatchObject({ active: "a.ts", ws: "w", key: g.key });
  dropGuest(g.key);
  expect(guests()).toEqual([]);
});
test("a saved list that cannot be read, or names something else, is dropped", () => {
  const ok = { ...ed, key: "g:1" };
  expect(readGuests(JSON.stringify([ok, { ...ok, kind: "history" }, { id: "x" }, null]))).toEqual([ok]);
  for (const raw of [null, "", "{", "{}"]) expect(readGuests(raw)).toEqual([]);
});
