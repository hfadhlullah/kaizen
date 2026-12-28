import { useEffect, useMemo, useRef, useState } from "react";
import { ask, cn } from "@lib/core";
import { joinPath, useIsWorktree, type Root } from "@lib/editor";
import {
  EMPTY_LIST,
  doFileOp,
  loadDir,
  openFileInEditor,
  setListMode,
  toggleDir,
  useEditor,
  useRunView,
  type FilesList,
} from "@lib/run";
import { RootSwitch } from "./root-switch.tsx";
import { Icon } from "@web/ui";

type W = { dir: string; ws: string };
const row = "flex w-full items-center gap-1.5 rounded-sm py-1 pr-2 text-left hover:bg-muted";
// What the inline name box is for: a new file or folder inside `dir`, or a new name for the entry `path`.
type Edit = { kind: "file" | "folder" | "rename"; dir: string; path?: string } | null;
type Ops = {
  open: (path: string) => void;
  edit: Edit;
  setEdit: (e: Edit) => void;
  commit: (name: string) => Promise<void>;
  del: (path: string, folder: boolean) => Promise<void>;
  add: (kind: "file" | "folder", dir: string) => void;
};
const parentOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");

// The inline box of a new name: Enter makes it, Escape or a click away drops it.
function NameBox({
  initial,
  pad,
  folder,
  ops,
}: {
  initial: string;
  pad: { paddingLeft: number };
  folder: boolean;
  ops: Ops;
}) {
  const ref = useRef<HTMLInputElement>(null),
    done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (go: boolean) => {
    if (done.current) return;
    done.current = true;
    const v = ref.current?.value.trim() ?? "";
    if (go && v && v !== initial) void ops.commit(v);
    else ops.setEdit(null);
  };
  return (
    <div className="flex items-center gap-1.5 py-0.5 pr-2" style={pad}>
      <span className="size-3 shrink-0" />
      <Icon name={folder ? "folder" : "doc"} className="size-(--ico) shrink-0 text-muted-foreground" />
      <input
        ref={ref}
        defaultValue={initial}
        aria-label="Name"
        spellCheck={false}
        className="h-6 min-w-0 flex-1 rounded-sm border border-[var(--accent)] bg-background px-1.5"
        onKeyDown={(e) => (e.key === "Enter" ? finish(true) : e.key === "Escape" ? finish(false) : undefined)}
        onBlur={() => finish(false)}
      />
    </div>
  );
}
const act = "grid size-5 place-items-center rounded-sm text-muted-foreground hover:bg-background hover:text-foreground";

