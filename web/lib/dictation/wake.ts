// "Hey Kaizen": while the page is on screen and this browser is asked to, the microphone stays open and the start of each
// sentence is turned into text by the engine on the board's computer (never in the page, never anywhere else). When it is
// the name, the open microphone is handed to the mic button of the terminal or chat last used, so nothing said is lost.
// What to listen to is wake-rules.ts; the session itself is engine.ts.
import { host, toast } from "@lib/core";
import { idleMic, useWake, type Wake } from "./dictation-store.ts";
import { dictating, hasMic, loadPc, openTap, setLender, talkInto, type Loan, type Tap } from "./engine.ts";
import { SAMPLE_RATE, meter, rms, wav } from "./chunks.ts";
import { makeKnower, type Voice } from "./voice.ts";
import { afterWake, makeEar } from "./wake-rules.ts";

const KEY = "kz-wake",
  ID = "wake";
const say = (p: Partial<Wake>) => useWake.setState(p);
let tap: Tap | null = null,
  opening = false,
  granted = false, // the microphone was opened once by this page
  release: (() => void) | null = null; // lets another window of this browser listen
const ear = makeEar();

let teaching = false; // the microphone is with the teacher (teach.ts)
export const setTeaching = (on: boolean) => void (teaching = on);
const wanted = () => !teaching && useWake.getState().on && document.visibilityState === "visible";

function close(st: Wake["st"] = "off", why = "") {
  tap?.close();
  tap = null;
  release?.();
  release = null;
  ear.reset();
  say({ st, why });
}
// One window of a browser listens, or each would answer. False when another one does.
const claim = () =>
  new Promise<boolean>((res) => {
    if (!navigator.locks) return res(true);
    void navigator.locks.request("kz-wake", { ifAvailable: true }, (lock) => {
      res(!!lock);
      return lock ? new Promise<void>((r) => (release = r)) : undefined;
    });
  });
// Never asks for the microphone out of the blue: until it is allowed, a tap on the page comes first.
const mayAsk = async () =>
  granted ||
  (await navigator.permissions?.query({ name: "microphone" as PermissionName }).then(
    (p) => p.state !== "prompt",
    () => false,
  ));

async function open(asked = false) {
  if (tap && !tap.live()) close(); // unplugged, or taken by the phone
  if (tap || opening || dictating() || !wanted()) return;
  opening = true;
  try {
    if (!asked && !(await mayAsk())) return say({ st: "tap", why: "" });
    if (!(await claim())) return say({ st: "off", why: "Another kaizen window is listening." });
    say({ st: "starting", why: "" });
    if (!(await loadPc(ID))) return close("error", "It needs whisper.cpp on your computer.");
    await loadVoice().catch(() => 0);
    const t = await openTap();
    granted = true;
    tap = t;
    if (!wanted()) return close();
    listen();
  } catch (e: any) {
    close("error", String(e?.message ?? e));
  } finally {
    idleMic(ID);
    opening = false;
  }
}
// The person's own voice, once taught (teach.ts); kept on the board's computer, so a phone knows it too.
let knows: ReturnType<typeof makeKnower> | null = null;
export async function loadVoice(): Promise<number> {
  const v: Voice = await fetch("/dictation/voice").then((r) => (r.ok ? r.json() : { samples: [] }));
  knows = v.samples.length > 2 ? makeKnower(v) : null;
  return v.samples.length;
}
// Settings' level meter for the microphone in use: the element `--lvl` is set on while it listens.
let level: HTMLElement | null = null;
export const setWakeMeter = (el: HTMLElement | null) => void (level = el);
function listen() {
  ear.reset();
  // It says so only once sound arrives: a phone can hold a new microphone back until the page is touched.
  tap!.on((c) => {
    if (useWake.getState().st !== "listening") say({ st: "listening", why: "" });
    level?.style.setProperty("--lvl", meter(rms(c)));
    if (ear.push(c)) void check();
  });
}
export async function hear(audio: Float32Array, again = true): Promise<string> {
  const r = await fetch("/dictation?wake=1", {
    method: "POST",
    headers: { "content-type": "audio/wav" },
    body: wav(audio, SAMPLE_RATE) as BodyInit,
  });
  if (r.ok) return (await r.json()).text ?? "";
  // The engine stops after ten quiet minutes: start it, then hear the same words.
  if (r.status !== 503 || !again || !(await loadPc(ID).finally(() => idleMic(ID)))) return "";
  return hear(audio, false);
}
async function check() {
  const mine = tap;
  const clip = ear.clip(),
    text = await hear(clip).catch(() => "");
  if (!mine || tap !== mine) return; // closed, or lent to a mic button meanwhile
  const rest = afterWake(text),
    end = rest === null && knows ? knows(clip, text) : null;
  if (rest === null && end === null) return void (ear.no() && void check());
  const el = await place();
  if (tap !== mine) return;
  if (!el) {
    toast("Open a chat or a terminal to talk to");
    return ear.reset();
  }
  // Said in one breath, the sound handed over begins with the name.
  const named = rest !== null && !(ear.whole() && !rest),
    lead = () => (rest === null ? ear.leadFrom(end!) : ear.lead(rest));
  if (!talkInto(el, { ...loan(true, lead), named })) ear.reset();
}
// The microphone goes to a session and comes back when it is over. The ear goes on keeping what is said until the session
// takes over (lead).
const loan = (woke: boolean, lead: () => Float32Array[]): Loan => {
  const t = tap!;
  tap = null;
  return {
    tap: t,
    woke,
    lead,
    done() {
      if (wanted() && t.live()) {
        tap = t;
        listen();
      } else {
        t.close();
        close();
        void open();
      }
    },
  };
};

