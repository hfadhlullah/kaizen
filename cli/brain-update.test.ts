// The brain's own update, with a stub claude: what it is given, what is kept of its answer, and what it can never do.
import { afterAll, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { deleteNote } from "./notes.ts";

const script = join(dirname(import.meta.path), "install.ts"), posix = process.platform !== "win32";
const roots: string[] = [];
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));
// `answers`: per folder name, what claude hands back. Its arguments and the prompt are kept in <root>/calls.
const world = (answers: Record<string, unknown>, extra = "") => {
  const root = mkdtempSync(join(tmpdir(), "kz-bup-")), home = join(root, "home"), bin = join(root, "bin"), notes = join(home, ".kaizen/brain/notes");
  roots.push(root);
  for (const d of [notes, bin, join(root, "calls"), join(root, "answers")]) mkdirSync(d, { recursive: true });
  const exe = (n: string, t: string) => { writeFileSync(join(bin, n), `#!/bin/sh\n${t}\n`); chmodSync(join(bin, n), 0o755); };
  const answer = (folder: string, a: unknown) => writeFileSync(join(root, "answers", folder), JSON.stringify([{ type: "result", is_error: false, structured_output: a }]));
  for (const [f, a] of Object.entries(answers)) answer(f, a);
  exe("claude", `n=$(basename "$PWD"); cat > "${root}/calls/$n.prompt"; printf '%s\\n' "$@" > "${root}/calls/$n.args"; ${extra}\ncat "${root}/answers/$n"`);
  exe("systemctl", `echo "$@" >> "${root}/systemctl.log"`);
  const env = { PATH: `${bin}${delimiter}${process.env.PATH}`, HOME: home, USERPROFILE: home, TMPDIR: root };
  const kz = (...a: string[]) => { const p = Bun.spawnSync([process.execPath, script, "brain", ...a], { cwd: home, env }); return { code: p.exitCode, out: p.stdout.toString() + p.stderr.toString() }; };
  const read = (n: string) => { try { return readFileSync(join(notes, n + ".md"), "utf8"); } catch { return ""; } };
  const project = (n: string) => { const p = join(root, n); mkdirSync(join(p, ".kaizen"), { recursive: true }); mkdirSync(join(home, ".claude/projects", p.replace(/[^A-Za-z0-9]/g, "-")), { recursive: true }); writeFileSync(join(home, ".kaizen/projects"), p + "\n", { flag: "a" }); return p; };
  return { root, home, notes, kz, read, project, answer, call: (n: string) => readFileSync(join(root, "calls", n), "utf8"), calls: () => readdirSync(join(root, "calls")) };
};
const memo = (name: string, body: string, updated = "2026-12-10") => ({ name, description: `About ${name}`, type: "project", updated, body });

test.skipIf(!posix)("new memories come in, from home and from projects, and the now page is refreshed", () => {
  const w = world({ home: { memory: true, notes: [memo("box", "The box is small.")], now: "# Now\n\n- **App**: tested." }, "My App": { memory: true, notes: [memo("deploy", "Run deploy.")] } });
  w.project("My App"); writeFileSync(join(w.notes, "now.md"), "# Now\n\n- **App**: building.\n");
  const r = w.kz("update");
  expect(r.code).toBe(0);
  expect(r.out).toContain("box"); expect(r.out).toContain("my-app-deploy");
  expect(w.read("box")).toContain("source: claude-memory"); expect(w.read("my-app-deploy")).toContain("Run deploy.");
  expect(w.read("now")).toContain("tested");
  expect(readdirSync(join(w.home, ".kaizen/brain/.trash")).length).toBe(1);   // the page it replaced
  expect(w.call("home.prompt")).toContain("building");
  // Not used since: the project is not read again, and nothing is reported as new.
  rmSync(join(w.root, "calls", "My App.prompt"));
  w.answer("home", { memory: true, notes: [memo("box", "The box is small.")], now: "# Now\n\n- **App**: tested." });
  expect(w.kz("update").out).toContain("Nothing new.");
  expect(w.calls()).not.toContain("My App.prompt");
}, 30_000);

