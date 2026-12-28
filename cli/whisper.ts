// Dictation on this computer: whisper.cpp's own server (`whisper-server`), started when someone dictates and stopped after a
// while of quiet, so a phone can dictate with a model it could never run and the desktop app needs no WebGPU. The audio goes to
// a loopback port and nowhere else. Without whisper-server installed, the page runs Whisper itself (web/lib/dictation/engine.ts).
import { createHash } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

// ggerganov/whisper.cpp on Hugging Face; a download that does not match its hash is thrown away.
export const MODELS: Record<string, { file: string; size: number; sha256: string }> = {
  tiny: { file: "ggml-tiny.bin", size: 77691713, sha256: "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21" },
  base: { file: "ggml-base.bin", size: 147951465, sha256: "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe" },
  small: { file: "ggml-small.bin", size: 487601967, sha256: "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b" },
  "large-v3-turbo": { file: "ggml-large-v3-turbo-q5_0.bin", size: 574041195, sha256: "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2" },
};
const SOURCE = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/";
export const MAX_AUDIO = 4 * 1024 * 1024; // two minutes of 16 kHz mono; the page cuts far shorter
const IDLE_MS = 10 * 60_000; // it holds about 1 GB of graphics memory while it runs

// An app started from the desktop may not have Homebrew on its PATH.
const PLACES = ["/opt/homebrew/bin", "/usr/local/bin", "/home/linuxbrew/.linuxbrew/bin"];
export const findServer = () =>
  Bun.which("whisper-server") ?? PLACES.map((d) => join(d, "whisper-server")).find((f) => existsSync(f)) ?? null;
export const INSTALL = process.platform === "win32" ? "" : "brew install whisper-cpp";

export type Phase = "off" | "download" | "start" | "ready" | "error";
let phase: Phase = "off", pct = 0, error = "", model = "", port = 0;
let proc: ReturnType<typeof Bun.spawn> | null = null, busy: Promise<void> | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;

export const whisperStatus = () => ({ engine: !!findServer(), install: INSTALL, phase, pct, model, ...(error ? { error } : {}) });

export function stopWhisper() {
  clearTimeout(idle);
  const p = proc;
  proc = null;
  if (phase !== "download") phase = "off";
  try { p?.kill(); } catch { /* gone */ }
}
process.on("exit", stopWhisper);
const touch = () => { clearTimeout(idle); idle = setTimeout(stopWhisper, IDLE_MS); idle.unref?.(); };

/** The model's file, fetched the first time. `get` and `dir` are for the tests. */
export async function modelFile(name: string, dir = join(homedir(), ".kaizen", "models"), get: typeof fetch = fetch, on: (pct: number) => void = () => {}, models = MODELS) {
  const m = models[name];
  if (!m) throw new Error(`no such model: ${name}`);
  const to = join(dir, m.file), part = `${to}.part`;
  if (existsSync(to) && statSync(to).size === m.size) return to;
  mkdirSync(dir, { recursive: true });
  const r = await get(SOURCE + m.file);
  if (!r.ok || !r.body) throw new Error(`the model could not be downloaded (${r.status})`);
  const out = Bun.file(part).writer();
  let n = 0;
  try {
    for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
      out.write(chunk);
      await out.flush();
      on(Math.floor(((n += chunk.length) / m.size) * 100));
    }
    await out.end();
    const h = createHash("sha256");
    for await (const c of createReadStream(part)) h.update(c as Uint8Array);
    if (h.digest("hex") !== m.sha256) throw new Error("the downloaded model is damaged. Try again");
    renameSync(part, to);
  } catch (e) {
    try { await out.end(); } catch { /* already closed */ }
    rmSync(part, { force: true });
    throw e;
  }
  return to;
}

function freePort() {
  const s = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("") });
  const p = s.port!;
  s.stop(true);
  return p;
}

async function start(name: string) {
  const bin = findServer();
  if (!bin) throw new Error("whisper-server is not installed");
  phase = "download"; pct = 0;
  const file = await modelFile(name, undefined, undefined, (p) => (pct = p));
  phase = "start";
  port = freePort();
  const p = (proc = Bun.spawn([bin, "-m", file, "--host", "127.0.0.1", "--port", String(port), "-l", "auto", "-nt", "-sns"], { stdin: "ignore", stdout: "ignore", stderr: "ignore", windowsHide: true }));
  void p.exited.then(() => { if (proc === p) { proc = null; phase = "off"; } });
  // It answers once the model is loaded.
  for (const end = Date.now() + 60_000; Date.now() < end; await Bun.sleep(150)) {
    if (proc !== p) throw new Error("whisper-server stopped while starting");
    if (await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false)) { phase = "ready"; touch(); return; }
  }
  stopWhisper();
  throw new Error("whisper-server did not start");
}

