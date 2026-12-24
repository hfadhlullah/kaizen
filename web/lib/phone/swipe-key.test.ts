import { expect, test } from "bun:test";
import { FLIP, gesture } from "./swipe-key.ts";

test("a tap presses, a sideways swipe either way flips, the rest does nothing", () => {
  expect(gesture(0, 0)).toBe("tap");
  expect(gesture(4, 3)).toBe("tap");
  expect(gesture(-FLIP, 5)).toBe("flip");
  expect(gesture(FLIP, -5)).toBe("flip");
  expect(gesture(FLIP - 6, 0)).toBe("none"); // too short: springs back
  expect(gesture(25, 60)).toBe("none"); // mostly up or down
});
