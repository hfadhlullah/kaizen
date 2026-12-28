// What each microphone button shows. The engine (engine.ts) writes it; the button (components/shared MicButton) reads its own
// entry. Nothing here is the recording: the worker, the stream and the chunks stay in the engine.
import { create } from "zustand";

// "Hey Kaizen" (wake.ts): whether this browser listens for it, and what that comes to. `why` is what is wrong.
export type Wake = { on: boolean; st: "off" | "starting" | "listening" | "tap" | "error"; why: string };
export const useWake = create<Wake>()(() => ({ on: false, st: "off", why: "" }));

export type MicState = {
  loading: boolean; // the model is being fetched or started
  pct: number | null; // how far the fetch is, once it reports
  on: boolean; // listening
  busy: boolean; // loading, or a chunk is being turned into text
  left?: number | null; // seconds until it is sent by itself, while it is quiet
};
export const IDLE: MicState = { loading: false, pct: null, on: false, busy: false };

// On a phone and in a terminal the words are shown while they are spoken and reach the field only at the end
// (components/shared DictationLive): `text` is what was said so far, `now` the sentence still being said, `ending` that
// the last words are awaited, `at` the terminal the panel is drawn over (none: the whole screen, on a phone), `send`
// whether what was said can be sent from there, `sid` the session it belongs to.
export type Live = {
  sid: string;
  text: string;
  now: string;
  ending: boolean;
  at: HTMLElement | null;
  send: boolean;
  left?: number | null;
};
export const useMic = create<{ st: Record<string, MicState>; live: Live | null }>()(() => ({ st: {}, live: null }));
export const openLive = (sid: string, at: HTMLElement | null, send: boolean) =>
  useMic.setState({ live: { sid, text: "", now: "", ending: false, at, send } });
// Only the session on screen changes it: one still waiting for its last words must not touch the next one's.
export const setLive = (sid: string, p: Partial<Live> | null) =>
  useMic.setState((s) => (s.live?.sid === sid ? { live: p && { ...s.live, ...p } } : s));
export const micOf = (id: string) => useMic.getState().st[id] ?? IDLE;
export const markMic = (id: string, p: Partial<MicState>) =>
  useMic.setState((s) => ({ st: { ...s.st, [id]: { ...(s.st[id] ?? IDLE), ...p } } }));
export const idleMic = (id: string) =>
  useMic.setState((s) => {
    if (!(id in s.st)) return s;
    const { [id]: _gone, ...st } = s.st;
    return { st };
  });