test.skipIf(!posix)("what the user wrote stays, a credential is refused, and nothing is ever removed", () => {
  const w = world({ home: { memory: true, notes: [memo("mine", "Claude's older text."), memo("leak", "password: hunter2222")], now: "" } });
  writeFileSync(join(w.notes, "mine.md"), "By hand."); writeFileSync(join(w.notes, "other.md"), "Also mine."); writeFileSync(join(w.notes, "now.md"), "Page.\n");
  const r = w.kz("update");
  expect(w.read("mine")).toBe("By hand."); expect(w.read("other")).toBe("Also mine."); expect(w.read("now")).toBe("Page.\n");
  expect(existsSync(join(w.notes, "leak.md"))).toBe(false);
  expect(r.out).toContain("Left as it was"); expect(r.out).toContain("mine"); expect(r.out).not.toContain("hunter2222");
}, 30_000);

test.skipIf(!posix)("an imported note follows Claude's memory until the user changes a word of it", () => {
  const w = world({ home: { memory: true, notes: [memo("box", "Small."), memo("host", "At one.")], now: "" } });
  w.kz("update"); expect(w.read("box")).toMatch(/^imported: [0-9a-f]{16}$/m);
  writeFileSync(join(w.notes, "host.md"), w.read("host").replace("At one.", "At two, the user says."));
  writeFileSync(join(w.notes, "mine.md"), `---\nname: mine\ndescription: Do not restart\ntype: server\nupdated: 2026-12-01\nsource: user\n---\n\nNever restart it.\n`);
  w.answer("home", { memory: true, notes: [memo("box", "Big.", "2026-12-20"), memo("host", "At three.", "2026-12-20"), memo("mine", "Restart it.", "2026-12-20")], now: "" });
  const r = w.kz("update");
  expect(w.read("box")).toContain("Big."); expect(w.read("host")).toContain("At two, the user says."); expect(w.read("mine")).toContain("Never restart it.");
  expect(r.out).toContain("Updated: box."); expect(r.out).toMatch(/Left as it was: .*host.*mine/);
}, 30_000);

test.skipIf(!posix)("a note the user took out stays out, however it was removed", () => {
  const w = world({ home: { memory: true, notes: [memo("one", "1."), memo("two", "2.")], now: "" } });
  w.kz("update"); w.kz("remove", "one"); rmSync(join(w.notes, "two.md"));
  for (let i = 0; i < 2; i++) expect(w.kz("update").out).toContain("Nothing new.");
  expect(w.read("one") + w.read("two")).toBe("");
  expect(w.call("home.prompt")).toMatch(/taken out[^>]*>\n(one\ntwo|two\none)/);
}, 30_000);

test.skipIf(!posix)("a note taken out while Claude works, or in Notes before the first update, stays out", () => {
  const w = world({ home: { memory: true, notes: [memo("one", "1."), memo("two", "2.")], now: "" } }, `rm -f "$HOME/.kaizen/brain/notes/one.md"`);
  writeFileSync(join(w.notes, "one.md"), "Here first."); writeFileSync(join(w.notes, "two.md"), "2.");
  expect(deleteNote(join(w.home, ".kaizen/brain"), "two")).toBe(null);
  for (let i = 0; i < 2; i++) expect(w.kz("update").out).toContain("Nothing new.");
  expect(w.read("one") + w.read("two")).toBe("");
  // The page's button and the skill save one by one: refused as well, until the user wants it back.
  const f = join(w.root, "two"); writeFileSync(f, "---\nname: two\ndescription: d\ntype: project\nsource: claude-memory\n---\n\n2.\n");
  const no = w.kz("save", "--file", f, "--if-newer"); expect(no.code).toBe(1); expect(no.out).toContain("taken out");
  expect(w.kz("save", "--file", f).code).toBe(0); expect(w.kz("save", "--file", f, "--if-newer").out).not.toContain("taken out");
}, 30_000);

