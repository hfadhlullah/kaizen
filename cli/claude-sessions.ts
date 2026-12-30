// Claude Code working outside kaizen, as its own session files tell it (~/.claude/sessions/<pid>.json): the Simple view lists
// them beside kaizen's own work. Read only, and only what is shown: id, folder, title, state. A session kaizen started itself
// is left out by its process, since the board lists that one already.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { homedir } from "node:os";

export type ClaudeSession = { id: string; dir: string; title: string; state: "working" | "input" | "idle"; at: number };
const alivePid = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};
// "busy" works and "idle" waits for a new request; any status this does not know is shown as idle, never guessed.
const STATE: Record<string, ClaudeSession["state"]> = { busy: "working", waiting: "input" };
export function claudeSessions(
  own: (pid: number) => boolean,
  dir = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "sessions"),
  alive = alivePid,
): ClaudeSession[] {
  if (!existsSync(dir)) return [];
  const out: ClaudeSession[] = [];
  for (const f of readdirSync(dir)) {
    if (!/^\d+\.json$/.test(f)) continue;
    try {
      const d = JSON.parse(readFileSync(join(dir, f), "utf8")),
        pid = Number(d.pid);
      if (d.kind !== "interactive" || typeof d.cwd !== "string" || typeof d.sessionId !== "string") continue;
      if (!Number.isInteger(pid) || pid <= 0 || !alive(pid) || own(pid)) continue;
      out.push({
        id: d.sessionId,
        dir: d.cwd,
        title: typeof d.name === "string" && d.name ? d.name.slice(0, 120) : basename(d.cwd),
        state: STATE[d.status] ?? "idle",
        at: Number(d.statusUpdatedAt) || Number(d.startedAt) || 0,
      });
    } catch {
      /* half written, or from another version */
    }
  }
  return out.sort((a, b) => b.at - a.at);
}
