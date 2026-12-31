// `kaizen preview <url|image>`: tells the board's own Browser tab what the agent just
// changed. It only writes <state>/preview.json; the open board polls GET /preview and
// frames the page itself. This never launches a browser, so with no board open nothing opens.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";

export type Preview = { url?: string; image?: string; ws: string; at: number };

const IMG = /^\.(png|jpe?g|gif|webp)$/i;
const LOOPBACK = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/;

// Returns an error message, or null once preview.json is written.
// `run`: the run whose agent shows it, kept with the run too, so its task can lead to the page.
export function setPreview(state: string, arg: string, cwd: string, run?: string): string | null {
  const p: Preview = { ws: resolve(cwd), at: Date.now() };
  if (/^https?:\/\//i.test(arg)) {
    if (!LOOPBACK.test(arg)) return "only a localhost address (the dev server), e.g. http://localhost:3000";
    p.url = arg;
  } else {
    const f = resolve(cwd, arg);
    if (!existsSync(f) || !IMG.test(extname(f))) return "give a localhost URL or a png/jpg/gif/webp screenshot that exists";
    // Under attachments/, where the board's /file route already serves from.
    const name = `preview-${p.at}${extname(f).toLowerCase()}`;
    mkdirSync(join(state, "attachments"), { recursive: true });
    copyFileSync(f, join(state, "attachments", name));
    p.image = `attachments/${basename(name)}`;
  }
  writeFileSync(join(state, "preview.json"), JSON.stringify(p));
  if (run && /^(?!\.+$)[\w.-]+$/.test(run) && existsSync(join(state, "runs", run))) writeFileSync(join(state, "runs", run, "preview.json"), JSON.stringify(p));
  return null;
}
/** What a run's agent last showed, or null. The file is a project's own, so its address is checked again. */
export function shownBy(state: string, run: string): { url?: string; image?: string; at: number } | null {
  try {
    const p = JSON.parse(readFileSync(join(state, "runs", run, "preview.json"), "utf8"));
    if (typeof p?.at !== "number") return null;
    if (typeof p.url === "string" && LOOPBACK.test(p.url)) return { url: p.url, at: p.at };
    return typeof p.image === "string" && /^attachments\/preview-\d+\.\w+$/.test(p.image) ? { image: p.image, at: p.at } : null;
  } catch { return null; }
}
