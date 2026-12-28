// The rules dictation listens by, apart from the microphone: where a recording is cut into chunks, what the level meter
// shows, in what order the transcripts of chunks are written, and where text lands in a field. Pure, so it is tested.
export const SAMPLE_RATE = 16000;
export const MAX_CHUNK = 6 * SAMPLE_RATE; // a chunk is cut at six seconds...
export const SILENCE = 0.8 * SAMPLE_RATE; // ...or after 0.8 s of quiet that follows speech...
export const MIN_VOICED = 1 * SAMPLE_RATE; // ...and a chunk with under a second of speech is dropped.
export const VOICED_RMS = 0.01;

export const rms = (c: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < c.length; i++) s += c[i] * c[i];
  return Math.sqrt(s / c.length);
};
// Whether a block is talking. The microphone's own gate says so where there is one, else a fixed level does.
const marked = new WeakMap<Float32Array, boolean>();
export const isLoud = (c: Float32Array) => marked.get(c) ?? rms(c) > VOICED_RMS;
/** Learns how loud the room is and marks each block: a phone turns its microphone up until a fan or a street is as loud as a
 * voice was meant to be. The room is the quietest quarter second of the last four; talking is well above it. A voice always
 * has gaps, and the limit has a top, so long talking is never taken for the room. */
export function makeGate() {
  const lows: number[] = [];
  let sum = 0,
    n = 0;
  return (c: Float32Array) => {
    const r = rms(c);
    sum += r * r * c.length;
    n += c.length;
    if (n >= SAMPLE_RATE / 4) {
      lows.push(Math.sqrt(sum / n));
      if (lows.length > 16) lows.shift();
      sum = n = 0;
    }
    const room = lows.length > 1 ? Math.min(...lows) : 0;
    marked.set(c, r > Math.min(0.06, Math.max(VOICED_RMS, room * 2.2)));
    return c;
  };
}
// The meter: 0 to 1 (two decimals, as the CSS variable has always been written).
export const meter = (r: number) => Math.min(1, r * 8).toFixed(2);

export const joinBlocks = (buf: Float32Array[]) =>
  join(
    buf,
    buf.reduce((n, c) => n + c.length, 0),
  );
const join = (buf: Float32Array[], len: number) => {
  const a = new Float32Array(len);
  let o = 0;
  for (const c of buf) {
    a.set(c, o);
    o += c.length;
  }
  return a;
};
// 16-bit mono WAV, what this computer's engine (cli/whisper.ts) takes.
export function wav(a: Float32Array, rate = SAMPLE_RATE) {
  const v = new DataView(new ArrayBuffer(44 + a.length * 2)),
    str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + a.length * 2, true);
  str(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, a.length * 2, true);
  for (let i = 0; i < a.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, a[i]!)) * 32767, true);
  return new Uint8Array(v.buffer);
}

// Collects the audio blocks the worklet forwards. push() says how loud the block was and whether a chunk is ready;
// take() hands the chunk over (null when it held too little speech) and starts the next.
export function makeChunker({ max = MAX_CHUNK, minVoiced = MIN_VOICED, silence = SILENCE } = {}) {
  let buf: Float32Array[] = [],
    len = 0,
    voiced = 0,
    quiet = 0;
  const reset = () => {
    buf = [];
    len = 0;
    voiced = 0;
    quiet = 0;
  };
  return {
    reset,
    push(c: Float32Array) {
      buf.push(c);
      len += c.length;
      const r = rms(c);
      if (isLoud(c)) {
        voiced += c.length;
        quiet = 0;
      } else quiet += c.length;
      return { level: meter(r), ready: len >= max || (voiced >= minVoiced && quiet >= silence) };
    },
    // What is being said now, for the live text; the chunk goes on.
    peek: () => (voiced < minVoiced ? null : join(buf, len)),
    take(): Float32Array | null {
      if (!len || voiced < minVoiced) return (reset(), null);
      const a = join(buf, len);
      reset();
      return a;
    },
  };
}

// Transcripts come back in any order; they are written in the order the chunks were cut. A chunk that failed counts as "".
export function makeOrdered() {
  const pending = new Map<number, string | null>();
  let done = 0;
  return {
    reserve: (seq: number) => void pending.set(seq, null),
    // A transcript that is no longer waited for (see clear) is ignored.
    set: (seq: number, text: string) => void (pending.has(seq) && pending.set(seq, text)),
    // Start over: what is still on its way counts as "" and its text is ignored when it comes.
    clear() {
      for (const seq of pending.keys()) pending.set(seq, "");
      this.drain(() => {});
    },
    waits: (seq: number) => pending.has(seq),
    // Calls `write` for every transcript that is next in line; true when nothing is left waiting.
    drain(write: (t: string) => void) {
      while (pending.has(done) && pending.get(done) !== null) {
        write(pending.get(done) as string);
        pending.delete(done);
        done++;
      }
      return !pending.size;
    },
    get waiting() {
      return pending.size;
    },
  };
}

// Text lands at `at` (clamped to the field), with a space before it unless one is there already. Returns the new value
// and the caret after the text.
export function insertAt(value: string, at: number, text: string) {
  at = Math.min(at, value.length);
  const head = value.slice(0, at),
    sep = head && !/\s$/.test(head) ? " " : "";
  return { value: head + sep + text + value.slice(at), at: head.length + sep.length + text.length };
}

// The model is a setting (dictation.model). Library and models are pinned.
export const ASR_MODELS: Record<string, string> = {
  tiny: "onnx-community/whisper-tiny",
  base: "onnx-community/whisper-base",
  small: "onnx-community/whisper-small",
  "large-v3-turbo": "onnx-community/whisper-large-v3-turbo",
};
export const modelFor = (want: unknown) => (typeof want === "string" && ASR_MODELS[want] ? want : "small");
