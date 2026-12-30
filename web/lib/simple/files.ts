// Files going with a message to a task's agent. As in a terminal: each is saved on the board's computer first and the agent
// gets its path, so it works the same from a phone or another computer.
import { toast } from "@lib/core";

async function save(f: File): Promise<string> {
  const pic = /^image\/(png|jpeg|gif|webp)$/.test(f.type),
    r = await fetch(pic ? "/term-image" : "/term-file", {
      method: "POST",
      headers: { "content-type": f.type || "application/octet-stream", "x-file-name": encodeURIComponent(f.name) },
      body: f,
    }).catch(() => null);
  const b = (await r?.json().catch(() => null)) as { path?: string; error?: string } | null;
  if (r?.ok && b?.path) return b.path;
  toast(`${f.name} not attached: ${b?.error ?? "the board did not answer"}`);
  return "";
}
/** The words with the files' paths under them, or null when one could not be saved: then nothing is sent. */
export async function withFiles(text: string, files: File[]): Promise<string | null> {
  if (!files.length) return text;
  const paths = await Promise.all(files.map(save));
  if (paths.some((p) => !p)) return null;
  return [text, `Attached:\n${paths.join("\n")}`].filter(Boolean).join("\n\n");
}
