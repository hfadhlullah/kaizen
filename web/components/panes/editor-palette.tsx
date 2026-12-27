import { useEffect, useMemo, useState } from "react";
import { fileLeaf, filterCommands, lineOf, parseQuery, recentPaths, type Cmd, type EdPane } from "@lib/editor";
import { openIn } from "@lib/run";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Dialog,
  DialogContent,
  DialogTitle,
  Icon,
} from "@web/ui";

type W = { dir: string; ws: string };
type Row = { key: string; title: string; sub?: string; hint?: string; run: () => void };

// The Editor's box: file names (Ctrl/Cmd+P; the open files when nothing is typed), commands (`>`, Ctrl/Cmd+Shift+P) and a line
// number (`:`, Ctrl+G). Over the pane, not the page, so it belongs to the Editor you were typing in.
export function EditorPalette({
  open,
  seed,
  onClose,
  wsk,
  id,
  w,
  pane,
  commands,
  lines,
  onLine,
  onName,
}: {
  open: boolean;
  seed: string;
  onClose: () => void;
  wsk: string;
  id: string;
  w: W;
  pane: EdPane;
  commands: Cmd[];
  lines: number;
  onLine: (line: number) => void;
  onName: (kind: "newfile" | "newfolder" | "rename", text: string) => void;
}) {
  const [q, setQ] = useState(seed),
    [sel, setSel] = useState("0"),
    [found, setFound] = useState<string[]>([]),
    mode = useMemo(() => parseQuery(q), [q]);
  useEffect(() => {
    if (open) setQ(seed);
  }, [open, seed]);
  useEffect(() => setSel("0"), [q]);
  useEffect(() => {
    if (!open || mode.kind !== "files" || !mode.text) return setFound([]);
    const ac = new AbortController(),
      t = setTimeout(() => {
        const params = new URLSearchParams({ dir: w.dir, root: pane.root, ws: w.ws, q: mode.text });
        fetch("/project-find?" + params, { signal: ac.signal })
          .then((r) => (r.ok ? r.json() : { files: [] }))
          .then((d: { files?: string[] }) => setFound(d.files ?? []))
          .catch(() => {});
      }, 120);
    return () => (clearTimeout(t), ac.abort());
  }, [open, mode.kind, mode.kind === "files" ? mode.text : "", w.dir, w.ws, pane.root]);

  const openPath = (p: string) => () => openIn(wsk, id, p);
  const rows: Row[] =
    mode.kind === "commands"
      ? filterCommands(commands, mode.text).map((c) => ({ key: c.id, title: c.title, hint: c.hint, run: c.run }))
      : mode.kind === "newfile" || mode.kind === "newfolder" || mode.kind === "rename"
        ? mode.text
          ? [
              {
                key: mode.kind,
                title:
                  mode.kind === "newfile"
                    ? `Create file ${mode.text}`
                    : mode.kind === "newfolder"
                      ? `Create folder ${mode.text}`
                      : `Rename to ${mode.text}`,
                run: () => onName(mode.kind as "newfile", mode.text),
              },
            ]
          : []
        : mode.kind === "line"
          ? (() => {
              const n = lineOf(mode.text, lines);
              return n === null
                ? []
                : [{ key: "line", title: `Go to line ${n}`, sub: `of ${lines}`, run: () => onLine(n) }];
            })()
          : (mode.text
              ? found
              : recentPaths(
                  pane.files.map((f) => f.path),
                  pane.active,
                )
            ).map((p) => ({
              key: p,
              title: fileLeaf(p),
              sub: p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : undefined,
              run: openPath(p),
            }));
  const empty =
    mode.kind === "newfile"
      ? "Type the new file's path, like src/util.ts"
      : mode.kind === "newfolder"
        ? "Type the new folder's path"
        : mode.kind === "rename"
          ? "Type the new path"
          : mode.kind === "line"
            ? "Type a line number"
            : mode.kind === "commands"
              ? "No such command"
              : mode.text
                ? "No such file"
                : "No files open: type a name";
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        aria-label="Editor"
        aria-describedby={undefined}
        className="top-[14vh] w-[min(560px,calc(100vw-32px))] translate-y-0 gap-0 overflow-hidden rounded-md p-0 shadow-md"
      >
        <DialogTitle className="sr-only">Editor</DialogTitle>
        <Command shouldFilter={false} value={sel} onValueChange={setSel} loop className="max-h-[min(480px,72vh)]">
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Icon name="search" className="size-[15px] flex-none text-muted-foreground" />
            <CommandInput
              value={q}
              onValueChange={setQ}
              placeholder="File name  ·  > commands  ·  : line  ·  + new file"
              aria-label="Editor"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              className="mb-0 h-10 min-w-0 flex-1 border-0 bg-transparent px-0 text-lg focus-visible:border-0"
            />
          </div>
          <CommandList className="max-h-none flex-1 overflow-auto p-1">
            <CommandGroup>
              {rows.map((r, n) => (
                <CommandItem
                  key={r.key}
                  value={String(n)}
                  className="h-(--btn-s) gap-2 px-2 text-base text-foreground"
                  onSelect={() => (onClose(), setTimeout(r.run, 0))}
                >
                  <span className="min-w-0 truncate">{r.title}</span>
                  {r.sub && (
                    <span className="min-w-0 flex-[0_1_auto] truncate text-sm text-muted-foreground">{r.sub}</span>
                  )}
                  {r.hint && <span className="ml-auto flex-none pl-2 text-xs text-muted-foreground">{r.hint}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
            {!rows.length && <div className="px-2 py-3.5 text-center text-sm text-muted-foreground">{empty}</div>}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
