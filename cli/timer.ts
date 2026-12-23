// A job of the system's own clock (a systemd user timer), so it runs with kaizen closed: the backup and the brain update.
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { homedir, tmpdir } from "node:os";

export type Every = "day" | "week" | "month";
// How often: the days systemd runs it, what to call it, and after how many days without a good one it is late.
export const EVERY: Record<Every, { on: string; says: string; late: number }> = {
  day: { on: "*-*-*", says: "every day", late: 3 },
  week: { on: "Mon *-*-*", says: "every Monday", late: 9 },
  month: { on: "*-*-01", says: "on the 1st of each month", late: 34 },
};
export const often = (c: { every?: Every }) => EVERY[c.every ?? "day"];
export const isEvery = (t: unknown): t is Every => typeof t === "string" && Object.hasOwn(EVERY, t);
export const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const inside = (p: string, dir: string) => p === dir || p.startsWith(dir.endsWith(sep) ? dir : dir + sep);

const unitDir = () => join(homedir(), ".config", "systemd", "user");
const systemctl = (...a: string[]) => {
  try { const p = Bun.spawnSync(["systemctl", "--user", ...a], { stdout: "pipe", stderr: "pipe" }); return { ok: p.exitCode === 0, why: p.stderr.toString().trim() }; } catch { return { ok: false, why: "systemd is not available" }; }
};
export const canSchedule = () => process.platform === "linux" && !!Bun.which("systemctl", { PATH: process.env.PATH });

// The unit must outlive this process: not a copy under /tmp (the desktop app runs from one) and not an installed
// kaizen that is too old to know the job (`knows`: the file that does it).
export function runner(o: { launcher: string; installed: string; self: string; bun: string; knows?: string }): string[] | null {
  if (existsSync(o.launcher) && existsSync(join(o.installed, "cli", o.knows ?? "backup.ts"))) return [o.launcher];
  const temp = [tmpdir(), "/tmp", "/var/tmp"].some((t) => inside(o.self, t) || inside(o.bun, t));
  return temp ? null : [o.bun, "run", o.self];
}
export const installedAs = (knows: string) => ({ launcher: join(homedir(), ".local", "bin", "kaizen"), installed: process.env.KAIZEN_HOME || join(homedir(), "kaizen"), self: join(import.meta.dir, "install.ts"), bun: process.execPath, knows });
// systemd starts with a bare PATH: the folders of the commands the job needs.
export const pathWith = (...need: string[]) => {
  const found = need.flatMap((b) => { const w = Bun.which(b, { PATH: process.env.PATH }); return w ? [dirname(w)] : []; });
  return [...new Set([...found, dirname(process.execPath), "/usr/local/bin", "/usr/bin", "/bin"])].filter((d) => !inside(d, "/tmp")).join(":");
};
const q = (s: string) => `"${s.replace(/[\\"]/g, "\\$&").replace(/%/g, "%%").replace(/\$/g, "$$$$")}"`;
export function timerUnits(o: { about: string; cmd: string[]; time: string; path: string; every: Every; retry: { every: string; times: number; within: string } }) {
  return {
    service: `[Unit]
Description=kaizen: ${o.about}
StartLimitIntervalSec=${o.retry.within}
StartLimitBurst=${o.retry.times}

[Service]
Type=oneshot
Environment=${q(`PATH=${o.path}`)}
ExecStart=${o.cmd.map(q).join(" ")}
Restart=on-failure
RestartSec=${o.retry.every}
Nice=10
IOSchedulingClass=idle
`,
    timer: `[Unit]
Description=kaizen: ${o.about}, on a schedule

[Timer]
OnCalendar=${EVERY[o.every].on} ${o.time}:00
Persistent=true

[Install]
WantedBy=timers.target
`,
  };
}
export function startTimer(unit: string, u: { service: string; timer: string }): string {
  mkdirSync(unitDir(), { recursive: true, mode: 0o700 });
  writeFileSync(join(unitDir(), `${unit}.service`), u.service);
  writeFileSync(join(unitDir(), `${unit}.timer`), u.timer);
  systemctl("daemon-reload");
  const r = systemctl("enable", `${unit}.timer`), s = r.ok ? systemctl("restart", `${unit}.timer`) : r;
  return s.ok ? "" : `The timer did not start: ${s.why}`;
}
export const timerRuns = (unit: string) => existsSync(join(unitDir(), `${unit}.timer`)) && systemctl("is-active", `${unit}.timer`).ok;
export function dropTimer(unit: string): boolean {
  if (!existsSync(join(unitDir(), `${unit}.timer`))) return false;
  systemctl("disable", "--now", `${unit}.timer`);
  for (const x of ["service", "timer"]) rmSync(join(unitDir(), `${unit}.${x}`), { force: true });
  systemctl("daemon-reload");
  return true;
}
