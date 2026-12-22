import { expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyToHost, frontJob, sshTarget } from "./term-ssh.ts";

test("sshTarget keeps how to reach the host and drops the session's own options", () => {
  expect(sshTarget(["ssh", "-t", "dev"])).toEqual({ opts: [], host: "dev" });
  expect(sshTarget(["/usr/bin/ssh", "-tp2222", "-i", "/k y", "-L", "80:a:80", "me@h", "-4", "tmux", "-p", "9"]))
    .toEqual({ opts: ["-p", "2222", "-i", "/k y", "-4"], host: "me@h" });
  expect(sshTarget(["ssh", "-o", "Port=9", "--", "h", "ls"])).toEqual({ opts: ["-o", "Port=9"], host: "h" });
  expect(sshTarget(["ssh", "--", "-oProxyCommand=x"])).toBeNull();
  expect(sshTarget(["ssh-agent", "-D"])).toBeNull();
  expect(sshTarget(["ssh"])).toBeNull();
});

test("frontJob finds the terminal's front job, never an ssh an agent runs under itself", () => {
  const typed = "  10  12 bash -l\n  12  12 ssh -t dev\n  90  -1 ssh other\n";
  expect(frontJob(typed, 10)).toEqual({ pid: 12, args: "ssh -t dev" });
  const agent = "  10  12 bash -l\n  12  12 claude\n  13  12 ssh dev ls\n";
  expect(frontJob(agent, 10)?.args).toBe("claude");
  expect(frontJob(typed, 99)).toBeNull();
});

// A stand-in ssh that runs the remote command here, with its own HOME and a noisy login script.
test.skipIf(process.platform === "win32")("copyToHost writes the file on the host and returns its path there", async () => {
  const d = mkdtempSync(join(tmpdir(), "kz-ssh-")), base = join(d, "local"), far = join(d, "far home");
  mkdirSync(join(base, "term-files", "u"), { recursive: true });
  mkdirSync(far);
  const file = join(base, "term-files", "u", "report (1).txt");
  writeFileSync(file, "hello");
  const ssh = join(d, "ssh");
  writeFileSync(ssh, `#!/bin/sh\necho welcome\nfor last; do :; done\nHOME="${far}" exec sh -c "$last"\n`);
  chmodSync(ssh, 0o755);
  const r = await copyToHost(file, { opts: [], host: "h" }, base, ssh);
  expect(r).toEqual({ path: join(far, ".kaizen", "term-files", "u", "report (1).txt") });
  expect(readFileSync((r as { path: string }).path, "utf8")).toBe("hello");

  writeFileSync(ssh, "#!/bin/sh\necho 'Permission denied (publickey).' >&2\nexit 255\n");
  expect(await copyToHost(file, { opts: [], host: "h" }, base, ssh)).toEqual({ error: "could not copy it to h: Permission denied (publickey)." });
  expect(await copyToHost(join(base, "a'b"), { opts: [], host: "h" }, base, ssh)).toHaveProperty("error");
});
