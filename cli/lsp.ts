// Language servers for the board's Editor. The page speaks LSP as one JSON message per WebSocket text frame; a server
// speaks it on stdin/stdout with Content-Length headers. This file is the table of servers kaizen will start (only
// these, only from PATH, never what a request names), the framing both ways, and the process's life.
import { existsSync, realpathSync } from "node:fs";
import { dirname, extname, join, sep } from "node:path";
import { killWinTree } from "./pty.ts";

export type Server = {
  id: string;
  name: string;
  exts: Record<string, string>; // file extension (with the dot) -> LSP languageId
  bins: string[]; // first one found on PATH is used
  args: string[];
  install: string; // what to run when it is missing, as shown to the person
  cmd: string[]; // the same, as the exact command the Install button runs (never anything a request names)
};

export const SERVERS: Server[] = [
  {
    id: "ts", name: "TypeScript", bins: ["typescript-language-server"], args: ["--stdio"],
    exts: { ".ts": "typescript", ".tsx": "typescriptreact", ".js": "javascript", ".jsx": "javascriptreact", ".mjs": "javascript", ".cjs": "javascript", ".mts": "typescript", ".cts": "typescript" },
    install: "npm i -g typescript-language-server typescript@5", cmd: ["npm", "i", "-g", "typescript-language-server", "typescript@5"],
  },
  { id: "py", name: "Python", bins: ["pyright-langserver", "pylsp"], args: ["--stdio"], exts: { ".py": "python" }, install: "npm i -g pyright   (or: pip install python-lsp-server)", cmd: ["npm", "i", "-g", "pyright"] },
  { id: "css", name: "CSS", bins: ["vscode-css-language-server"], args: ["--stdio"], exts: { ".css": "css", ".scss": "scss", ".less": "less" }, install: "npm i -g vscode-langservers-extracted", cmd: ["npm", "i", "-g", "vscode-langservers-extracted"] },
  { id: "html", name: "HTML", bins: ["vscode-html-language-server"], args: ["--stdio"], exts: { ".html": "html", ".htm": "html" }, install: "npm i -g vscode-langservers-extracted", cmd: ["npm", "i", "-g", "vscode-langservers-extracted"] },
  { id: "json", name: "JSON", bins: ["vscode-json-language-server"], args: ["--stdio"], exts: { ".json": "json", ".jsonc": "jsonc" }, install: "npm i -g vscode-langservers-extracted", cmd: ["npm", "i", "-g", "vscode-langservers-extracted"] },
  { id: "yaml", name: "YAML", bins: ["yaml-language-server"], args: ["--stdio"], exts: { ".yaml": "yaml", ".yml": "yaml" }, install: "npm i -g yaml-language-server", cmd: ["npm", "i", "-g", "yaml-language-server"] },
  { id: "rust", name: "Rust", bins: ["rust-analyzer"], args: [], exts: { ".rs": "rust" }, install: "rustup component add rust-analyzer", cmd: ["rustup", "component", "add", "rust-analyzer"] },
  { id: "go", name: "Go", bins: ["gopls"], args: [], exts: { ".go": "go" }, install: "go install golang.org/x/tools/gopls@latest", cmd: ["go", "install", "golang.org/x/tools/gopls@latest"] },
];

export const serverById = (id: string) => SERVERS.find((s) => s.id === id) ?? null;
export const serverFor = (path: string) => {
  const ext = extname(path).toLowerCase();
  return SERVERS.find((s) => ext in s.exts) ?? null;
};
export const languageOf = (s: Server, path: string) => s.exts[extname(path).toLowerCase()] ?? "plaintext";
/** The binary to run: the first of `bins` that is on PATH (`which` is injectable for tests). */
export const binOf = (s: Server, which: (b: string) => string | null = (b) => Bun.which(b)) => {
  for (const b of s.bins) { const p = which(b); if (p) return p; }
  return null;
};

// ---- installing -------------------------------------------------------------------------------------------------------
export type Installed = { ok: true; output: string } | { ok: false; why: string; output: string };
const installing = new Map<string, Promise<Installed>>(); // one install per server at a time: a second click joins the first
/** Runs the server's own install command (from the table, never from a request), waits up to 5 minutes, and says whether it is on PATH after. */
export function installServer(s: Server, which: (b: string) => string | null = (b) => Bun.which(b)): Promise<Installed> {
  const running = installing.get(s.id);
  if (running) return running;
  const job = (async (): Promise<Installed> => {
    const tool = s.cmd[0]!;
    if (!which(tool)) return { ok: false, why: `${tool} is not installed here, so kaizen cannot run: ${s.install}`, output: "" };
    let out = "";
    try {
      const p = Bun.spawn(s.cmd, { stdin: "ignore", stdout: "pipe", stderr: "pipe", timeout: 300_000, windowsHide: true });
      const read = async (r: ReadableStream<Uint8Array>) => { for await (const c of r) out = (out + new TextDecoder().decode(c)).slice(-2000); };
      await Promise.all([read(p.stdout as ReadableStream<Uint8Array>), read(p.stderr as ReadableStream<Uint8Array>), p.exited]);
      if (p.exitCode !== 0) return { ok: false, why: `${s.cmd.join(" ")} failed (exit ${p.exitCode})`, output: out.trim() };
    } catch (e) { return { ok: false, why: `could not run ${tool}: ${(e as Error).message}`, output: out.trim() }; }
    if (!binOf(s, which)) return { ok: false, why: `installed, but ${s.name}'s program is not on the board's PATH: restart the board`, output: out.trim() };
    return { ok: true, output: out.trim() };
  })().finally(() => installing.delete(s.id));
  installing.set(s.id, job);
  return job;
}

