// Pure rules for the Editor's language servers: file URIs, which path a URI names, the status chip's words.
export type LspState = "starting" | "ready" | "closed";
export type LspInfo = { id: string; name: string; found: boolean; install: string; languageId: string };

const encodePath = (p: string) =>
  p
    .split("/")
    .map((s) => encodeURIComponent(s))
    .join("/");
/** `file:///abs/root` for a folder path (POSIX or `C:\win` style). */
export const rootUri = (rootPath: string) => {
  const p = rootPath.replace(/\\/g, "/").replace(/\/+$/, "");
  return "file://" + encodePath(p.startsWith("/") ? p : "/" + p).replace(/^\/([A-Za-z])%3A/, "/$1:");
};
export const fileUri = (rootPath: string, rel: string) => rootUri(rootPath) + "/" + encodePath(rel);
/** The path under the root that a `file:` URI names, or null when it is elsewhere (a library, another project). */
export const pathOfUri = (uri: string, rootPath: string) => {
  const base = rootUri(rootPath) + "/";
  if (!uri.startsWith(base)) return null;
  try {
    return decodeURIComponent(uri.slice(base.length)) || null;
  } catch {
    return null;
  }
};
/** The socket for one server in one folder. */
export const lspUrl = (loc: { origin: string; dir: string; root: string; ws: string; server: string }) => {
  const u = new URL("/lsp", loc.origin);
  u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
  u.search = new URLSearchParams({ dir: loc.dir, root: loc.root, ws: loc.ws, server: loc.server }).toString();
  return u.href;
};
export const infoUrl = (loc: { dir: string; root: string; ws: string }, path: string) =>
  "/lsp/servers?" + new URLSearchParams({ dir: loc.dir, root: loc.root, ws: loc.ws, path }).toString();
/** What the chip beside the file tabs says, and whether it is a warning. */
export const chip = (
  info: LspInfo | null,
  state: LspState | null,
): { text: string; hint: string; warn: boolean } | null => {
  if (!info) return null;
  if (!info.found)
    return {
      text: `No ${info.name} server`,
      hint: `Install it to get errors, completion and go to definition: ${info.install}`,
      warn: true,
    };
  if (state === "ready")
    return {
      text: `${info.name} ready`,
      hint: "F12 definition · F2 rename · Shift+Alt+F format · Shift+F12 references",
      warn: false,
    };
  if (state === "closed")
    return {
      text: `${info.name} stopped · restart`,
      hint: `The ${info.name} language server ended or could not start. Click to start it again. If it keeps stopping, check that it runs here. Install: ${info.install}`,
      warn: true,
    };
  return { text: `${info.name} starting…`, hint: "Starting the language server", warn: false };
};
