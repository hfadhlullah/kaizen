import { useEffect, useMemo } from "react";
import { cn } from "@lib/core";
import { joinPath, useIsWorktree, type Root } from "@lib/editor";
import { EMPTY_LIST, loadDir, openFileInEditor, setListMode, toggleDir, useEditor, useRunView, type FilesList } from "@lib/run";
import { RootSwitch } from "./root-switch.tsx";
import { Icon } from "@web/ui";

type W = { dir: string; ws: string };
const row = "flex w-full items-center gap-1.5 rounded-sm py-1 pr-2 text-left hover:bg-muted";

// One folder's rows, and under an open folder its own: fetched the first time it opens, 200 entries at most (the server's cap).
function Dir({ wsk, w, list, path, depth }: { wsk: string; w: W; list: FilesList; path: string; depth: number }) {
  const entries = list.dirs[path],
    pad = { paddingLeft: 8 + depth * 14 };
  if (entries === "loading" || entries === undefined) return <p className="py-1 text-muted-foreground" style={pad}>Loading…</p>;
  if (entries === "failed") return <p className="py-1 text-danger" style={pad}>This folder could not be read.</p>;
  if (!entries.length) return <p className="py-1 text-muted-foreground" style={pad}>Empty.</p>;
  return (
    <>
      {entries.map((e) => {
        const p = joinPath(path, e.name),
          open = list.open.includes(p);
        return (
          <div key={e.name}>
            <button
              type="button"
              className={row}
              style={pad}
              aria-expanded={e.dir ? open : undefined}
              onClick={() => (e.dir ? toggleDir(wsk, w, p) : openFileInEditor(p))}
            >
              {e.dir ? <Icon name="chev" className={cn("size-3 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")} /> : <span className="size-3 shrink-0" />}
              <Icon name={e.dir ? "folder" : "doc"} className="size-(--ico) shrink-0 text-muted-foreground" />
              <span className="min-w-0 truncate">{e.name}</span>
            </button>
            {e.dir && open && <Dir wsk={wsk} w={w} list={list} path={p} depth={depth + 1} />}
          </div>
        );
      })}
      {entries.length >= 200 && <p className="py-1 text-xs text-muted-foreground" style={pad}>Only the first 200 are listed.</p>}
    </>
  );
}

// The strip's Files: this workspace's folder as a tree. A click on a file opens it in the Editor pane in use here. The
// Project | Worktree switch shows when the workspace is a git worktree; Show hidden adds dotfiles and build folders.
export function ProjectFiles() {
  const wsk = useRunView((s) => s.wsk),
    ws = useRunView((s) => s.ws),
    w = useMemo<W | null>(() => (ws ? { dir: ws.dir, ws: ws.ws } : null), [ws?.dir, ws?.ws]),
    list = useEditor((s) => (wsk ? s.lists[wsk] : undefined)) ?? EMPTY_LIST,
    isWt = useIsWorktree(w),
    root: Root = isWt ? list.root : "project";
  useEffect(() => {
    if (wsk && w && !list.dirs[""]) void loadDir(wsk, w, "");
  }, [wsk, w, list.root, list.hidden]);
  if (!wsk || !w) return null;
  return (
    <>
      <h3 className="mb-2 text-xs uppercase tracking-[.06em] text-muted-foreground">Files</h3>
      <div className="mb-2 flex items-center justify-between gap-2">
        {isWt ? <RootSwitch root={root} onPick={(r) => setListMode(wsk, w, { root: r })} /> : <span />}
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
          <input type="checkbox" checked={list.hidden} onChange={(e) => setListMode(wsk, w, { hidden: e.target.checked })} />
          Show hidden
        </label>
      </div>
      <Dir wsk={wsk} w={w} list={{ ...list, root }} path="" depth={0} />
    </>
  );
}
