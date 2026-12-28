import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";
import { clean, echoes, glossary, heard, modelFile, readVoice, saveVoice, speech, transcribe, whisperStatus } from "./whisper.ts";

const body = "a small model";
const models = { m: { file: "m.bin", size: body.length, sha256: createHash("sha256").update(body).digest("hex") } };
const answer = (text: string, status = 200) => (async () => new Response(text, { status })) as unknown as typeof fetch;

test("a model is downloaded once, checked, and kept", async () => {
  const dir = mkdtempSync(join(tmpdir(), "kz-whisper-")), seen: number[] = [];
  const f = await modelFile("m", dir, answer(body), (p) => seen.push(p), models);
  expect(readFileSync(f, "utf8")).toBe(body);
  expect(seen.at(-1)).toBe(100);
  expect(await modelFile("m", dir, answer("", 500), undefined, models)).toBe(f);
});

test("a damaged or refused download leaves nothing behind", async () => {
  const dir = mkdtempSync(join(tmpdir(), "kz-whisper-"));
  await expect(modelFile("m", dir, answer("a small mode!"), undefined, models)).rejects.toThrow("damaged");
  await expect(modelFile("m", dir, answer("", 404), undefined, models)).rejects.toThrow("404");
  await expect(modelFile("../x", dir, answer(body), undefined, models)).rejects.toThrow("no such model");
  expect(existsSync(join(dir, "m.bin")) || readdirSync(dir).length > 0).toBe(false);
});

test("sounds that are not speech are left out of the text", () => {
  expect(clean(" [Music] Hello\nthere (laughs) ♪\n")).toBe("Hello there");
  expect(clean("[BLANK_AUDIO]")).toBe("");
});

test("the chosen language goes with every piece of speech", () => {
  const f = speech(new Uint8Array(4), "indonesian");
  expect(f.get("language")).toBe("indonesian");
  expect((f.get("file") as File).size).toBe(4);
});

test("the person's words are shown to Whisper as a short list", () => {
  expect(glossary(" dev VM, Grafana,, dev VM\n Kubernetes ")).toBe("Glossary: dev VM, Grafana, Kubernetes.");
  expect(glossary(" , ")).toBe("");
  expect(glossary(Array.from({ length: 200 }, (_, i) => `word${i}`).join(",")).length).toBeLessThan(420);
  expect(speech(new Uint8Array(4), "auto").has("prompt")).toBe(false);
  expect(speech(new Uint8Array(4), "auto", "Glossary: a.").get("prompt")).toBe("Glossary: a.");
});

test("the list written out for a mumble is not taken for speech, a word from it said alone is", () => {
  const g = glossary("dev VM, Grafana, Kubernetes");
  expect(echoes("Kubernetes, Grafana.", g)).toBe(true);
  expect(echoes("Glossary,", g)).toBe(true);
  expect(echoes("Apakah Grafana sudah jalan?", g)).toBe(false);
  expect(echoes("", g)).toBe(false);
  expect(echoes("Grafana", "")).toBe(false);
  expect(heard("Kubernetes, Grafana.", "I'm going to be walking")).toBe("I'm going to be walking");
  expect(heard("Glossary,", "")).toBe("");
  expect(heard("Grafana.", "Gravana.")).toBe("Grafana.");
  expect(heard("dev VM.", "the FM")).toBe("dev VM.");
});

test("nothing is transcribed before the engine runs", async () => {
  expect(whisperStatus().phase).toBe("off");
  await expect(transcribe(new Uint8Array(1))).rejects.toThrow("not running");
});

test("a taught voice is kept for its owner only, checked, and forgotten when emptied", () => {
  const file = join(mkdtempSync(join(tmpdir(), "kz-voice-")), "sub", "voice.json");
  const shape = Array.from({ length: 20 }, () => Array(12).fill(0.12345));
  expect(readVoice(file)).toEqual({ samples: [] });
  expect(saveVoice({ samples: [{ shape, text: "Hey Kaisen." }], extra: "x" }, file)).toBe(true);
  expect(readVoice(file).samples[0]).toEqual({ shape: shape.map((f) => f.map(() => 0.123)), text: "Hey Kaisen." });
  if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o600);
  for (const bad of [null, {}, { samples: [{ shape: [[1]], text: "" }] }, { samples: [{ shape: shape.map(() => Array(12).fill("1")), text: "" }] }, { samples: [{ shape }] }])
    expect(saveVoice(bad, file)).toBe(false);
  expect(readVoice(file).samples.length).toBe(1);
  writeFileSync(file, "not json");
  expect(readVoice(file)).toEqual({ samples: [] });
  expect(saveVoice({ samples: [] }, file)).toBe(true);
  expect(existsSync(file)).toBe(false);
});