/** Starts the engine with `name` in the background; whisperStatus() says how far it is. */
export function ensureWhisper(name: string) {
  if (busy) return;
  if (phase === "ready" && proc && model === name) return touch();
  stopWhisper();
  model = name; error = "";
  busy = start(name)
    .catch((e) => { phase = "error"; error = String((e as Error).message ?? e); })
    .finally(() => { busy = null; });
}

/** How the person says "Hey Kaizen" (web/lib/dictation/voice.ts): the shape of a few samples, never the sound. Only their account can read the file. */
const VOICE = () => join(homedir(), ".kaizen", "voice.json");
export function readVoice(file = VOICE()): { samples: { shape: number[][]; text: string }[] } {
  try { return { samples: voiceOf(JSON.parse(readFileSync(file, "utf8"))) ?? [] }; } catch { return { samples: [] }; }
}
const voiceOf = (v: any) => {
  const ok = Array.isArray(v?.samples) && v.samples.length <= 12 && v.samples.every((s: any) =>
    typeof s?.text === "string" && s.text.length <= 80 && Array.isArray(s.shape) && s.shape.length >= 10 && s.shape.length <= 150 &&
    s.shape.every((f: any) => Array.isArray(f) && f.length === 12 && f.every((n: any) => Number.isFinite(n))));
  return ok ? v.samples.map((s: any) => ({ shape: s.shape.map((f: number[]) => f.map((n) => Math.round(n * 1000) / 1000)), text: s.text })) : null;
};
/** False when it is not a voice. No samples: forgotten. */
export function saveVoice(v: unknown, file = VOICE()) {
  const samples = voiceOf(v);
  if (!samples) return false;
  if (!samples.length) { rmSync(file, { force: true }); return true; }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify({ samples }), { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
  return true;
}

// What Whisper writes for sounds that are not speech: "[Music]", "(applause)", "♪".
export const clean = (t: string) => t.replace(/\[[^\]]*\]|\([^)]*\)|[♪*]+/g, " ").replace(/\s+/g, " ").trim();

/** What whisper-server is asked. The language goes with each piece, so changing the setting needs no restart. */
export function speech(wav: Uint8Array, language: string, prompt = "") {
  const form = new FormData();
  form.set("file", new Blob([wav as unknown as ArrayBuffer], { type: "audio/wav" }), "speech.wav");
  form.set("response_format", "json");
  form.set("language", language);
  if (prompt) form.set("prompt", prompt);
  return form;
}

/** The person's own words (dictation.words), separated by commas or lines, as Whisper is shown them so it can spell them. Whisper reads only so much: past 400 characters the rest is left out. */
export function glossary(words: string) {
  const all = [...new Set(words.split(/[,;\n]/).map((w) => w.trim()).filter(Boolean))];
  let list = "";
  for (const w of all) {
    const next = list ? `${list}, ${w}` : w;
    if (next.length > 400) break;
    list = next;
  }
  return list && `Glossary: ${list}.`;
}
const tokens = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** On a mumble or noise Whisper can write out the list it was shown. True when the text holds nothing but words from it. */
export function echoes(text: string, prompt: string) {
  const said = tokens(text), shown = new Set(tokens(prompt));
  return !!prompt && said.length > 0 && said.every((w) => shown.has(w));
}
/** `text` was heard with the list and echoes it, `plain` without. One word from the list, where a few words were heard, was said; anything else is the list written out. */
export const heard = (text: string, plain: string) =>
  plain && !/[,;]|glossary/i.test(text) && tokens(plain).length <= 3 ? text : plain;

/** `language` is a name Whisper knows ("indonesian") or "auto", which guesses it for each piece of speech. `words`: see glossary(). */
export async function transcribe(wav: Uint8Array, language = "auto", words = ""): Promise<string> {
  if (phase !== "ready" || !proc) throw new Error("dictation is not running");
  touch();
  const prompt = glossary(words), text = await ask(speech(wav, language, prompt));
  return echoes(text, prompt) ? heard(text, await ask(speech(wav, language))) : text;
}

async function ask(form: FormData) {
  const r = await fetch(`http://127.0.0.1:${port}/inference`, { method: "POST", body: form, signal: AbortSignal.timeout(60_000) });
  const j = (await r.json().catch(() => ({}))) as { text?: string; error?: string };
  if (!r.ok || typeof j.text !== "string") throw new Error(j.error || `whisper-server answered ${r.status}`);
  return clean(j.text);
}
