import { expect, test } from "bun:test";
import { SAMPLE_RATE, isLoud, makeGate } from "./chunks.ts";
import { afterWake, dropName, makeEar, makeHush, phantom } from "./wake-rules.ts";

const S = SAMPLE_RATE,
  sound = (sec: number, v: number) =>
    Array.from({ length: Math.round((sec * S) / 128) }, () => new Float32Array(128).fill(v)),
  secs = (b: Float32Array[]) => b.reduce((n, c) => n + c.length, 0) / S;

test("the name is known however Whisper spells it, with what follows it", () => {
  for (const t of [
    "Hey Kaizen.",
    "Hey, Kaisen!",
    "Hei kaizen",
    "Hey Kizen",
    "Hey Kai Zen",
    "Okay Kaizen",
    "Hey Kaisern,",
    "ヘイ、改善",
  ])
    expect([t, afterWake(t)]).toEqual([t, ""]);
  expect(afterWake("Hey Kaizen, fix the login page.")).toBe("fix the login page.");
  expect(afterWake("Um, hey Kaizen. What is next?")).toBe("What is next?");
});
test("other words are not the name", () => {
  for (const t of [
    "Hey guys, and then we fixed it.",
    "Hey Kailan.",
    "Kaizen is a tool",
    "They Kaizen",
    "Hey Kaizenly",
    "正解で",
    "Hey, Kevin",
    "Hey cousin",
    "",
  ])
    expect([t, afterWake(t)]).toEqual([t, null]);
});
test("words Whisper makes up for a cough are not a message", () => {
  for (const t of ["Thank you.", "Terima kasih.", " .", ""]) expect(phantom(t)).toBe(true);
  for (const t of ["Thank you, now commit it", "yes", "You decide"]) expect(phantom(t)).toBe(false);
});
test("silence is counted from the last words, and a click does not start it over", () => {
  const h = makeHush();
  let q = 0;
  const feed = (b: Float32Array[]) => b.forEach((c) => (q = h.push(c)));
  feed(sound(1, 0.5));
  expect(q).toBe(0);
  feed(sound(2, 0));
  expect(q).toBeCloseTo(2, 1);
  feed(sound(0.05, 0.5));
  feed(sound(0.5, 0));
  expect(q).toBeCloseTo(2.55, 1);
  feed(sound(0.3, 0.5));
  expect(q).toBe(0);
});
test("a short phrase is heard when it goes quiet; after the name alone only what came later is the message", () => {
  const e = makeEar(),
    any = (b: Float32Array[]) => b.map((c) => e.push(c)).filter(Boolean).length;
  expect(any(sound(5, 0))).toBe(0); // silence is never heard, or kept
  expect(any(sound(0.8, 0.5))).toBe(0);
  expect(any(sound(0.6, 0))).toBe(1);
  expect(e.clip().length / S).toBeCloseTo(1.7, 1); // with a breath from before it
  const later = secs(e.lead(""));
  any(sound(1, 0.5));
  expect(secs(e.lead("")) - later).toBeCloseTo(1, 1);
  expect(secs(e.lead("fix it"))).toBeGreaterThan(2.6); // said in one breath: all of it
});
test("only the start of a long sentence is heard, and the next one is listened to again", () => {
  const e = makeEar(),
    any = (b: Float32Array[]) => b.map((c) => e.push(c)).filter(Boolean).length;
  expect(any(sound(3, 0.5))).toBe(1);
  expect(e.no()).toBe(false);
  expect(any(sound(20, 0.5))).toBe(0);
  any(sound(1, 0));
  any(sound(1, 0.5));
  expect(any(sound(0.6, 0))).toBe(1);
});
test("a phrase said while the one before it is still being read is heard next", () => {
  const e = makeEar(),
    feed = (b: Float32Array[]) => b.forEach((c) => e.push(c));
  feed(sound(0.6, 0.5));
  feed(sound(0.6, 0));
  feed(sound(0.8, 0.5));
  feed(sound(0.6, 0));
  expect(e.no()).toBe(true);
  expect(e.clip().length / S).toBeCloseTo(1.4, 0);
});

test("in a noisy room, or with a phone's microphone turned up, a phrase still ends when the talking does", () => {
  const e = makeEar(),
    h = makeHush(),
    gate = makeGate();
  let q = 0;
  const any = (b: Float32Array[]) => b.map((c) => ((q = h.push(gate(c))), e.push(c))).filter(Boolean).length;
  any(sound(3, 0.022)); // over the fixed level: before the room is known this may be heard once
  e.no();
  any(sound(1, 0.022));
  expect(any(sound(0.9, 0.2))).toBe(0);
  expect(any(sound(0.6, 0.022))).toBe(1);
  expect(e.whole()).toBe(true);
  any(sound(2.4, 0.022));
  expect(q).toBeCloseTo(3, 1); // so it is sent by itself too
});
test("long talking without a break is not taken for the room", () => {
  const gate = makeGate();
  expect(sound(20, 0.1).every((c) => isLoud(gate(c)))).toBe(true);
});

test("the name is taken off a message that begins with it, however it is written", () => {
  expect(dropName("Hey Kælin, fix the login page.")).toBe("fix the login page.");
  expect(dropName("Hey Kaizen, okay run it")).toBe("okay run it");
  expect(dropName("fix it")).toBe("fix it");
});
