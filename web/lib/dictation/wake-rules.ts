// The rules of "Hey Kaizen" and of sending by itself, apart from the microphone: which words are the name, when a stretch of
// sound is worth hearing, and how long it has been quiet. Pure, so it is tested.
import { SAMPLE_RATE, isLoud, joinBlocks } from "./chunks.ts";

// Whisper spells the name as it hears it: Kaizen, Kaisen, Kizen, Kai Zen, and in Japanese script where it guesses the language.
const NAME =
  /(?:^|[^\p{L}])(?:hey|hei|hay|hai|hi|halo|hallo|hello|ok|okay|oke)[^\p{L}\p{N}]+[kc](?:ai|ay|ei|i|y|aye)[\s-]?[sz]+[aeiou]+r?n(?![\p{L}])|(?:ヘイ|ハイ|へい)[、,\s]*(?:改善|カイゼン|かいぜん)/iu;
/** What follows "Hey Kaizen" in `text` ("" when nothing does), or null when the name was not said. */
export function afterWake(text: string): string | null {
  const m = NAME.exec(text);
  return m && text.slice(m.index + m[0].length).replace(/^[\s,.!?;:、。…-]+/, "");
}

/** Takes the name off a message known to begin with it, however it is written this time ("Hey Kælin, fix it"). */
export const dropName = (text: string) =>
  afterWake(text) ??
  text.replace(
    /^[^\p{L}]*(?:hey|hei|hay|hai|hi|halo|hallo|hello|ok|okay|oke)[^\p{L}\p{N}]+[\p{L}\p{M}'’-]+[\s,.!?;:、。…-]*/iu,
    "",
  );

// Whisper writes these for a cough or a hum. On their own they are never sent by themselves.
const PHANTOM =
  /^(?:thank you(?: (?:so|very) much)?|thanks(?: for watching)?|terima kasih(?: telah menonton)?|you|bye|\.*)[\s.!]*$/i;
export const phantom = (text: string) => PHANTOM.test(text.trim());

/** How long it has been quiet, in seconds. A click shorter than a tenth of a second does not count as talking. */
export function makeHush() {
  let quiet = 0,
    loud = 0,
    since = 0; // quiet since the last loud block
  return {
    reset: () => void (quiet = loud = since = 0),
    push(c: Float32Array) {
      quiet += c.length;
      if (isLoud(c)) {
        since = 0;
        if ((loud += c.length) >= 0.1 * SAMPLE_RATE) quiet = 0;
      } else if ((since += c.length) >= 0.2 * SAMPLE_RATE) loud = 0;
      return quiet / SAMPLE_RATE;
    },
  };
}

const PRE = 0.4 * SAMPLE_RATE, // kept from before the first loud block: the breath of the "h"
  GAP = 0.5 * SAMPLE_RATE,
  CHECK = 2.5 * SAMPLE_RATE,
  VOICED = 0.25 * SAMPLE_RATE;

/** Listens for something worth hearing: the first 2.5 seconds after a pause (the name starts a sentence), or less when it goes
 * quiet sooner. The rest of a sentence that did not start with the name is never looked at. push() is true when clip() should
 * be heard; until no() or reset() the blocks after it are kept, so nothing said meanwhile is lost. */
export function makeEar() {
  let mode: "idle" | "talk" | "wait" | "skip" = "idle",
    buf: Float32Array[] = [],
    since: Float32Array[] = [],
    len = 0,
    voiced = 0,
    quiet = 0,
    ended = false;
  const to = (m: typeof mode) => {
    mode = m;
    buf = [];
    since = [];
    len = voiced = quiet = 0;
  };
  const push = (c: Float32Array): boolean => {
    if (mode === "wait") return (since.push(c), false);
    const loud = isLoud(c);
    quiet = loud ? 0 : quiet + c.length;
    if (mode === "skip") {
      if (quiet >= 0.3 * SAMPLE_RATE) to("idle");
      return false;
    }
    buf.push(c);
    len += c.length;
    if (mode === "idle") {
      if (loud) mode = "talk";
      else while (len - buf[0]!.length >= PRE) len -= buf.shift()!.length;
    }
    if (mode !== "talk") return false;
    if (loud) voiced += c.length;
    if (quiet < GAP && len < CHECK) return false;
    if (voiced < VOICED) return (quiet >= GAP && to("idle"), false);
    ended = quiet >= GAP;
    mode = "wait";
    return true;
  };
  return {
    push,
    reset: () => to("idle"),
    clip: () => joinBlocks(buf),
    /** It was not the name. What came since is listened to in its turn: true when there is a new clip() to hear. */
    no() {
      const later = since;
      to(ended ? "idle" : "skip");
      let hear = false;
      for (const c of later) hear = push(c) || hear;
      return hear;
    },
    /** It was the name: the sound the message is in. Only the name and then a pause: what came after it. */
    lead: (rest: string) => (ended && !rest ? since : [...buf, ...since]),
    /** The same when the name was known by its sound, and ends `at` samples into clip(). */
    leadFrom(at: number) {
      const after: Float32Array[] = [];
      for (const c of buf) if ((at -= c.length) < 0) after.push(c);
      const said = after.reduce((n, c) => n + (isLoud(c) ? c.length : 0), 0) >= VOICED;
      return ended && !said ? since : [...after, ...since];
    },
    /** Whether clip() went quiet at its end, so it is all of what was said. */
    whole: () => ended,
  };
}
