// "Hey Kaizen" in one person's voice. A sample is not kept as sound but as its shape: how the energy is spread over the
// frequencies, 50 times a second (MFCCs). A new phrase is laid over the samples, stretched where it was said faster or slower
// (dynamic time warping); how far apart the samples are from each other says how close is close enough. Pure, so it is tested.
import { SAMPLE_RATE } from "./chunks.ts";

export type Shape = number[][];
/** What was taught: the samples, and what Whisper wrote for each (its usual mishearings of this voice). */
export type Voice = { samples: { shape: Shape; text: string }[] };
export const TEACH = 6; // how many times the name is said

const FFT = 512,
  WIN = 400, // 25 ms
  HOP = 320, // 20 ms
  MELS = 26,
  COEF = 12;
const hann = Float64Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1)));
const mel = (f: number) => 2595 * Math.log10(1 + f / 700),
  hz = (m: number) => 700 * (10 ** (m / 2595) - 1);
// The triangle filters' edges, as FFT bins, from 100 Hz to 7 kHz.
const EDGE = Array.from({ length: MELS + 2 }, (_, i) =>
  Math.round((hz(mel(100) + ((mel(7000) - mel(100)) * i) / (MELS + 1)) * FFT) / SAMPLE_RATE),
);

function fft(re: Float64Array, im: Float64Array) {
  for (let i = 1, j = 0; i < FFT; i++) {
    let bit = FFT >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j]!, re[i]!];
  }
  for (let len = 2; len <= FFT; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let i = 0; i < FFT; i += len)
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(a * k),
          s = Math.sin(a * k),
          p = i + k,
          q = p + len / 2,
          x = re[q]! * c - im[q]! * s,
          y = re[q]! * s + im[q]! * c;
        re[q] = re[p]! - x;
        im[q] = im[p]! - y;
        re[p] = re[p]! + x;
        im[p] = im[p]! + y;
      }
  }
}

/** The frames of a piece of sound from its first loud one to its last, and where the first one is. */
export function frames(a: Float32Array): { all: Shape; from: number } {
  const all: Shape = [],
    loud: number[] = [];
  for (let at = 0; at + WIN <= a.length; at += HOP) {
    const re = new Float64Array(FFT),
      im = new Float64Array(FFT);
    let e = 0;
    for (let i = 0; i < WIN; i++) {
      const v = a[at + i]!;
      e += v * v;
      re[i] = (v - 0.97 * (at + i ? a[at + i - 1]! : 0)) * hann[i]!;
    }
    fft(re, im);
    const bands: number[] = [];
    for (let m = 1; m <= MELS; m++) {
      let s = 0;
      for (let k = EDGE[m - 1]!; k <= EDGE[m + 1]!; k++) {
        const w =
          k <= EDGE[m]!
            ? (k - EDGE[m - 1]! + 1) / (EDGE[m]! - EDGE[m - 1]! + 1)
            : (EDGE[m + 1]! - k + 1) / (EDGE[m + 1]! - EDGE[m]! + 1);
        s += w * (re[k]! ** 2 + im[k]! ** 2);
      }
      bands.push(Math.log(s + 1e-4));
    }
    all.push(
      Array.from({ length: COEF }, (_, c) => {
        let s = 0;
        for (let m = 0; m < MELS; m++) s += bands[m]! * Math.cos((Math.PI * (c + 1) * (m + 0.5)) / MELS);
        // Higher ones are smaller but tell vowels apart: lifted, as is usual.
        return s * (1 + 6 * Math.sin((Math.PI * (c + 1)) / 22)) * 0.02;
      }),
    );
    loud.push(Math.sqrt(e / WIN));
  }
  const top = Math.max(0, ...loud),
    // The room: what the quieter part of the piece is at.
    room = [...loud].sort((x, y) => x - y)[Math.floor(loud.length * 0.15)] ?? 0,
    on = loud.map((v) => v > Math.max(0.004, top * 0.08, Math.min(room * 1.8, top * 0.35))),
    from = on.indexOf(true),
    to = on.lastIndexOf(true);
  return from < 0 ? { all: [], from: 0 } : { all: all.slice(from, to + 1), from };
}
// Less the average of the part compared: that takes out the microphone and the room.
function level(s: Shape, n = s.length): Shape {
  const mean = Array.from(
    { length: COEF },
    (_, c) => s.slice(0, n).reduce((x, f) => x + f[c]!, 0) / Math.max(1, Math.min(n, s.length)),
  );
  return s.map((f) => f.map((v, c) => v - mean[c]!));
}
const apart = (a: number[], b: number[]) => {
  let s = 0;
  for (let i = 0; i < COEF; i++) s += (a[i]! - b[i]!) ** 2;
  return Math.sqrt(s);
};

