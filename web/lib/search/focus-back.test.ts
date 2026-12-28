import { expect, test } from "bun:test";
import { focusKeeper } from "./focus-back.ts";

const field = (over = {}) => {
  const el: any = { isConnected: true, checkVisibility: () => true, focused: 0, focus: () => el.focused++, ...over };
  return el;
};
const doc = (el: any): any => ({ activeElement: el, body: { body: true }, getSelection: () => null });

test("closing gives the focus back to the field that had it", () => {
  const el = field();
  focusKeeper(doc(el))();
  expect(el.focused).toBe(1);
});
test("a field that is gone, or a page where nothing had the focus, is left alone", () => {
  const el = field({ isConnected: false });
  focusKeeper(doc(el))();
  expect(el.focused).toBe(0);
  const d = doc(null);
  expect(() => focusKeeper(d)()).not.toThrow();
});
