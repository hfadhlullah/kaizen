// A board terminal that is inside `ssh host`: a pasted file must land on that host, since the
// path typed into it is read there. The file goes over a second ssh connection made with the
// same connection options the person typed, so nothing is installed on the host.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, sep } from "node:path";

// ssh's options that take a value, and of those (and the bare flags) the ones that say how to reach
// the host. The rest (forwards, -t, -N, -E ...) belong to the person's session, not to a copy.
const TAKES = "BbcDEeFIiJLlmOoPpQRSWw";
const KEEP = "BbcFIiJlmopS46";

/** The options and host of an ssh command line, or null when it is not an ssh session. */
export function sshTarget(argv: string[]): { opts: string[]; host: string } | null {
  if (!/(^|\/)ssh$/.test(argv[0] ?? "")) return null;
  const opts: string[] = [];
  let host = "";
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--") { host ||= argv[i + 1] ?? ""; break; }
    if (!a.startsWith("-") || a === "-") {
      if (host) break; // the remote command
      host = a;        // ssh reads options after the host too
      continue;
    }
    for (let j = 1; j < a.length; j++) {
      const f = a[j]!;
      if (!TAKES.includes(f)) { if (KEEP.includes(f)) opts.push(`-${f}`); continue; }
      const v = a.slice(j + 1) || argv[++i];
      if (v === undefined) return null;
      if (KEEP.includes(f)) opts.push(`-${f}`, v);
      break;
    }
  }
  return host && !host.startsWith("-") ? { opts, host } : null;
}

/** From `ps -A -o pid=,tpgid=,args=`: the job in front on root's terminal, as its pid and command line.
 *  Only the job's leader counts: a local agent's own `ssh host cmd` runs under the agent, and is not where the person types. */
export function frontJob(ps: string, root: number): { pid: number; args: string } | null {
  const rows = ps.split("\n").map((l) => /^\s*(\d+)\s+(-?\d+)\s+(.*)$/.exec(l)).filter((m) => !!m);
  const front = rows.find((m) => Number(m[1]) === root)?.[2];
  const job = rows.find((m) => m[1] === front);
  return job ? { pid: Number(job[1]), args: job[3]! } : null;
}

export async function sshOf(root: number | null | undefined) {
  if (!root || process.platform === "win32") return null;
  try {
    const p = Bun.spawn(["ps", "-A", "-ww", "-o", "pid=,tpgid=,args="], { stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 3000 });
    const job = frontJob(await new Response(p.stdout).text(), root);
    if (!job) return null;
    // Linux keeps the exact arguments; elsewhere ps joins them with spaces.
    let argv = job.args.trim().split(/\s+/);
    try { argv = readFileSync(`/proc/${job.pid}/cmdline`, "utf8").split("\0").slice(0, -1); } catch { /* macOS */ }
    return sshTarget(argv);
  } catch { return null; }
}

const MARK = "kaizen-saved:";
// ssh takes the first value it is given for an option, so these come before the person's own.
const OURS = ["-T", ...["BatchMode=yes", "ConnectTimeout=10", "RemoteCommand=none", "ClearAllForwardings=yes", "ControlMaster=no", "PermitLocalCommand=no"].flatMap((o) => ["-o", o])];

/** Copies a file saved under ~/.kaizen to the same place in the host's home; its path there, or why not. */
export async function copyToHost(file: string, t: { opts: string[]; host: string }, base = join(homedir(), ".kaizen"), ssh = "ssh", ms = 60_000): Promise<{ path: string } | { error: string }> {
  const rel = relative(base, file).split(sep).join("/");
  // It goes into a shell command there. saveImage and saveFile only make names like this.
  if (!/^[\w.\-()/ ]+$/.test(rel) || rel.split("/").includes("..")) return { error: "unexpected file name" };
  const to = `$HOME/.kaizen/${rel}`;
  const script = `umask 077; mkdir -p "${to.slice(0, to.lastIndexOf("/"))}" && cat > "${to}" && echo "${MARK}${to}"`;
  try {
    const p = Bun.spawn([ssh, ...OURS, ...t.opts, "--", t.host, `sh -c '${script}'`], { stdin: Bun.file(file), stdout: "pipe", stderr: "pipe", timeout: ms });
    const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
    // A login script may print too, so the path is on a marked line.
    const path = out.split("\n").find((l) => l.startsWith(MARK))?.slice(MARK.length).trim();
    if (path && p.exitCode === 0) return { path };
    const why = err.trim().split("\n").pop()?.trim().slice(0, 200) || (p.signalCode ? "timed out" : `ssh exit ${p.exitCode}`);
    return { error: `could not copy it to ${t.host}: ${why}` };
  } catch (e) { return { error: `could not copy it to ${t.host}: ${String((e as Error).message ?? e)}` }; }
}