test.skipIf(!posix)("a project whose memory cannot be read is named, and asked again", () => {
  const w = world({ home: { memory: true, notes: [], now: "" }, app: { memory: false, notes: [] } }); w.project("app");
  for (let i = 0; i < 2; i++) { expect(w.kz("update").out).toContain("app: Claude's memory there could not be read"); expect(w.calls()).toContain("app.prompt"); rmSync(join(w.root, "calls", "app.prompt")); }
}, 30_000);

test.skipIf(process.platform !== "linux")("a killed update does not block the next, and one with no memory to read is a failure", () => {
  const w = world({ home: { memory: false, notes: [], now: "" } });
  writeFileSync(join(w.home, ".kaizen/brain-update.lock"), JSON.stringify({ pid: 999999, since: new Date().toISOString(), start: "x" }));
  const r = w.kz("update");
  expect(r.code).toBe(1); expect(r.out).toContain("could not be read");
}, 30_000);

test.skipIf(!posix)("a page edited while Claude works keeps the edit", () => {
  const w = world({ home: { memory: true, notes: [], now: "From Claude." } }, `echo "Edited." > "$HOME/.kaizen/brain/notes/now.md"`);
  writeFileSync(join(w.notes, "now.md"), "Before.\n");
  expect(w.kz("update").out).toContain("edited meanwhile");
  expect(w.read("now")).toBe("Edited.\n");
}, 30_000);

test.skipIf(!posix)("a Claude that fails leaves the brain alone and says why", () => {
  const w = world({}, `echo '{"is_error":true,"result":"Usage limit reached"}'; exit 1`);
  writeFileSync(join(w.notes, "now.md"), "Page.\n");
  const r = w.kz("update");
  expect(r.code).toBe(1); expect(r.out).toContain("Usage limit reached"); expect(w.read("now")).toBe("Page.\n");
  expect(existsSync(join(w.home, ".kaizen/brain-update.lock"))).toBe(false);
}, 30_000);

test.skipIf(!posix)("Claude gets no settings, no other server, and a guard that lets only memory reading through", () => {
  const w = world({ home: { memory: true, notes: [], now: "" } });
  w.kz("update");
  const args = w.call("home.args").split("\n");
  expect(args[args.indexOf("--setting-sources") + 1]).toBe(""); expect(args).toContain("--strict-mcp-config");
  expect(args[args.indexOf("--allowedTools") + 1]).toBe("mcp__memory__memory_list,mcp__memory__memory_read");
  const guard = JSON.parse(args[args.indexOf("--settings") + 1]!).hooks.PreToolUse[0], stops = new RegExp(guard.matcher);
  for (const t of ["Bash", "Read", "Write", "Edit", "Agent", "WebFetch", "mcp__memory__memory_write", "mcp__memory__memory_delete", "mcp__x__memory_read", "mcp__memory__memory_readx"]) expect([t, stops.test(t)]).toEqual([t, true]);
  for (const t of ["mcp__memory__memory_list", "mcp__memory__memory_read", "StructuredOutput", "ToolSearch"]) expect([t, stops.test(t)]).toEqual([t, false]);
  expect(Bun.spawnSync(["sh", "-c", guard.hooks[0].command], { stderr: "ignore" }).exitCode).toBe(2);
}, 30_000);

test.skipIf(process.platform !== "linux")("the schedule: off at first, any day and time, and gone when turned off", () => {
  const w = world({}), unit = join(w.home, ".config/systemd/user/kaizen-brain");
  expect(w.kz("update", "on").out).toContain("every Monday at 09:00");
  expect(w.kz("update", "on", "month", "07:30").code).toBe(0);
  expect(readFileSync(unit + ".timer", "utf8")).toContain("OnCalendar=*-*-01 07:30:00");
  expect(readFileSync(unit + ".service", "utf8")).toContain('"brain" "update"');
  w.kz("update", "off");
  expect(existsSync(unit + ".timer")).toBe(false);
  expect(JSON.parse(readFileSync(join(w.home, ".kaizen/brain-update.json"), "utf8"))).toEqual({ enabled: false, every: "month", time: "07:30" });
}, 30_000);
