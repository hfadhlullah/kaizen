import { expect, test } from "bun:test";
import { keyboardViewport } from "./viewport.ts";

test("raw terminal and composer focus fit the keyboard's visible viewport", () => {
  expect(keyboardViewport(490.4, 0, 844, 1, true)).toEqual({ height: 490, top: 0 });
  expect(keyboardViewport(490.4, 78.6, 844, 1, true)).toEqual({ height: 490, top: 79 });
  expect(keyboardViewport(844, 0, 844, 1, true)).toBeNull();
  expect(keyboardViewport(800, 0, 844, 1, true)).toBeNull();
  expect(keyboardViewport(490, 0, 844, 1, false)).toBeNull();
  expect(keyboardViewport(490, 0, 844, 1.5, true)).toBeNull();
});

test("a height no keyboard leaves is a wrong reading, not a page to fit to", () => {
  expect(keyboardViewport(90, 0, 896, 1, true)).toBeNull();
  expect(keyboardViewport(0, 0, 896, 1, true)).toBeNull();
  expect(keyboardViewport(271, 0, 568, 1, true)).toEqual({ height: 271, top: 0 }); // the smallest iPhone
});
