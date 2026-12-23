// The brain, driven through the real CLI entry with a scratch HOME (as knowledge.test.ts does).
import { test, expect, afterAll } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, statSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { credentialReason } from "./knowledge.ts";

const script = join(dirname(import.meta.path), "install.ts");
const roots: string[] = [];
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));
const scratch = () => {
  const root = mkdtempSync(join(tmpdir(), "kz-brain-"));
  roots.push(root);
  const home = join(root, "home");
  mkdirSync(home);
  const kz = (...a: string[]) => {
    const p = Bun.spawnSync([process.execPath, script, ...a], { cwd: root, env: { PATH: process.env.PATH ?? "", HOME: home, USERPROFILE: home, TMPDIR: root } });
    return { code: p.exitCode, out: p.stdout.toString() + p.stderr.toString() };
  };
  const save = (text: string, ...a: string[]) => { const f = join(root, "in.md"); writeFileSync(f, text); return kz("brain", "save", "--file", f, ...a); };
  return { root, home, kz, save, brain: join(home, ".kaizen", "brain") };
};
const note = (name: string, body = "Body text.", extra = "", type = "server") =>
  `---\nname: ${name}\ndescription: What ${name} says\ntype: ${type}\nupdated: 2026-12-01\n${extra}---\n\n${body}\n`;

test("a saved note is indexed, read back, and its old version kept", () => {
  const s = scratch();
  expect(s.kz("brain").out).toContain("empty");
  expect(s.save(note("app-host", "Runs on the small box.")).out).toContain("Saved: app-host");
  expect(s.save(note("app-host", "Runs on the big box.")).out).toContain("Updated: app-host");
  expect(s.kz("brain").out).toContain("app-host (server, 2026-12-01): What app-host says");
  expect(s.kz("brain", "read", "app-host").out).toContain("big box");
  const old = readdirSync(join(s.brain, ".trash"));
  expect(old.length).toBe(1);
  expect(readFileSync(join(s.brain, ".trash", old[0]), "utf8")).toContain("small box");
  if (process.platform !== "win32") expect(statSync(s.brain).mode & 0o777).toBe(0o700);
});

test("a private note is absent from load, list, export and session start", () => {
  const s = scratch();
  s.save(note("open-one"));
  s.save(note("hidden-one", "Hidden body.", "private: true\n"));
  s.kz("brain", "connect");
  const file = join(s.root, "out.md");
  s.kz("brain", "export", file);
  const seen = [s.kz("brain").out, s.kz("brain", "list").out, s.kz("brain", "export").out, readFileSync(file, "utf8"), s.kz("recall", "--session").out];
  for (const t of seen) { expect(t).toContain("open-one"); expect(t).not.toContain("hidden-one"); expect(t).not.toContain("Hidden body"); }
  expect(s.kz("brain", "read", "hidden-one").out).not.toContain("Hidden body");
  expect(s.kz("brain", "read", "hidden-one", "--private").out).toContain("Hidden body");
  // An update that forgets the flag keeps it.
  s.save(note("hidden-one", "Hidden body two."));
  expect(s.kz("brain", "list").out).not.toContain("hidden-one");
});

test("a credential is refused without being repeated; addresses and long paths are fine", () => {
  const s = scratch();
  for (const bad of ["password: hunter2222", "key sk-abcdefghijklmnop", "db at postgres://app:s3cretpw@db/x", "-----BEGIN PRIVATE KEY-----"]) {
    const r = s.save(note("bad", bad));
    expect(r.code).toBe(1);
    expect(r.out).toContain("line 8");
    for (const v of ["hunter2222", "sk-abc", "s3cretpw"]) expect(r.out).not.toContain(v);
  }
  expect(existsSync(join(s.brain, "notes", "bad.md"))).toBe(false);
  expect(s.save(note("good", "ssh app@10.20.30.40, files in /var/www/some/very/long/path/to/an/application/current")).code).toBe(0);
});

