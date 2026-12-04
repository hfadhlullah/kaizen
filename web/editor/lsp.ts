// Language servers in the Editor: one @codemirror/lsp-client LSPClient per server and folder (and pane), over the board's
// /lsp WebSocket. The client lives as long as a file of its pane is open; the last file closing ends the socket, which
// ends the server process on the board's side. It only wires: where the file's text and the server's path come from is
// the pane's business, and showing another file for "go to definition" is `openUri`.
import { EditorView } from "@codemirror/view";
import { LSPClient, Workspace, LSPPlugin, languageServerExtensions, formatDocument, type WorkspaceFile } from "@codemirror/lsp-client";
import { lintGutter } from "@codemirror/lint";
import type { Extension, Text } from "@codemirror/state";
import type { LspOpen, LspState } from "../lib/core/editor-handle.ts";

type OpenFile = WorkspaceFile & { view: EditorView };
type Entry = { client: LSPClient; ws: WebSocket; state: LspState; listeners: Set<(s: LspState) => void>; files: Map<string, number>; closing: number; openUri: (uri: string) => Promise<boolean | void> };
const entries = new Map<string, Entry>();

// Documentation from a server is Markdown rendered to HTML: keep only plain text structure, no scripts, handlers or links out.
const OK = new Set(["P", "PRE", "CODE", "EM", "STRONG", "UL", "OL", "LI", "BR", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "SPAN", "DIV", "HR", "A", "B", "I", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD"]);
export const clean = (html: string) => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const walk = (n: Element) => {
    for (const c of [...n.children]) {
      if (!OK.has(c.tagName)) { c.replaceWith(doc.createTextNode(c.textContent ?? "")); continue; }
      for (const a of [...c.attributes]) if (!(c.tagName === "A" && a.name === "href" && /^https?:/i.test(a.value)) && a.name !== "class") c.removeAttribute(a.name);
      if (c.tagName === "A") { c.setAttribute("target", "_blank"); c.setAttribute("rel", "noopener noreferrer"); }
      walk(c);
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
};

class Files extends Workspace {
  files: OpenFile[] = [];
  private versions: Record<string, number> = Object.create(null);
  constructor(client: LSPClient, private show: (uri: string) => Promise<boolean | void>) { super(client); }
  private next(uri: string) { return (this.versions[uri] = (this.versions[uri] ?? -1) + 1); }
  syncFiles() {
    const out: { changes: any; file: OpenFile; prevDoc: Text }[] = [];
    for (const file of this.files) {
      const plugin = LSPPlugin.get(file.view);
      if (!plugin) continue;
      const changes = plugin.unsyncedChanges;
      if (!changes.empty) {
        out.push({ changes, file, prevDoc: file.doc });
        file.doc = file.view.state.doc;
        file.version = this.next(file.uri);
        plugin.clear();
      }
    }
    return out;
  }
  openFile(uri: string, languageId: string, view: EditorView) {
    if (this.getFile(uri)) return; // one view per file in a pane
    const file: OpenFile = { uri, languageId, version: this.next(uri), doc: view.state.doc, view, getView: () => view };
    this.files.push(file);
    this.client.didOpen(file);
  }
  closeFile(uri: string) {
    const f = this.getFile(uri);
    if (f) { this.files = this.files.filter((x) => x !== f); this.client.didClose(uri); }
  }
  async displayFile(uri: string): Promise<EditorView | null> {
    const have = this.getFile(uri) as OpenFile | null;
    if (!have) {
      if ((await this.show(uri)) === false) return null; // outside the folder: nothing to show
      for (let i = 0; i < 40 && !this.getFile(uri); i++) await new Promise((r) => setTimeout(r, 100));
    }
    return ((this.getFile(uri) as OpenFile | null)?.view) ?? null;
  }
}

const set = (e: Entry, s: LspState) => { e.state = s; for (const l of e.listeners) l(s); };

const entryFor = (o: LspOpen): Entry => {
  const have = entries.get(o.key);
  if (have && have.state !== "closed") { have.openUri = o.openUri; return have; }
  const ws = new WebSocket(o.url), handlers = new Set<(m: string) => void>();
  const e: Entry = { client: null as unknown as LSPClient, ws, state: "starting", listeners: new Set(), files: new Map(), closing: 0, openUri: o.openUri };
  e.client = new LSPClient({ rootUri: o.rootUri, extensions: languageServerExtensions(), sanitizeHTML: clean, timeout: 8000, workspace: (c) => new Files(c, (uri) => e.openUri(uri)) });
  ws.onmessage = (ev) => { for (const h of handlers) h(String(ev.data)); };
  ws.onopen = () => {
    e.client.connect({ send: (m) => ws.send(m), subscribe: (h) => handlers.add(h), unsubscribe: (h) => handlers.delete(h) });
    e.client.initializing.then(() => set(e, "ready"), () => set(e, "closed"));
  };
  const gone = () => { if (e.state !== "closed") { try { e.client.disconnect(); } catch { /* already */ } set(e, "closed"); } };
  ws.onclose = gone; ws.onerror = gone;
  entries.set(o.key, e);
  return e;
};

/** The extensions a file needs to talk to its language server, and how to let go of it again. */
export const lspFor = (o: LspOpen): { ext: Extension; format(view: EditorView): boolean; release(): void } => {
  const e = entryFor(o);
  clearTimeout(e.closing);
  e.files.set(o.uri, (e.files.get(o.uri) ?? 0) + 1);
  e.listeners.add(o.onState);
  o.onState(e.state);
  return {
    ext: [e.client.plugin(o.uri, o.languageId), lintGutter()],
    format: (view) => (e.state === "ready" ? formatDocument(view) : false),
    release() {
      e.listeners.delete(o.onState);
      const n = (e.files.get(o.uri) ?? 1) - 1;
      if (n > 0) e.files.set(o.uri, n); else e.files.delete(o.uri);
      if (e.files.size === 0) {
        // the last file of the pane is gone: give a moment for a reopen, then end the server with the socket
        e.closing = window.setTimeout(() => { if (e.files.size === 0) { if (entries.get(o.key) === e) entries.delete(o.key); try { e.client.disconnect(); } catch { /* already */ } e.ws.close(); } }, 1500);
      }
    },
  };
};
