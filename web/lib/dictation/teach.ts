// Teaching "Hey Kaizen" one person's voice: they say it a few times, each time is kept as a shape (voice.ts) with what Whisper
// wrote for it, and the set is saved on the board's computer. The sound itself is not kept.
import { create } from "zustand";
import { borrowMic, loadPc, openTap, type Tap } from "./engine.ts";
import { idleMic } from "./dictation-store.ts";
import { SAMPLE_RATE } from "./chunks.ts";
import { hear, loadVoice, setTeaching } from "./wake.ts";
import { makeEar, phantom } from "./wake-rules.ts";
import { TEACH, frames, odd, type Voice } from "./voice.ts";

// `n`: how many were taken; `say`: what to tell the person; `st`: where it is.
export type Teach = { st: "idle" | "starting" | "listening" | "saving" | "done" | "error"; n: number; say: string };
export const useTeach = create<Teach>()(() => ({ st: "idle", n: 0, say: "" }));
const set = (p: Partial<Teach>) => useTeach.setState(p);
const send = (v: Voice) =>
  fetch("/dictation/voice", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(v),
  });
let stop: (() => void) | null = null;

export async function startTeach(meter: (block: Float32Array) => void) {
  stopTeach();
  set({ st: "starting", n: 0, say: "" });
  let off = false;
  stop = () => (off = true);
  const loan = borrowMic();
  setTeaching(true);
  let tap: Tap | null = loan?.tap ?? null;
  const hangUp = () => {
    setTeaching(false);
    if (loan) loan.done();
    else tap?.close();
  };
  try {
    if (!(await loadPc("teach").finally(() => idleMic("teach"))))
      throw new Error("It needs whisper.cpp on your computer.");
    tap ??= await openTap();
  } catch (e: any) {
    hangUp();
    if (!off) set({ st: "error", say: String(e?.message ?? e) });
    return;
  }
  if (off) return hangUp();
  const ear = makeEar(),
    took: Voice["samples"] = [];
  let heard = 0,
    reading = Promise.resolve();
  stop = () => {
    off = true;
    tap!.on(null);
    hangUp();
  };
  set({ st: "listening" });
  const take = async (clip: Float32Array, whole: boolean) => {
    const shape = frames(clip).all,
      secs = (shape.length * 320) / SAMPLE_RATE,
      text = (await hear(clip).catch(() => "")).trim().slice(0, 80);
    if (off || took.length >= TEACH) return;
    if (phantom(text)) return set({ say: "No words in that one. Say it once more, a little closer." }); // a noise
    if (!whole || secs > 1.8) return set({ say: 'That was long. Say only "Hey Kaizen".' });
    if (secs < 0.35) return set({ say: "That was very short. Say it once more." });
    const before = took.map((t) => t.shape);
    if (odd(before, shape)) return set({ say: 'That sounded different. Say "Hey Kaizen" once more.' });
    took.push({ shape, text });
    set({ n: took.length, say: "" });
    if (took.length === TEACH) await save();
  };
  tap.on((c) => {
    meter(c);
    // The first second only tells how loud the room is.
    if ((heard += c.length) < SAMPLE_RATE || !ear.push(c)) return;
    const clip = ear.clip(),
      whole = ear.whole();
    ear.no();
    reading = reading.then(() => take(clip, whole));
  });
  const save = async () => {
    stop?.();
    stop = null;
    set({ st: "saving" });
    try {
      const r = await send({ samples: took });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "It could not be saved.");
      await loadVoice();
      set({ st: "done" });
    } catch (e: any) {
      set({ st: "error", say: String(e?.message ?? e) });
    }
  };
}
export function stopTeach() {
  stop?.();
  stop = null;
  set({ st: "idle", n: 0, say: "" });
}
export async function forgetVoice() {
  await send({ samples: [] });
  await loadVoice();
}