test("every common way to write a credential is refused, and ordinary words are not", () => {
  const v = "hunter2222x";
  for (const t of [`DB_PASSWORD=${v}`, `MYSQL_ROOT_PASSWORD: ${v}`, `export GITHUB_TOKEN=${v}`, `APP_SECRET=${v}`, `"password": "${v}"`, `PGPASSWORD=${v}`, `pass: ${v}`, `sshpass -p ${v} ssh x`, `the password is ${v}`, `glpat-${v}`, `Authorization: Bearer ${v}abcd`, `dbPassword = '${v}'`, `API_KEYS=${v}`, `SECRET_KEY=${v}`, `eyJhbGciOiJI.${v}.x`,
    `**Password:** ${v}`, `- **Password**: ${v}`, `__Token__: ${v}`, `| **Password** | ${v} |`, "**Password:** sunflower", "passphrase: correct horse battery staple", `APP_KEY=base64:${v}=`, "password=$ecr3tPass", `curl -u me:${v} https://x`, `mysql -u root -p${v} db`, `| password | ${v} |`, `password \`${v}\``, `DB_PASSWORD_PROD=${v}`, `secretKey: ${v}`, "the pin is 482913", `password: "two words ${v}"`, "Authorization: Basic aGk6dGhlcmU="])
    expect([t, !!credentialReason(t)]).toEqual([t, true]);
  for (const t of ["max_tokens: 12000", "compass: north-east", "DB_PASSWORD=$DB_PASSWORD", "password: <ask Ann>", "The password is in the safe", "tokenizer: cl100k_base", "Bypass: 12.30 works", "token: ***",
    "password: required", 'password = request.input("password")', "API_KEY=your-api-key-here", "password: none", "password = $request->password;", "$password = $input;", "DB_PASSWORD=env('DB_PASSWORD')", "Token: stored in the server's .env", "**Token:** expires after 30 days", "Password: kept in the safe", "**Token:** ***",
    "The API uses Bearer authentication.", "Bearer Authorization header", "RESTIC_PASSWORD_FILE=~/.config/pw", "TOKEN_URL=https://x.test/oauth2", "TOKEN_EXPIRY=3600", "OLDPWD=/x/y", "pwd: /var/www/app", "tests pass: 1335/1335", "build pass: 2026-12-20", "the token is $GITHUB_TOKEN", "the password is <your-password>", "the pin is GPIO17", 'sshpass -p "$SSHPASS" ssh x', "| Token | Type |", "docker run -p 3306:3306 mysql", "mysql -P 3306", "the token is base64-encoded", "private_key: ~/.ssh/id_x", "password_reset: enabled", "the token `GITHUB_TOKEN` is read from the keyring"])
    expect([t, credentialReason(t)]).toEqual([t, ""]);
});

test("a private note stays private when saved over, and behind a BOM or a blank line", () => {
  const s = scratch();
  s.save(note("quiet", "Hidden words.", "private: true\n"));
  s.save(note("quiet", "private: is a word here.\nHidden words."));
  mkdirSync(join(s.brain, "notes"), { recursive: true });
  writeFileSync(join(s.brain, "notes", "bom.md"), "\uFEFF" + note("bom", "Hidden words.", "private: true\n"));
  writeFileSync(join(s.brain, "notes", "gap.md"), "\n\n" + note("gap", "Hidden words.", "private: true\n"));
  for (const a of [[], ["list"], ["export"]]) {
    const out = s.kz("brain", ...a).out;
    expect(out).not.toContain("Hidden words");
    for (const n of ["quiet", "bom", "gap"]) expect(out).not.toContain(`What ${n} says`);
  }
});

test("a hand-written note is not replaced by --if-newer, and one in a folder is listed", () => {
  const s = scratch();
  mkdirSync(join(s.brain, "notes", "home"), { recursive: true });
  writeFileSync(join(s.brain, "notes", "wifi.md"), "Mine, by hand.");
  writeFileSync(join(s.brain, "notes", "home", "Boiler.md"), "Serviced in May.");
  expect(s.save(note("wifi", "Older copy."), "--if-newer").code).toBe(1);
  expect(readFileSync(join(s.brain, "notes", "wifi.md"), "utf8")).toBe("Mine, by hand.");
  expect(s.kz("brain").out).toContain("home/Boiler");
  expect(s.kz("brain", "read", "home/Boiler").out).toContain("Serviced in May.");
  // What read prints can be saved back, in its folder; a new note still gets a plain name.
  expect(s.save(s.kz("brain", "read", "home/Boiler").out.replace("in May", "in June")).code).toBe(0);
  expect(readFileSync(join(s.brain, "notes", "home", "Boiler.md"), "utf8")).toContain("Serviced in June.");
  expect(s.kz("brain").out).toContain("home/Boiler");
  for (const n of ["New Name", "home/other", "../../x", "home/../../x"]) expect(s.save(note(n)).code).toBe(1);
  expect(s.kz("brain", "remove", "../../x").code).toBe(1);
});

test.skipIf(process.platform === "win32")("a linked note is read, and stays a link when saved; a linked folder is named", () => {
  const s = scratch(), out = join(s.root, "elsewhere.md");
  mkdirSync(join(s.brain, "notes"), { recursive: true });
  writeFileSync(out, note("linked", "From afar."));
  symlinkSync(out, join(s.brain, "notes", "linked.md"));
  symlinkSync(s.root, join(s.brain, "notes", "loop"));
  expect(s.kz("brain", "read", "linked").out).toContain("From afar.");
  expect(s.kz("brain").out).toContain("loop (a linked folder)");
  s.save(note("linked", "Changed."));
  expect(readFileSync(out, "utf8")).toContain("Changed.");
});

