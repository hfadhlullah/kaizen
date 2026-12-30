// Records the Simple view for the landing page and the README: bun assets/hero/capture-workspace.ts
//
// Scratch project, scratch HOME, a stand-in `claude` and `tailscale` first on the board's PATH, and a dummy app on :5199.
// The chat, the task, the approval and the result go through the real board; only what the agent would have written is
// written here. Chromium is screencast over CDP into out/ws/ and ffmpeg builds site/media/{workspace,phone}.gif and
// workspace.png. `--stills` skips the videos and leaves 1600x1000 pictures in out/ws/ (sarahdigital.id uses them). Nothing touches a real project.
import { appendFileSync, chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const PORT = 7494, CDP = 9334, STILLS = process.argv.includes("--stills"), W = 1280, H = STILLS ? 800 : 764;
const here = import.meta.dir, repo = join(here, "..", ".."), media = join(repo, "site", "media");
const root = join(tmpdir(), "kaizen-ws-hero");
const proj = join(root, "northstar"), home = join(root, "home"), bin = join(root, "bin"), out = join(here, "out", "ws"), st = join(proj, ".kaizen");
rmSync(root, { recursive: true, force: true }); rmSync(out, { recursive: true, force: true });
for (const d of [join(st, "runs"), join(home, ".kaizen"), bin, out]) mkdirSync(d, { recursive: true });
const git = (d: string, ...a: string[]) => Bun.spawnSync(["git", "-c", "user.name=Kaizen", "-c", "user.email=kaizen@example.com", ...a], { cwd: d });
const others = ["storefront", "help-centre"].map((n) => join(root, n));
for (const d of [proj, ...others]) {
  mkdirSync(join(d, ".kaizen", "runs"), { recursive: true });
  writeFileSync(join(d, "README.md"), "# " + d.split("/").pop() + "\n"); writeFileSync(join(d, ".gitignore"), ".kaizen\n.agent-count\n");
  git(d, "init", "-q", "-b", "main"); git(d, "add", "."); git(d, "commit", "-qm", "start");
}
const GOAL = "Build a revenue dashboard with failed payment alerts";
// Headless it is the chat's agent; in a terminal it is the run's, which only has to be alive.
writeFileSync(join(bin, "claude"), `#!/bin/sh
case " $* " in *" -p "*) ;; *) clear; printf 'Claude Code  northstar\\n'; exec sleep 600;; esac
cat > /dev/null; sleep 1.2
printf '{"type":"system","subtype":"init","session_id":"S1"}\\n'
printf '{"type":"assistant","message":{"content":[{"type":"text","text":"This reads your billing data, so I will plan it first. Nothing changes until you approve.\\\\n\\\\n[[kaizen:task ${proj} | ${GOAL}]]"}]}}\\n'
printf '{"type":"result","subtype":"success","is_error":false,"result":"This reads your billing data, so I will plan it first. Nothing changes until you approve.\\\\n\\\\n[[kaizen:task ${proj} | ${GOAL}]]","session_id":"S1"}\\n'
`);
// The computer's real name never shows.
writeFileSync(join(bin, "tailscale"), `#!/bin/sh
echo '{"BackendState":"Running","Self":{"HostName":"desktop","DNSName":"desktop.example.ts.net.","Online":true,"OS":"linux"},"Peer":{}}'
`);
for (const f of ["claude", "tailscale"]) chmodSync(join(bin, f), 0o755);
writeFileSync(join(home, ".kaizen", "projects"), [proj, ...others].join("\n") + "\n");
writeFileSync(join(home, ".kaizen", "config.yml"), "agent:\n  default: claude\n");
const bars = [38, 44, 41, 52, 58, 55, 67, 72, 70, 81, 88, 96];
const kpi = (l: string, v: string, d: string, c: string) => `<div class="k"><small>${l}</small><b>${v}</b><i style="color:${c}">${d}</i></div>`;
const alert = (w: string, a: string, t: string) => `<li><span>${w}</span><b>${a}</b><small>${t}</small></li>`;
const app = `<!doctype html><title>Northstar</title><style>*{box-sizing:border-box}body{margin:0;font:14px system-ui;background:#0b1020;color:#e8ecf6}main{padding:22px 26px;display:grid;gap:14px}header{display:flex;justify-content:space-between;align-items:center}h1{font-size:21px;margin:0}header span{color:#8d99b5}.ks{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}.k,.c{background:#141b31;border-radius:14px;padding:15px}.k small,.c h2{color:#8d99b5;font-size:12px;font-weight:500;margin:0}.k b{display:block;font-size:25px;margin:6px 0 2px}.k i{font-style:normal;font-size:12px}.r{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}.bars{display:flex;align-items:flex-end;gap:7px;height:170px;margin-top:14px}.bars u{flex:1;border-radius:5px 5px 0 0;background:linear-gradient(#6d8bff,#3b4fd0)}ul{list-style:none;margin:10px 0 0;padding:0}li{display:grid;grid-template-columns:1fr auto;padding:9px 0;border-top:1px solid #232c47}li small{color:#8d99b5}li b{color:#ff7b72}</style><main><header><h1>Northstar Revenue</h1><span>Oct 2026</span></header><section class="ks">${kpi("MRR", "$284,120", "+12.4%", "#5fd28a")}${kpi("Net churn", "1.8%", "-0.3 pts", "#5fd28a")}${kpi("Active accounts", "1,942", "+86", "#5fd28a")}${kpi("Failed payments", "$6,430", "7 open", "#ff7b72")}</section><section class="r"><div class="c"><h2>Revenue, last 12 months</h2><div class="bars">${bars.map((b) => `<u style="height:${b}%"></u>`).join("")}</div></div><div class="c"><h2>Failed payment alerts</h2><ul>${alert("Globex Corp", "$2,115", "Card expired · 4 min ago")}${alert("Initech", "$1,240", "Bank declined · 31 min ago")}${alert("Umbrella Ltd", "$860", "Bank timeout · 2 h ago")}</ul></div></section></main>`;
const site = Bun.serve({ port: 5199, fetch: () => new Response(app, { headers: { "content-type": "text/html; charset=utf-8" } }) });
const env = { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}` };
const srv = Bun.spawn(["bun", join(repo, "cli", "install.ts"), "web", "--port", String(PORT), "--no-open"], { cwd: proj, env, stdout: "ignore", stderr: Bun.file(join(root, "web.log")) });
const exe = Bun.which("chromium") ?? [...new Bun.Glob("chromium-*/chrome-linux64/chrome").scanSync({ cwd: join(process.env.HOME!, ".cache", "ms-playwright"), absolute: true })].sort().at(-1)!;
const chrome = Bun.spawn([exe, "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${CDP}`, `--window-size=${W},${H}`, `--user-data-dir=${join(root, "chrome")}`, "about:blank"], { stdout: "ignore", stderr: "ignore" });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let ws!: WebSocket, seq = 0;
const waiting = new Map<number, (v: any) => void>();
const cdp = (method: string, params = {}) => new Promise<any>((r) => { waiting.set(++seq, r); ws.send(JSON.stringify({ id: seq, method, params })); });
const js = async (expr: string) => (await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
const find = (t: string, sel: string) => `[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => e.offsetParent && ((e.getAttribute("aria-label") || "") + " " + e.textContent).includes(${JSON.stringify(t)})).pop()`;
// Drawn in the page so the screencast carries it. The phone take is taps only.
let phone = false;
const cursor = () => js(`(() => { if (document.getElementById("kz-cur")) return; const c = document.createElement("div"); c.id = "kz-cur"; c.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transition:transform .55s cubic-bezier(.22,.8,.3,1);transform:translate(640px,420px)"; c.innerHTML = '<svg width="20" height="20" viewBox="0 0 20 20"><path d="M3 2l5.5 14 2.1-5.4L16 8.4z" fill="#fff" stroke="#000" stroke-width="1.2" stroke-linejoin="round"/></svg>'; document.body.append(c); })()`);
const click = async (t: string, sel = "button,a,[role=tab],textarea") => {
  let r: any;
  for (let i = 0; i < 40 && !r; i++) { r = await js(`(() => { const e = ${find(t, sel)}; if (!e || e.disabled) return null; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return { x: r.x + Math.min(r.width / 2, 120), y: r.y + r.height / 2 }; })()`); if (!r) await sleep(150); }
  if (!r) { await shot("fail"); throw new Error("no element: " + t); }
  if (!phone) { await js(`document.getElementById("kz-cur").style.transform = "translate(${r.x}px,${r.y}px)"`); await sleep(700); }
  for (const e of ["mouseMoved", "mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type: e, x: r.x, y: r.y, button: "left", buttons: e === "mousePressed" ? 1 : 0, clickCount: 1 });
  await sleep(500);
};
const type = async (text: string) => { for (const ch of text) { await cdp("Input.insertText", { text: ch }); await sleep(32); } await sleep(450); };
async function shot(name: string) { const { result } = await cdp("Page.captureScreenshot", { format: "png" }); await Bun.write(join(out, name + ".png"), Buffer.from(result.data, "base64")); }

// ---- the agent's side: the same events a real one sends (`kaizen task event`)
process.env.HOME = home;
const { taskEvent } = await import("../../cli/task-service.ts"), { listTasks } = await import("../../cli/tasks.ts"), { setRunState } = await import("../../cli/state.ts");
const task = () => listTasks(st)[0]!, dirOf = () => join(st, "runs", task().activeRun!);
const event = (e: object) => taskEvent(st, task().id, task().activeRun!, e, crypto.randomUUID());
const until = async (what: string, f: () => unknown) => { for (let i = 0; i < 80; i++) { try { if (f()) return; } catch {} await sleep(150); } await shot("fail"); throw new Error("never came: " + what); };
const launched = () => until("a launch", () => task().launch?.phase !== "acknowledged" && task().launch?.pty);
const ack = () => { event({ type: "ack", launchId: task().launch!.id }); const ids = task().launch!.inputIds ?? []; if (ids.length) event({ type: "receipt", inputIds: ids }); };
const PLAN = `# Plan: revenue dashboard

Finance sees revenue and failed payments live, and every number agrees with billing.

## Work list
- Revenue chart from billing events
- MRR, churn and failed payment cards
- Alerts for failed payments above $500
- Tests against sample invoices
`;
const STEPS = ["Revenue chart from billing events", "MRR, churn and failed payment cards", "Alerts for failed payments above $500", "Tests against sample invoices"];
const plan = async () => { writeFileSync(join(dirOf(), "01-plan.md"), PLAN); event({ type: "proposal", text: "Finance sees revenue and failed payments live.", details: PLAN }); };
const progress = (n: number) => writeFileSync(join(dirOf(), "progress.md"), STEPS.map((s, i) => `- ${i < n ? "done" : i === n ? "doing" : "todo"}: ${s}`).join("\n") + "\n");
const doing = (text: string) => { mkdirSync(join(st, "activity"), { recursive: true }); appendFileSync(join(st, "activity", "hero.jsonl"), JSON.stringify({ t: Date.now(), tool: "Edit", text }) + "\n"); };

const frames: { f: string; t: number }[] = [];
let t0 = 0, dir = out, cut = 0;
// An approval waits five seconds for Undo: the countdown shows for a moment, then the clip goes on to when it was sent.
const sent = async () => { await sleep(1300); cut = Date.now(); await until("the approval", () => !task().pendingDecision && task().status !== "ready"); t0 += Date.now() - cut; cut = 0; };
const flush = () => writeFileSync(join(dir, "frames.json"), JSON.stringify(frames));
try {
  for (let i = 0; i < 40 && !ws; i++) { await sleep(250); try { const t = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json() as any[]; const p = t.find((x) => x.type === "page"); if (p) ws = new WebSocket(p.webSocketDebuggerUrl); } catch {} }
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.method === "Page.screencastFrame") {
      const f = `${String(frames.length).padStart(5, "0")}.jpg`; if (!cut) frames.push({ f, t: Date.now() - t0 });
      Bun.write(join(dir, f), Buffer.from(m.params.data, "base64")); cdp("Page.screencastFrameAck", { sessionId: m.params.sessionId }); return;
    }
    waiting.get(m.id)?.(m); waiting.delete(m.id);
  };
  await cdp("Runtime.enable"); await cdp("Page.enable");
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("kz-ui","simple");localStorage.setItem("kz-theme","dark")` });
  await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1.25, mobile: false });
  for (let i = 0; i < 40; i++) { try { await fetch(`http://localhost:${PORT}/state`); break; } catch { await sleep(250); } }
  await cdp("Page.navigate", { url: `http://localhost:${PORT}/` }); await sleep(2500);
  await js(`${find("northstar", "[role=navigation] button")}?.click()`); await sleep(900);
  t0 = Date.now();
  if (!STILLS) await cdp("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: W * 1.25, maxHeight: H * 1.25 });
  await cursor(); await sleep(900);
  await click("Message kaizen", "textarea"); await type(GOAL); await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await until("the task", () => task()); await sleep(1500); await shot("1-asked");
  await click("Start", "article button"); await launched(); ack(); await sleep(1600);
  await plan();
  await sleep(2600); await shot("2-plan");
  await click("Approve plan"); await sent(); await launched(); ack();
  const bad = setRunState(st, task().activeRun!, ["stage=build", "session=hero"]); if (bad) throw new Error(bad);
  event({ type: "work", text: "Starting with the revenue chart." }); progress(0); doing("Editing app/dashboard/revenue-chart.tsx"); await sleep(900);
  await click(GOAL, "article button"); await sleep(1500); await shot("3-building");
  progress(1); doing("Editing app/dashboard/cards.tsx"); await sleep(1700);
  progress(3); doing("Running: bun test"); await sleep(1700);
  progress(4); doing("Tests: 48 pass, 0 fail");
  writeFileSync(join(dirOf(), "03-impl.md"), "# Implementation\n\nThe dashboard shows revenue, churn and failed payments, and alerts on every failed payment above $500.\n\n## Preview\n\nOpen http://localhost:5199/ to see the dashboard.\n\n### How to test\n1. Open the dashboard: revenue and alerts agree with billing.\n");
  writeFileSync(join(dirOf(), "04-review.md"), "# Review\n\nA second agent checked it against the plan. Totals agree with billing, alerts only above $500, 48 tests pass.\n\n## Findings\n\nNo findings.\n");
  setRunState(st, task().activeRun!, ["stage=review", "awaiting=approvals.review"]);
  event({ type: "result", title: "Revenue dashboard", summary: "The dashboard shows revenue, churn and failed payments, and alerts on every failed payment above $500.", artifacts: [{ url: "http://localhost:5199/", name: "Dashboard" }], checks: ["48 tests pass", "Totals agree with billing"], settleMs: 0 });
  await click("Review", "aside button, section button, button"); await sleep(2200); await shot("4-review");
  await click("All tasks"); await sleep(1800); await shot("4-result");
  await click("Open", "article button"); await sleep(3600); await shot("5-app");
  await click("northstar", "[role=navigation] button"); await sleep(1500);
  await click("Approve result"); await sent(); await sleep(2600); await shot("6-done");

  // The same story on a phone, from an empty board: ask, start, approve.
  await cdp("Page.stopScreencast"); flush();
  frames.length = 0; dir = join(out, "phone"); mkdirSync(dir, { recursive: true }); phone = true;
  for (const d of [join(st, "tasks"), join(st, "runs"), join(st, "activity"), join(home, ".kaizen", "chats")]) rmSync(d, { recursive: true, force: true });
  mkdirSync(join(st, "runs"), { recursive: true });
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 800, deviceScaleFactor: 2, mobile: true });
  await js(`localStorage.removeItem("kz-simple"),localStorage.removeItem("kz-simple-chat")`);
  await cdp("Page.navigate", { url: `http://localhost:${PORT}/` }); await sleep(2800);
  t0 = Date.now();
  if (!STILLS) await cdp("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 780, maxHeight: 1600 });
  await sleep(700);
  await click("Message kaizen", "textarea"); await type(GOAL); await click("Send", "button");
  await until("the task", () => task()); await sleep(1800); await shot("p1");
  await js(`document.activeElement?.blur()`);
  await click("Start", "article button"); await launched(); ack(); await sleep(1200);
  await plan(); await sleep(1800); await shot("p2");
  await click("Open", "article button"); await sleep(2200); await shot("p3");
  await click("Approve plan"); await sent(); await launched(); ack();
  setRunState(st, task().activeRun!, ["stage=build", "session=hero"]); event({ type: "work", text: "Starting with the revenue chart." }); progress(0);
  await sleep(2600); await shot("p4");
} finally {
  await cdp("Page.stopScreencast").catch(() => {}); flush();
  ws?.close(); chrome.kill(); srv.kill(); site.stop(true);
}
if (!STILLS) {
  // Frames come whenever the page repaints: take the newest one at each 1/12 s, and hold the last for 2 s before the loop.
  const FPS = 12;
  const gif = async (from: string, to: string, size: string) => {
    const all: { f: string; t: number }[] = await Bun.file(join(from, "frames.json")).json(), start = all[0]!.t, end = all.at(-1)!.t + 2000, picked: Uint8Array[] = [];
    for (let t = start, i = 0; t <= end; t += 1000 / FPS) { while (all[i + 1] && all[i + 1]!.t <= t) i++; picked.push(await Bun.file(join(from, all[i]!.f)).bytes()); }
    // One palette for the whole clip, no dither: the board is flat colour.
    // A frame of another size would start the clip over, so all are brought to one size first.
    const run = (stdin: Buffer | Uint8Array | null, ...a: string[]) => { const r = Bun.spawnSync(["ffmpeg", "-y", "-loglevel", "error", ...a], { stdin: stdin ?? "ignore", stderr: "inherit" }); if (r.exitCode) throw new Error("ffmpeg: " + to); };
    const flat = join(from, "flat.mkv");
    run(Buffer.concat(picked), "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-", "-vf", `scale=${size}:flags=lanczos,setsar=1,format=gbrp`, "-c:v", "ffv1", flat);
    // Status dots and the agent's mark are a few pixels each and would lose their colour: the palette also reads a page of swatches.
    const tones = ["4ade80", "2f8f55", "facc15", "a8841c", "d97757", "8a4d3a", "ff7b72", "8f4642"], swatches = `color=c=black:s=640x360:r=${FPS}:d=5,` + tones.map((c, i) => `drawbox=x=iw*${i}/8:y=0:w=iw/8:h=ih:color=0x${c}:t=fill`).join(",") + `,format=gbrp,scale=${size},setsar=1`;
    run(null, "-i", flat, "-f", "lavfi", "-i", swatches, "-filter_complex", "[0:v]split[a][b];[a][1:v]concat=n=2[c];[c]palettegen=max_colors=200:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", join(media, to));
  };
  await Promise.all([gif(out, "workspace.gif", "1100:657"), gif(join(out, "phone"), "phone.gif", "360:738")]);
  Bun.spawnSync(["ffmpeg", "-y", "-loglevel", "error", "-i", join(out, "4-review.png"), "-vf", "scale=1440:860:flags=lanczos", join(media, "workspace.png")]);
}
process.exit(0);