// One folder's rows, and under an open folder its own: fetched the first time it opens, 200 entries at most (the server's cap).
function Dir({
  wsk,
  w,
  list,
  path,
  depth,
  ops,
}: {
  wsk: string;
  w: W;
  list: FilesList;
  path: string;
  depth: number;
  ops: Ops;
}) {
  const entries = list.dirs[path],
    pad = { paddingLeft: 8 + depth * 14 },
    making = ops.edit && ops.edit.kind !== "rename" && ops.edit.dir === path ? ops.edit : null;
  if (entries === "loading" || entries === undefined)
    return (
      <p className="py-1 text-muted-foreground" style={pad}>
        Loading…
      </p>
    );
  if (entries === "failed")
    return (
      <p className="py-1 text-danger" style={pad}>
        This folder could not be read.
      </p>
    );
  return (
    <>
      {making && <NameBox initial="" pad={pad} folder={making.kind === "folder"} ops={ops} />}
      {entries.map((e) => {
        const p = joinPath(path, e.name),
          open = list.open.includes(p);
        if (ops.edit?.kind === "rename" && ops.edit.path === p)
          return <NameBox key={e.name} initial={e.name} pad={pad} folder={e.dir} ops={ops} />;
        return (
          <div key={e.name}>
            <div className="group relative">
              <button
                type="button"
                className={row}
                style={pad}
                aria-expanded={e.dir ? open : undefined}
                onClick={() => (e.dir ? toggleDir(wsk, w, p) : ops.open(p))}
              >
                {e.dir ? (
                  <Icon
                    name="chev"
                    className={cn("size-3 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")}
                  />
                ) : (
                  <span className="size-3 shrink-0" />
                )}
                <Icon name={e.dir ? "folder" : "doc"} className="size-(--ico) shrink-0 text-muted-foreground" />
                <span className="min-w-0 truncate">{e.name}</span>
              </button>
              <span className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5 rounded-sm bg-muted opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                {e.dir && (
                  <>
                    <button
                      type="button"
                      aria-label={`New file in ${e.name}`}
                      title="New file"
                      className={act}
                      onClick={() => ops.add("file", p)}
                    >
                      <Icon name="plus" className="size-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`New folder in ${e.name}`}
                      title="New folder"
                      className={act}
                      onClick={() => ops.add("folder", p)}
                    >
                      <Icon name="folder" className="size-3" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  aria-label={`Rename ${e.name}`}
                  title="Rename"
                  className={act}
                  onClick={() => ops.setEdit({ kind: "rename", dir: path, path: p })}
                >
                  <Icon name="pen" className="size-3" />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${e.name}`}
                  title="Delete"
                  className={act}
                  onClick={() => void ops.del(p, e.dir)}
                >
                  <Icon name="trash" className="size-3" />
                </button>
              </span>
            </div>
            {e.dir && open && <Dir wsk={wsk} w={w} list={list} path={p} depth={depth + 1} ops={ops} />}
          </div>
        );
      })}
      {entries.length >= 200 && (
        <p className="py-1 text-xs text-muted-foreground" style={pad}>
          Only the first 200 are listed.
        </p>
      )}
    </>
  );
}

// The strip's Files: this workspace's folder as a tree. A click on a file opens it in the Editor pane in use here. The
// Project | Worktree switch shows when the workspace is a git worktree; Show hidden adds dotfiles and build folders. New
// file and New folder (here and on a folder's row), Rename and Delete work on the folder on disk: Delete asks first and
// removes a file or an empty folder only.
// `at` and `onOpen`: an Editor pane that shows the tree itself names its own workspace (it may stand in the Home window beside
// another one) and opens the file in itself.
export function ProjectFiles({
  at,
  onOpen = openFileInEditor,
}: {
  at?: { wsk: string; ws: W };
  onOpen?: (path: string) => void;
}) {
  const shownK = useRunView((s) => s.wsk),
    shownWs = useRunView((s) => s.ws),
    wsk = at?.wsk ?? shownK,
    ws = at?.ws ?? shownWs,
    w = useMemo<W | null>(() => (ws ? { dir: ws.dir, ws: ws.ws } : null), [ws?.dir, ws?.ws]),
    list = useEditor((s) => (wsk ? s.lists[wsk] : undefined)) ?? EMPTY_LIST,
    isWt = useIsWorktree(w),
    root: Root = isWt ? list.root : "project",
    [edit, setEdit] = useState<Edit>(null);
  useEffect(() => {
    if (wsk && w && !list.dirs[""]) void loadDir(wsk, w, "");
  }, [wsk, w, list.root, list.hidden]);
  if (!wsk || !w) return null;
  const ops: Ops = {
    edit,
    setEdit,
    open: onOpen,
    add: (kind, dir) => {
      if (dir && !list.open.includes(dir)) toggleDir(wsk, w, dir);
      setEdit({ kind, dir });
    },
    commit: async (name) => {
      const e = edit;
      setEdit(null);
      if (!e) return;
      if (e.kind === "rename")
        await doFileOp(wsk, w, root, { op: "rename", path: e.path!, to: joinPath(parentOf(e.path!), name) });
      else {
        const path = joinPath(e.dir, name);
        if ((await doFileOp(wsk, w, root, { op: e.kind === "file" ? "create" : "mkdir", path })) && e.kind === "file")
          onOpen(path);
      }
    },
    del: async (path, folder) => {
      const ok = await ask({
        title: `Delete ${path.slice(path.lastIndexOf("/") + 1)}?`,
        description: folder
          ? "The folder is removed if it is empty. This cannot be undone here."
          : "The file is removed from the folder. This cannot be undone here.",
        confirmLabel: "Delete",
        danger: true,
      });
      if (ok) await doFileOp(wsk, w, root, { op: "delete", path });
    },
  };
  return (
    <>
      <div className="mb-2 flex items-center gap-1">
        <h3 className="flex-1 text-xs uppercase tracking-[.06em] text-muted-foreground">Editor</h3>
        {isWt && <RootSwitch root={root} onPick={(r) => setListMode(wsk, w, { root: r })} />}
        <button
          type="button"
          aria-label="New file"
          title="New file"
          className={act}
          onClick={() => ops.add("file", "")}
        >
          <Icon name="plus" className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label="New folder"
          title="New folder"
          className={act}
          onClick={() => ops.add("folder", "")}
        >
          <Icon name="folder" className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label="Show hidden files"
          aria-pressed={list.hidden}
          title={
            list.hidden
              ? "Hide dotfiles and generated folders"
              : "Show hidden: dotfiles (.env, .github) and generated folders (node_modules, dist, build, target, vendor)"
          }
          onClick={() => setListMode(wsk, w, { hidden: !list.hidden })}
          className={cn(
            "grid size-6 shrink-0 place-items-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground",
            list.hidden && "bg-muted text-foreground",
          )}
        >
          <Icon name="eye" className="size-3.5" />
        </button>
      </div>
      <Dir wsk={wsk} w={w} list={{ ...list, root }} path="" depth={0} ops={ops} />
    </>
  );
}