test("--if-newer never puts an older copy over a newer one", () => {
  const s = scratch(), from = (t: string) => note("fact", t).replace(/^source: .*\n/m, "").replace("\n---\n", "\nsource: claude-memory\n---\n");
  s.save(from("Newer."), "--if-newer");
  const old = from("Older.").replace("2026-12-01", "2026-11-01");
  expect(s.save(old, "--if-newer").code).toBe(1);
  expect(s.kz("brain", "read", "fact").out).toContain("Newer.");
  expect(s.save(from("Newest.").replace("2026-12-01", "2026-12-09"), "--if-newer").code).toBe(0);
  // The user's own, and an import they changed or gave a property, are never written over, however new the other one is.
  const file = join(s.brain, "notes", "fact.md"), late = from("Claude's.").replace("2026-12-01", "2026-12-20"), was = readFileSync(file, "utf8");
  for (const mine of [was.replace("Newest.", "Newest!"), was.replace("\ntype:", "\ntags: [a]\ntype:"), note("fact", "Mine.")]) {
    writeFileSync(file, mine);
    expect(s.save(late, "--if-newer").code).toBe(1); expect(readFileSync(file, "utf8")).toBe(mine);
  }
  // Imported before there was a print: the same text again gives it one, and from then on it follows the memory.
  writeFileSync(file, was.replace(/^imported: .*\n/m, ""));
  expect(s.save(from("Newest.").replace("2026-12-01", "2026-12-09"), "--if-newer").code).toBe(0);
  expect(s.save(late, "--if-newer").code).toBe(0); expect(readFileSync(file, "utf8")).toContain("Claude's.");
});

test("a note with a broken header is named, not dropped", () => {
  const s = scratch();
  s.save(note("fine"));
  writeFileSync(join(s.brain, "notes", "torn.md"), "---\nname: torn\nprivate: true\n");
  expect(s.kz("brain").out).toContain("torn.md");
});

test("a note written by hand with no header is listed by its first line; the now page is not a note", () => {
  const s = scratch();
  mkdirSync(join(s.brain, "notes"), { recursive: true });
  writeFileSync(join(s.brain, "notes", "By hand.md"), "# Office wifi\n\nUpstairs only.");
  writeFileSync(join(s.brain, "notes", "secretish.md"), "---\nprivate: true\n---\nHidden words");
  writeFileSync(join(s.root, "now.md"), "Stopped at step 3.");
  s.kz("brain", "now", "--file", join(s.root, "now.md"));
  const out = s.kz("brain").out;
  expect(out).toContain("Stopped at step 3.");
  expect(out).toContain("By hand (reference");
  expect(out).toContain("Office wifi");
  expect(out).not.toContain("- now (");
  expect(out).not.toContain("Hidden words");
  expect(s.kz("brain", "read", "By hand").out).toContain("Upstairs only.");
  expect(s.save(note("now")).code).toBe(1);
});

test("the load stays short however many notes there are", () => {
  const s = scratch();
  mkdirSync(join(s.brain, "notes"), { recursive: true });
  for (let i = 0; i < 200; i++) writeFileSync(join(s.brain, "notes", `n${i}.md`), note(`n${i}`));
  const out = s.kz("brain").out;
  expect(out.length).toBeLessThan(6300);
  expect(out).toContain("more: kaizen brain list");
});

test("a session is told of the now page, even when it is all there is", () => {
  const s = scratch();
  mkdirSync(join(s.brain, "notes"), { recursive: true }); writeFileSync(join(s.brain, "notes", "now.md"), "Stopped at the gate.\n");
  s.kz("brain", "connect");
  const out = s.kz("recall", "--session").out;
  expect(out).toContain("kaizen brain read now"); expect(out).not.toContain("at the gate");
});

test("connect writes one marked block and disconnect leaves the user's text as it was", () => {
  const s = scratch();
  mkdirSync(join(s.home, ".codex"));
  const f = join(s.home, ".codex", "AGENTS.md"), mine = "# Mine\n\nKeep this.\n";
  writeFileSync(f, mine);
  s.save(note("one"));
  expect(s.kz("recall", "--session").out).not.toContain("one (server");
  s.kz("brain", "connect"); s.kz("brain", "connect");
  expect(readFileSync(f, "utf8").match(/<!-- kaizen:brain -->/g)?.length).toBe(1);
  expect(readFileSync(f, "utf8")).toStartWith(mine);
  expect(existsSync(join(s.home, ".gemini"))).toBe(false);
  expect(s.kz("recall", "--session").out).toContain("one (server");
  s.kz("brain", "disconnect");
  expect(readFileSync(f, "utf8")).toBe(mine);
  expect(s.kz("recall", "--session").out).not.toContain("one (server");
});
