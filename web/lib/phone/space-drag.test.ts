import { expect, test } from "bun:test";
import { DEAD, STEP_X, STEP_Y, sliding, steps, stepsFor } from "./space-drag.ts";

test("a tap's drift is not a slide; past the dead zone it is", () => {
  expect(sliding(3, 3)).toBe(false);
  expect(sliding(DEAD, 0)).toBe(false);
  expect(sliding(DEAD + 1, 0)).toBe(true);
  expect(sliding(0, -(DEAD + 1))).toBe(true);
});

test("whole steps only; the leftover carries to the next move", () => {
  expect(steps(0, STEP_X - 1, STEP_X)).toEqual({ n: 0, at: 0 });
  expect(steps(0, STEP_X * 2 + 5, STEP_X)).toEqual({ n: 2, at: STEP_X * 2 });
  expect(steps(100, 100 - STEP_X * 3 - 1, STEP_X)).toEqual({ n: -3, at: 100 - STEP_X * 3 });
});

test("a slide right then back left moves the cursor right then left", () => {
  let s = stepsFor(0, 0, STEP_X * 2 + 3, 0);
  expect(s.dirs).toEqual(["right", "right"]);
  s = stepsFor(s.ax, s.ay, s.ax + 3 + STEP_X - 4, 0); // 3 px carried + 10 more: still under a step
  expect(s.dirs).toEqual([]);
  s = stepsFor(s.ax, s.ay, s.ax - STEP_X, 0);
  expect(s.dirs).toEqual(["left"]);
});

test("a vertical pull moves lines, and needs the longer step", () => {
  expect(stepsFor(0, 0, 0, STEP_X + 1).dirs).toEqual([]);
  expect(stepsFor(0, 0, 0, STEP_Y).dirs).toEqual(["down"]);
  expect(stepsFor(0, 0, 0, -STEP_Y * 2).dirs).toEqual(["up", "up"]);
  expect(stepsFor(0, 0, STEP_X, STEP_Y).dirs).toEqual(["right", "down"]);
});
