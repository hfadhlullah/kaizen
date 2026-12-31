import { expect, test } from "bun:test";
import { reach, spanOf, wordAt } from "./term-touch.ts";

const cells = (s: string) => [...s];

test("a hold takes the whole word, path or link under the finger, and nothing on a blank or a box line", () => {
  expect(wordAt(cells("run ~/a/b.ts:12 now"), 8)).toEqual([4, 14]);
  expect(wordAt(cells("run it"), 0)).toEqual([0, 2]);
  expect(wordAt(cells("run it"), 3)).toBeNull();
  expect(wordAt(cells("│yes│"), 2)).toEqual([1, 3]);
  expect(wordAt(cells("│yes│"), 0)).toBeNull();
  expect(wordAt(["日", "", "本", "", " "], 1)).toEqual([0, 3]); // a wide character's second cell belongs to it
});

test("dragging grows from the first word both ways and never loses it", () => {
  const from = { a: { x: 4, y: 2 }, b: { x: 8, y: 2 } };
  expect(reach(from, { x: 6, y: 2 })).toEqual(from);
  expect(reach(from, { x: 1, y: 4 })).toEqual({ a: from.a, b: { x: 1, y: 4 } });
  expect(reach(from, { x: 9, y: 0 })).toEqual({ a: { x: 9, y: 0 }, b: from.b });
});

test("a range over several lines counts whole lines between", () => {
  expect(spanOf({ a: { x: 4, y: 2 }, b: { x: 8, y: 2 } }, 80)).toEqual({ col: 4, row: 2, length: 5 });
  expect(spanOf({ a: { x: 70, y: 2 }, b: { x: 3, y: 4 } }, 80)).toEqual({ col: 70, row: 2, length: 94 });
});
