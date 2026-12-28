import { expect, test } from "bun:test";
import { SAMPLE_RATE } from "./chunks.ts";
import { frames, makeKnower, odd } from "./voice.ts";
import { makeEar } from "./wake-rules.ts";

// A stand-in for speech: a buzz whose two resonances move through `vowels`, said `pace` times slower, in a little noise.
type V = [number, number];
const NAME: V[] = [
    [500, 1900],
    [350, 2200],
    [750, 1200],
    [400, 2100],
    [550, 1700],
  ],
  OTHER: V[] = [
    [700, 1100],
    [300, 800],
    [450, 900],
    [650, 1400],
    [300, 2300],
  ];
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
function say(vowels: V[], pace = 1, pitch = 120, pad = 0.2) {
  const n = Math.round(0.16 * pace * SAMPLE_RATE),
    p = Math.round(pad * SAMPLE_RATE),
    out = new Float32Array(n * vowels.length + p * 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = rnd() * 0.002;
    const at = i - p;
    if (at < 0 || at >= n * vowels.length) continue;
    const [f1, f2] = vowels[Math.floor(at / n)]!;
    for (let h = 1; h * pitch < 4000; h++) {
      const f = h * pitch,
        g = Math.exp(-(((f - f1) / 120) ** 2)) + 0.6 * Math.exp(-(((f - f2) / 160) ** 2));
      out[i]! += 0.15 * g * Math.sin((2 * Math.PI * f * at) / SAMPLE_RATE);
    }
  }
  return out;
}
const samples = [
  [1, 120],
  [1.15, 125],
  [0.9, 118],
  [1.05, 130],
  [0.95, 122],
  [1.1, 116],
].map(([p, f]) => ({
  shape: frames(say(NAME, p, f)).all,
  text: "Hey Kylen.",
}));

test("the name is known in a taught voice, faster or slower, whatever Whisper wrote", () => {
  const knows = makeKnower({ samples });
  expect(knows(say(NAME, 1.02, 121), "Hey guys!")).not.toBeNull();
  expect(knows(say(NAME, 1.12, 127), "Hey Kylen.")).not.toBeNull();
});
test("other words in the same voice are not, even when Whisper writes something close", () => {
  const knows = makeKnower({ samples });
  expect(knows(say(OTHER, 1, 120), "Hey guys!")).toBeNull();
  expect(knows(say(OTHER, 1, 120), "Hey Kylen.")).toBeNull();
  expect(knows(new Float32Array(SAMPLE_RATE), "")).toBeNull();
});
test("a noise that got among the samples does not make other words pass", () => {
  const noise = frames(Float32Array.from({ length: SAMPLE_RATE }, () => rnd() * 0.2)).all,
    knows = makeKnower({ samples: [{ shape: noise, text: "." }, ...samples.slice(0, 5)] });
  expect(knows(say(OTHER, 1, 120), "Hey guys!")).toBeNull();
  expect(knows(say(NAME, 1.02, 121), "Hey Kylen.")).not.toBeNull();
});
test("with more words after it, it says where the name ends", () => {
  const end = makeKnower({ samples })(say([...NAME, ...OTHER], 1, 121), "Hey Kylen, open it");
  expect(end).not.toBeNull();
  expect(end! / SAMPLE_RATE).toBeCloseTo(1, 0.5); // 0.2 s of quiet and 0.8 s of name
});
test("a sample of something else is turned away while teaching", () => {
  const set = samples.slice(0, 2).map((s) => s.shape);
  expect(odd(set, samples[3]!.shape)).toBe(false);
  expect(odd(set, frames(say(OTHER)).all)).toBe(true);
  expect(odd([], frames(say(OTHER)).all)).toBe(false);
});
test("the message starts after the name, or after the pause when only the name was said", () => {
  const feed = (e: ReturnType<typeof makeEar>, sec: number, v: number) => {
      let hit = false;
      for (let i = 0; i < (sec * SAMPLE_RATE) / 128; i++) hit = e.push(new Float32Array(128).fill(v)) || hit;
      return hit;
    },
    secs = (b: Float32Array[]) => (b.length * 128) / SAMPLE_RATE;
  const alone = makeEar();
  feed(alone, 0.8, 0.5);
  expect(feed(alone, 0.55, 0)).toBe(true);
  const had = secs(alone.leadFrom(0.8 * SAMPLE_RATE));
  expect(had).toBeLessThan(0.1);
  const more = makeEar();
  expect(feed(more, 2.6, 0.5)).toBe(true);
  expect(secs(more.leadFrom(0.8 * SAMPLE_RATE))).toBeCloseTo(1.8, 0);
});