// Where the words go: a mic button that can send, marked data-kz-talk (a terminal's, the chat's). The one last used when it
// is on screen, else a terminal, else the chat, which is opened when nothing else is there.
let last: Element | null = null;
const shown = (e: Element | null | undefined): e is HTMLElement => !!e?.isConnected && e.getClientRects().length > 0;
const pick = (): HTMLElement | null => {
  const mine = last?.querySelector("[data-kz-talk]");
  if (shown(mine)) return mine;
  const all = [...document.querySelectorAll("[data-kz-talk]")].filter(shown);
  return all.find((e) => e.getAttribute("data-kz-talk") === "terminal") ?? all[0] ?? null;
};
async function place() {
  const now = pick();
  if (now) return now;
  host.go(matchMedia("(max-width: 640px)").matches ? "chat" : "home", true);
  for (let n = 0; n < 30; n++) {
    await new Promise((r) => setTimeout(r, 100));
    const el = pick();
    if (el) return el;
  }
  return null;
}

/** The switch in Settings. Turning it on asks for the microphone. */
export function setWake(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    /* lasts until the page reloads */
  }
  say({ on });
  if (on) void open(true);
  else close();
}
/** Another microphone was picked. */
export function reopenWake() {
  if (!tap) return;
  close();
  void open();
}
let started = false;
export function startWake() {
  if (started || !hasMic()) return;
  started = true;
  setLender(() => (tap?.live() ? loan(false, () => []) : null));
  document.addEventListener("focusin", (e) => {
    const at = (e.target as Element).closest?.(".kz-keep, form");
    if (at?.querySelector("[data-kz-talk]")) last = at;
  });
  document.addEventListener("visibilitychange", () => (wanted() ? void open() : tap && close()));
  addEventListener("focus", () => void open());
  addEventListener("pointerdown", () => {
    tap?.resume();
    if (useWake.getState().st === "tap") void open(true);
  });
  // Allowed in the browser's own settings after it was blocked: it listens at once.
  void navigator.permissions?.query({ name: "microphone" as PermissionName }).then(
    (p) => p.addEventListener("change", () => p.state === "granted" && void open()),
    () => {},
  );
  let on = false;
  try {
    on = localStorage.getItem(KEY) === "1";
  } catch {
    /* off */
  }
  say({ on });
  void open();
}