/** How far `said` is from `sample` per frame, and at which frame of `said` the name is over. `open`: more may follow it. */
export function distance(sample: Shape, said: Shape, open = false): { d: number; end: number } {
  const n = sample.length,
    m = Math.min(said.length, Math.round(n * 1.6));
  if (!n || m < n * 0.55) return { d: Infinity, end: 0 };
  if (!open && said.length > n * 1.8) return { d: Infinity, end: 0 };
  const a = level(sample),
    b = level(said.slice(0, m), open ? n : m);
  let prev = new Float64Array(m + 1).fill(Infinity);
  prev[0] = 0;
  for (let i = 1; i <= n; i++) {
    const row = new Float64Array(m + 1).fill(Infinity);
    for (let j = 1; j <= m; j++) {
      const c = apart(a[i - 1]!, b[j - 1]!);
      // A step that stretches costs a little more than one that keeps pace.
      row[j] = c + Math.min(prev[j - 1]!, prev[j]! + c * 0.3, row[j - 1]! + c * 0.3);
    }
    prev = row;
  }
  let end = m;
  if (open) for (let j = Math.ceil(n * 0.6); j <= m; j++) if (prev[j]! / (n + j) < prev[end]! / (n + end)) end = j;
  return { d: (2 * prev[end]!) / (n + end), end };
}

// The two samples nearest to it, so one odd sample does not decide.
const nearest = (set: Shape[], said: Shape, open: boolean) => {
  const r = set.map((s) => distance(s, said, open)).sort((a, b) => a.d - b.d);
  return { d: (r[0]!.d + (r[1] ?? r[0]!).d) / 2, end: r[0]!.end };
};
/** A new sample that is too unlike the ones before it to be the same words (a cough, another phrase). */
export const odd = (set: Shape[], said: Shape) => set.length > 1 && nearest(set, said, false).d > 2.2;

const letters = (t: string) => t.toLowerCase().replace(/[^\p{L}]+/gu, "");
function edits(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length]!;
}
/** Tells whether the name was said in this voice: where in the sound it ends (in blocks' samples), or null. What Whisper wrote
 * counts too: when it looks like the name, or is how it wrote this voice before, the sound may be less alike. */
export function makeKnower(v: Voice) {
  const all = v.samples.map((s) => s.shape),
    // One that is unlike the others (a noise taken for the name) would make everything pass.
    kept = v.samples.filter(
      (s) =>
        nearest(
          all.filter((x) => x !== s.shape),
          s.shape,
          false,
        ).d <= 2.2,
    );
  if (kept.length < 3) return () => null;
  const set = kept.map((s) => s.shape),
    wrote = kept.map((s) => letters(s.text)).filter((t) => t.length > 4),
    spread = Math.max(
      ...set.map(
        (s, i) =>
          nearest(
            set.filter((_, j) => j !== i),
            s,
            false,
          ).d,
      ),
    ),
    strict = Math.min(spread * 1.15, 1.5),
    loose = Math.min(spread * 1.5, 1.9);
  return (sound: Float32Array, text: string): number | null => {
    const { all, from } = frames(sound),
      r = nearest(set, all, true),
      t = letters(text),
      near = wrote.some((w) => t.startsWith(w)) || edits(t.slice(0, 9), "heykaizen") <= 4;
    return r.d <= (near ? loose : strict) ? (from + r.end) * HOP + WIN : null;
  };
}