// ---- framing -------------------------------------------------------------------------------------------------------
const enc = new TextEncoder(), dec = new TextDecoder();
/** One message as a server wants it: a Content-Length header, a blank line, the UTF-8 body. */
export const frame = (msg: string): Uint8Array => {
  const body = enc.encode(msg);
  const head = enc.encode(`Content-Length: ${body.length}\r\n\r\n`);
  const out = new Uint8Array(head.length + body.length);
  out.set(head); out.set(body, head.length);
  return out;
};
/** Turns a byte stream (any chunking) into whole messages. A bad header drops what was buffered. */
export class Unframer {
  private buf = new Uint8Array(0);
  push(chunk: Uint8Array): string[] {
    const next = new Uint8Array(this.buf.length + chunk.length);
    next.set(this.buf); next.set(chunk, this.buf.length);
    this.buf = next;
    const out: string[] = [];
    for (;;) {
      const end = indexOfHeaderEnd(this.buf);
      if (end < 0) break;
      const m = /content-length:\s*(\d+)/i.exec(dec.decode(this.buf.subarray(0, end)));
      if (!m) { this.buf = this.buf.subarray(end + 4); continue; }
      const len = Number(m[1]), start = end + 4;
      if (this.buf.length < start + len) break;
      out.push(dec.decode(this.buf.subarray(start, start + len)));
      this.buf = this.buf.subarray(start + len);
    }
    return out;
  }
}
const indexOfHeaderEnd = (b: Uint8Array) => {
  for (let i = 0; i + 3 < b.length; i++) if (b[i] === 13 && b[i + 1] === 10 && b[i + 2] === 13 && b[i + 3] === 10) return i;
  return -1;
};

// ---- the TypeScript server's TypeScript ------------------------------------------------------------------------------
// typescript-language-server does not bundle TypeScript: it wants the project's or an explicit tsserver.path. A global
// install puts `typescript` beside it (the install hint names both), so the relay adds that path to `initialize` when the
// page did not give one. The project's own copy still wins: the server looks there first when no path is set.
export const tsserverBeside = (bin: string): string | null => {
  let at: string;
  try { at = realpathSync(bin); } catch { return null; }
  for (let d = dirname(at), i = 0; i < 6; d = dirname(d), i++) {
    const nm = d.endsWith(sep + "node_modules") ? d : join(d, "node_modules");
    const f = join(nm, "typescript", "lib", "tsserver.js");
    if (existsSync(f)) return f;
  }
  return null;
};
/** The page's first message with `tsserver.path` filled in when it is missing; any other message comes back unchanged. */
export const withTsserver = (msg: string, tsserver: string | null): string => {
  if (!tsserver || !msg.includes('"initialize"')) return msg;
  try {
    const m = JSON.parse(msg);
    if (m?.method !== "initialize") return msg;
    const io = (m.params.initializationOptions ??= {});
    io.tsserver ??= {};
    io.tsserver.path ??= tsserver;
    return JSON.stringify(m);
  } catch { return msg; }
};

// ---- process -------------------------------------------------------------------------------------------------------
export const MAX_SERVERS = 8;
let running = 0;
export const serversRunning = () => running;

export type Running = { send(msg: string): void; stop(): void; pid: number };
/** Starts `bin` in `cwd`. `onMessage` gets each server message, `onExit` fires once when the process ends. */
export function startServer(bin: string, args: string[], cwd: string, onMessage: (m: string) => void, onExit: () => void): Running | null {
  if (running >= MAX_SERVERS) return null;
  let proc: ReturnType<typeof Bun.spawn>;
  try { proc = Bun.spawn([bin, ...args], { cwd, stdin: "pipe", stdout: "pipe", stderr: "ignore", windowsHide: true }); } catch { return null; }
  running++;
  const un = new Unframer();
  let done = false;
  const finish = () => { if (done) return; done = true; running--; onExit(); };
  void (async () => {
    try { for await (const chunk of proc.stdout as ReadableStream<Uint8Array>) for (const m of un.push(chunk)) onMessage(m); } catch { /* ended */ }
  })();
  void proc.exited.then(finish, finish);
  return {
    pid: proc.pid,
    send(msg) { try { (proc.stdin as { write(b: Uint8Array): unknown; flush(): unknown }).write(frame(msg)); (proc.stdin as { flush(): unknown }).flush(); } catch { /* gone */ } },
    stop() {
      if (done) return;
      // npm installs a server as a .cmd on Windows: what runs is cmd.exe, and ending that alone leaves the server itself.
      if (process.platform === "win32") return killWinTree(proc.pid);
      try { proc.kill("SIGTERM"); } catch { /* gone */ }
      const t = setTimeout(() => { try { proc.kill("SIGKILL"); } catch { /* gone */ } }, 2000);
      void proc.exited.then(() => clearTimeout(t), () => clearTimeout(t));
    },
  };
}
