import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ask, cn, toast, usePhone, type EditorHandle, type MergeHandle } from "@lib/core";
import {
  EMPTY_PANE,
  chip,
  editorLoad,
  type Cmd,
  fileLeaf,
  fileUri,
  isCrlf,
  lspUrl,
  pathOfUri,
  rootUri,
  shouldAskTell,
  useIsWorktree,
  type EdFile,
  type Root,
} from "@lib/editor";
import {
  closeIn,
  compareFile,
  doFileOp,
  installLsp,
  fetchLsp,
  gotoAt,
  loadFile,
  lspKey,
  noteUsed,
  openIn,
  paneKey,
  paneOf,
  patchIn,
  recheck,
  restartLsp,
  saveFile,
  savers,
  setLsp,
  setPref,
  setRoot,
  showFile,
  takeGoto,
  usePrefs,
  tellAgent,
  tellDone,
  typed,
  useEditor,
  useRunView,
} from "@lib/run";
import { Button, Icon } from "@web/ui";
import { IconButton } from "@components/shared";
import { EditorKeys } from "./editor-keys.tsx";
import { EditorPalette } from "./editor-palette.tsx";
import { EditorSearch } from "./editor-search.tsx";
import { ProjectFiles } from "./project-files.tsx";
import { RootSwitch } from "./root-switch.tsx";

type W = { dir: string; ws: string };
const engines = new Map<string, () => EditorHandle | null>(); // per open file: its view, for Format and Go to line
const bar = "flex shrink-0 items-center gap-2 border-b border-border bg-card px-3 py-1.5 text-sm";

// One open file: the CodeMirror view (dist/editor.js, mounted once in a div React never draws into and kept while the file
// is open, hidden when another tab shows, so its cursor and undo history stay), or, while a save clashed with the disk,
// the side-by-side diff in its place. Unsaved text is kept in the store as `draft` when the view goes away.
function FileView({ wsk, id, w, file, active }: { wsk: string; id: string; w: W; file: EdFile; active: boolean }) {
  const host = useRef<HTMLDivElement>(null),
    mergeHost = useRef<HTMLDivElement>(null),
    eng = useRef<EditorHandle | null>(null),
    mv = useRef<MergeHandle | null>(null),
    [failed, setFailed] = useState(false),
    conflict = file.conflict,
    // how often the person pressed Restart for this file's language server: a new count makes the view and its server again
    restarts = useEditor((s) => {
      const l = s.lsp[lspKey(wsk, id, paneOf(wsk, id).root, file.path)];
      return l?.info ? (s.restarts[paneKey(wsk, id) + "|" + paneOf(wsk, id).root + "|" + l.info.id] ?? 0) : 0;
    }),
    now = () => paneOf(wsk, id).files.find((f) => f.path === file.path);

  const save = async () => {
    const h = eng.current,
      cur = now();
    if (!h || !cur?.dirty) return;
    const text = h.text();
    patchIn(wsk, id, file.path, { draft: text }); // a clash shows this as "Yours"
    if ((await saveFile(wsk, id, w, file.path, text)) === "conflict")
      toast("This file changed on disk. Compare the two versions.");
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const key = paneKey(wsk, id) + "|" + file.path;
    savers.set(key, () => void saveRef.current());
    return () => void savers.delete(key);
  }, [wsk, id, file.path]);

  useEffect(() => {
    if (file.status !== "ready" || conflict) return;
    let gone = false,
      h: EditorHandle | null = null;
    const root = paneOf(wsk, id).root,
      lk = lspKey(wsk, id, root, file.path);
    Promise.all([editorLoad(), fetchLsp(w, root, file.path)]).then(
      ([ed, srv]) => {
        const cur = now();
        if (gone || !cur) return;
        setLsp(lk, { info: srv.info, rootPath: srv.rootPath });
        const info = srv.info?.found ? srv.info : null;
        h = ed.open(host.current!, {
          lsp: info
            ? {
                key: paneKey(wsk, id) + "|" + root + "|" + info.id,
                url: lspUrl({ origin: location.origin, dir: w.dir, root, ws: w.ws, server: info.id }),
                rootUri: rootUri(srv.rootPath),
                uri: fileUri(srv.rootPath, file.path),
                languageId: info.languageId,
                openUri: async (uri) => {
                  const rel = pathOfUri(uri, srv.rootPath);
                  if (!rel) return false;
                  openIn(wsk, id, rel);
                },
                onState: (state) => setLsp(lk, { state }),
              }
            : undefined,
          text: cur.draft ?? cur.text,
          name: file.path,
          crlf: cur.crlf,
          onChange: () => {
            typed(wsk, id);
            // Unsaved means different from what was saved: typing a letter and deleting it again is clean.
            const c = now(),
              same = !!c && !!eng.current && eng.current.text() === c.text;
            if (c && c.dirty === same)
              patchIn(wsk, id, file.path, same ? { dirty: false, draft: undefined } : { dirty: true });
          },
          onSave: () => void saveRef.current(),
          vim: usePrefs.getState().vim,
          minimap: usePrefs.getState().minimap,
        });
        eng.current = h;
        applyGoto();
      },
      () => setFailed(true),
    );
    return () => {
      gone = true;
      if (!h) return;
      if (now()?.dirty) patchIn(wsk, id, file.path, { draft: h.text() });
      h.destroy();
      eng.current = null;
    };
  }, [file.status, !!conflict, restarts]);
  useEffect(() => {
    const key = paneKey(wsk, id) + "|" + file.path;
    engines.set(key, () => eng.current);
    return () => void engines.delete(key);
  }, [wsk, id, file.path]);

  // Vim keys and the minimap follow the person's choice live.
  const vimOn = usePrefs((s) => s.vim),
    miniOn = usePrefs((s) => s.minimap);
  useEffect(() => eng.current?.setVim(vimOn), [vimOn]);
  useEffect(() => eng.current?.setMinimap(miniOn), [miniOn]);
  // A search result or Go to line asked for the cursor to go to a line of this file.
  const req = useEditor((s) => s.gotoReq[paneKey(wsk, id)]);
  const applyGoto = () => {
    const r = eng.current && takeGoto(paneKey(wsk, id), file.path);
    if (r) eng.current!.goto(r.line, r.col);
  };
  useEffect(applyGoto, [req]);

  // The disk moved on while the file was clean (the pane re-read it): the view follows.
  useEffect(() => {
    const h = eng.current;
    if (h && !file.dirty && h.text() !== file.text) h.setText(file.text);
  }, [file.text, file.dirty]);

  useEffect(() => {
    if (!conflict || conflict.theirs === null) return;
    let gone = false;
    editorLoad().then(
      (ed) => {
        if (gone) return;
        mv.current = ed.merge(mergeHost.current!, {
          mine: file.draft ?? file.text,
          theirs: conflict.theirs!,
          name: file.path,
          crlf: file.crlf,
        });
      },
      () => setFailed(true),
    );
    return () => {
      gone = true;
      mv.current?.destroy();
      mv.current = null;
    };
  }, [conflict?.hash]);

  const keepMine = async () => {
    const text = mv.current?.mine() ?? file.draft ?? file.text;
    patchIn(wsk, id, file.path, { draft: text });
    await saveFile(wsk, id, w, file.path, text, conflict!.hash);
  };
  const takeTheirs = () =>
    patchIn(wsk, id, file.path, {
      text: conflict!.theirs!,
      hash: conflict!.hash,
      crlf: isCrlf(conflict!.theirs!),
      dirty: false,
      draft: undefined,
      conflict: undefined,
      changed: false,
    });
  const cancel = () =>
    patchIn(wsk, id, file.path, { draft: mv.current?.mine() ?? file.draft, conflict: undefined, changed: true });

  return (
    <div className={cn("absolute inset-0 flex flex-col", !active && "hidden")}>
      {file.status === "loading" && <p className="p-4 text-muted-foreground">Loading…</p>}
      {file.status === "error" && <p className="p-4 text-danger">{file.error}</p>}
      {failed && <p className="p-4 text-danger">The editor could not load.</p>}
      {file.changed && !conflict && (
        <div className={bar}>
          <span className="min-w-0 flex-1 truncate">This file changed on disk since you opened it.</span>
          <Button
            size="sm"
            onClick={() => void compareFile(wsk, id, w, file.path, eng.current?.text() ?? file.draft ?? file.text)}
          >
            Compare
          </Button>
        </div>
      )}
      {conflict && (
        <div className={bar}>
          <span className="min-w-0 flex-1">
            {conflict.theirs === null
              ? "This file changed on disk and its new version cannot be shown here."
              : "This file changed on disk. Left is what is on disk, right is yours (you can edit it). Click a fold to open it."}
          </span>
          <Button size="sm" variant="primary" onClick={() => void keepMine()}>
            Keep mine
          </Button>
          <Button size="sm" disabled={conflict.theirs === null} onClick={takeTheirs}>
            Take theirs
          </Button>
          <Button size="sm" variant="ghost" onClick={cancel}>
            Cancel
          </Button>
        </div>
      )}
      {conflict && conflict.theirs !== null && (
        <div className="grid shrink-0 grid-cols-2 border-b border-border text-xs text-muted-foreground">
          <span className="px-3 py-1">On disk</span>
          <span className="border-l border-border px-3 py-1">Yours</span>
        </div>
      )}
      <div
        ref={mergeHost}
        className={cn("min-h-0 flex-1 overflow-auto", !(conflict && conflict.theirs !== null) && "hidden")}
      />
      <div ref={host} className={cn("min-h-0 flex-1", (!!conflict || file.status !== "ready") && "hidden")} />
    </div>
  );
}

// The Editor pane: tabs for the open files, the folder switch (project or this workspace's worktree) and Save, then the
// shown file. It opens every text file of the folder; the server refuses binary, non-UTF-8 and over-2-MB files.
const tool =
  "grid size-6 shrink-0 place-items-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground";

export function EditorPane({
  id,
  wsk,
  ws,
  live,
  shown,
}: {
  id: string;
  wsk: string;
  ws: W | null;
  live: boolean;
  shown: boolean;
}) {
  const k = paneKey(wsk, id);
  useLayoutEffect(() => void paneOf(wsk, id), [wsk, id]);
  const pane = useEditor((s) => s.panes[k]) ?? EMPTY_PANE,
    w = useMemo<W | null>(() => (ws ? { dir: ws.dir, ws: ws.ws } : null), [ws?.dir, ws?.ws]),
    isWt = useIsWorktree(w),
    active = pane.files.find((f) => f.path === pane.active),
    dirty = pane.files.some((f) => f.dirty),
    inflight = useRef(new Set<string>());

  useEffect(() => {
    if (!w) return;
    for (const f of pane.files) {
      const key = pane.root + "|" + f.path;
      if (f.status !== "loading" || inflight.current.has(key)) continue;
      inflight.current.add(key);
      void loadFile(wsk, id, w, f.path).finally(() => inflight.current.delete(key));
    }
  }, [pane.files, pane.root, w]);

  // The disk is read again when the pane comes into view and when the window gets focus back.
  useEffect(() => {
    if (!shown || !w) return;
    const go = () => void recheck(wsk, id, w);
    go();
    window.addEventListener("focus", go);
    return () => window.removeEventListener("focus", go);
  }, [shown, wsk, id, w]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => (e.preventDefault(), (e.returnValue = ""));
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const close = async (f: EdFile) => {
    if (
      f.dirty &&
      !(await ask({
        title: `Discard changes to ${fileLeaf(f.path)}?`,
        description: "It has changes you have not saved.",
        confirmLabel: "Discard",
        danger: true,
      }))
    )
      return;
    closeIn(wsk, id, f.path);
  };
  const pickRoot = async (root: Root) => {
    if (
      dirty &&
      !(await ask({
        title: "Switch folder and close these files?",
        description: "Some files have changes you have not saved.",
        confirmLabel: "Switch and discard",
        danger: true,
      }))
    )
      return;
    setRoot(wsk, id, root);
  };
  const saveActive = () => active && savers.get(k + "|" + active.path)?.();
  const lf = useEditor((s) => (active ? s.lsp[lspKey(wsk, id, pane.root, active.path)] : undefined)),
    status = chip(lf?.info ?? null, lf?.state ?? null),
    canFormat = !!lf?.info?.found && lf.state === "ready";
  const installing = useEditor(
    (s) => !!lf?.info && !!s.installing[paneKey(wsk, id) + "|" + pane.root + "|" + lf.info.id],
  );
  const installNow = async () => {
    if (!w || !lf?.info) return;
    const info = lf.info;
    if (
      !(await ask({
        title: `Install the ${info.name} language server?`,
        description: `Kaizen will run this on your computer:\n${info.install}`,
        confirmLabel: "Install",
      }))
    )
      return;
    void installLsp(wsk, id, w, pane.root, info.id);
  };
  const [box, setBox] = useState({ open: false, seed: "" }),
    [search, setSearch] = useState<{ open: boolean; seed: string }>({ open: false, seed: "" }),
    vim = usePrefs((s) => s.vim),
    minimap = usePrefs((s) => s.minimap),
    phone = usePhone(),
    engine = () => (active ? (engines.get(k + "|" + active.path)?.() ?? null) : null);
  // Ctrl/Cmd+P files, +Shift+P commands, +G a line, +Shift+F the project: caught before the view sees them (the browser would print).
  const onKeys = (e: React.KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase(),
      take = () => (e.preventDefault(), e.stopPropagation());
    if (key === "p") (take(), setBox({ open: true, seed: e.shiftKey ? ">" : "" }));
    else if (key === "g" && !e.shiftKey && active) (take(), setBox({ open: true, seed: ":" }));
    else if (key === "f" && e.shiftKey) {
      take();
      const sel = window.getSelection()?.toString().split("\n")[0] ?? "";
      setSearch({ open: true, seed: sel.length > 0 && sel.length < 100 ? sel : "" });
    }
  };
  const commands: Cmd[] = [
    {
      id: "save",
      title: "Save",
      hint: "Ctrl+S",
      when: !!active?.dirty && !active.conflict,
      run: () => void saveActive(),
    },
    {
      id: "format",
      title: "Format file",
      hint: "Shift+Alt+F",
      when: canFormat,
      run: () => !engine()?.format() && toast("The server did not format this file"),
    },
    { id: "line", title: "Go to line…", hint: "Ctrl+G", when: !!active, run: () => setBox({ open: true, seed: ":" }) },
    { id: "findfile", title: "Find in file", hint: "Ctrl+F", when: !!active, run: () => engine()?.find() },
    { id: "find", title: "Search in project", hint: "Ctrl+Shift+F", run: () => setSearch({ open: true, seed: "" }) },
    {
      id: "reload",
      title: "Reload from disk",
      when: !!active && !active.dirty,
      run: () => w && void recheck(wsk, id, w),
    },
    { id: "close", title: "Close file", when: !!active, run: () => active && void close(active) },
    {
      id: "new",
      title: "New file…",
      hint: "+",
      run: () =>
        setBox({
          open: true,
          seed: "+" + (active?.path.includes("/") ? active.path.slice(0, active.path.lastIndexOf("/") + 1) : ""),
        }),
    },
    { id: "newdir", title: "New folder…", hint: "++", run: () => setBox({ open: true, seed: "++" }) },
    {
      id: "rename",
      title: "Rename file…",
      hint: "=",
      when: !!active,
      run: () => active && setBox({ open: true, seed: "=" + active.path }),
    },
    {
      id: "delete",
      title: "Delete file",
      when: !!active,
      run: async () => {
        if (!active || !w) return;
        if (
          !(await ask({
            title: `Delete ${fileLeaf(active.path)}?`,
            description: "The file is removed from the folder. This cannot be undone here.",
            confirmLabel: "Delete",
            danger: true,
          }))
        )
          return;
        await doFileOp(wsk, w, pane.root, { op: "delete", path: active.path });
      },
    },
    { id: "vim", title: vim ? "Turn vim keys off" : "Turn vim keys on", run: () => setPref("vim", !vim) },
    { id: "minimap", title: minimap ? "Hide minimap" : "Show minimap", run: () => setPref("minimap", !minimap) },
  ];
  const onName = async (kind: "newfile" | "newfolder" | "rename", text: string) => {
    if (!w) return;
    const path = text.replace(/^\/+/, "");
    if (kind === "rename") {
      if (active && (await doFileOp(wsk, w, pane.root, { op: "rename", path: active.path, to: path })))
        showFile(wsk, id, path);
    } else if (await doFileOp(wsk, w, pane.root, { op: kind === "newfile" ? "create" : "mkdir", path })) {
      if (kind === "newfile") openIn(wsk, id, path);
    }
  };

  // +: the folder's files in place of the text, to open one more. The open files stay open behind it, and any file that comes
  // forward (from the list, a tab, the palette) puts it away.
  const [adding, setAdding] = useState(false),
    listing = adding || !pane.files.length;
  useEffect(() => setAdding(false), [pane.active, pane.files.length]);

  // Tell agent: after a save, once typing stopped for a few quiet seconds, when this workspace has an agent open.
  const tell = useEditor((s) => s.tell[k]),
    agent = useRunView((s) =>
      live && shown && s.wsk === wsk ? s.items.find((i) => i.kind === "agent")?.key : undefined,
    ),
    [now, setNow] = useState(Date.now()),
    waiting = !!tell?.saved.length && !tell.asked;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [waiting]);
  const ask4 =
    !!tell &&
    !!agent &&
    shouldAskTell({ saved: tell.saved, typedAt: tell.typedAt, now, agent: true, asked: tell.asked, dirty });

  return (
    <div
      className="edpane relative flex min-h-0 flex-1 flex-col"
      onPointerDown={() => noteUsed(wsk, id)}
      onFocus={() => noteUsed(wsk, id)}
      onKeyDownCapture={onKeys}
    >
      <div className="flex h-8 shrink-0 items-stretch border-b border-border text-sm">
        <div role="tablist" className="flex min-w-0 overflow-x-auto">
          {pane.files.map((f) => (
            <div
              key={f.path}
              role="tab"
              aria-selected={f.path === pane.active && !listing}
              title={f.path}
              className={cn(
                "group flex max-w-[220px] shrink-0 cursor-default items-center gap-1.5 border-r border-border pl-3 pr-1.5 text-muted-foreground hover:text-foreground",
                f.path === pane.active &&
                  !listing &&
                  "bg-background text-foreground shadow-[inset_0_-2px_var(--accent)]",
              )}
              onClick={() => (setAdding(false), showFile(wsk, id, f.path))}
              onAuxClick={(e) => e.button === 1 && void close(f)}
            >
              <span className="truncate">{fileLeaf(f.path)}</span>
              {f.dirty && <span aria-label="unsaved" className="size-1.5 shrink-0 rounded-full bg-[var(--accent)]" />}
              <button
                type="button"
                aria-label={`Close ${fileLeaf(f.path)}`}
                className="grid size-5 shrink-0 place-items-center rounded-sm opacity-60 hover:bg-muted hover:opacity-100"
                onClick={(e) => (e.stopPropagation(), void close(f))}
              >
                <Icon name="x" className="size-3" />
              </button>
            </div>
          ))}
        </div>
        {!!pane.files.length && (
          <IconButton
            size="sm"
            icon="plus"
            label="Open another file"
            aria-pressed={adding}
            className={cn("ml-1 self-center", adding && "bg-muted text-foreground")}
            onClick={() => setAdding(!adding)}
          />
        )}
        <span className="flex-1" />
        <div className="flex shrink-0 items-center gap-1 px-2">
          {status && (status.warn || lf?.state !== "ready") && (
            <span
              title={status.hint}
              onClick={() => {
                if (!status.warn || !lf?.info) return;
                if (lf.info.found) restartLsp(wsk, id, pane.root, lf.info.id);
                else void navigator.clipboard?.writeText(lf.info.install).then(() => toast("Install command copied"));
              }}
              className={cn(
                "max-w-[200px] shrink-0 truncate text-xs",
                status.warn ? "cursor-pointer text-[var(--warn)]" : "text-muted-foreground",
              )}
            >
              {status.text}
            </span>
          )}
          {lf?.info && !lf.info.found && w && (
            <Button
              size="sm"
              variant="ghost"
              className="h-6"
              disabled={installing}
              title={`Runs: ${lf.info.install}`}
              onClick={() => void installNow()}
            >
              {installing ? "Installing…" : "Install"}
            </Button>
          )}
          <button
            type="button"
            aria-label="Find in file"
            title="Find in this file (Ctrl+F)"
            className={tool}
            disabled={!active}
            onClick={() => engine()?.find()}
          >
            <Icon name="search" className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label="Commands"
            title="Commands (Ctrl+Shift+P)"
            className={tool}
            onClick={() => setBox({ open: true, seed: ">" })}
          >
            <Icon name="kbd" className="size-3.5" />
          </button>
          {isWt && pane.files.length > 0 && <RootSwitch root={pane.root} onPick={(r) => void pickRoot(r)} />}
          <Button
            size="sm"
            className="h-6"
            variant={active?.dirty && !active.conflict ? "primary" : "ghost"}
            disabled={!active?.dirty || !!active.conflict}
            onClick={saveActive}
            title="Save (Ctrl+S)"
          >
            Save
          </Button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="relative min-h-0 min-w-0 flex-1">
          {w &&
            pane.files.map((f) => (
              <FileView
                key={pane.root + "|" + f.path}
                wsk={wsk}
                id={id}
                w={w}
                file={f}
                active={f.path === pane.active && !listing}
              />
            ))}
          {listing && (
            // Nothing open yet, or +: the folder's files right here (the side strip's Files button lists the same tree, but that strip
            // is not there in a workspace with no run).
            <div className="h-full overflow-auto p-4">
              <div className="mx-auto max-w-md">
                <p className="mb-3 text-muted-foreground">
                  {adding ? "Open another file. The ones you have stay open." : "Open a file to edit it."}
                </p>
                {w && <ProjectFiles at={{ wsk, ws: w }} onOpen={(p) => (setAdding(false), openIn(wsk, id, p))} />}
              </div>
            </div>
          )}
        </div>
        {search.open && w && (
          <EditorSearch
            wsk={wsk}
            id={id}
            w={w}
            root={pane.root}
            seed={search.seed}
            onClose={() => setSearch({ open: false, seed: "" })}
          />
        )}
      </div>
      {phone && active && !active.conflict && <EditorKeys engine={engine} />}
      {w && (
        <EditorPalette
          open={box.open}
          seed={box.seed}
          onClose={() => setBox({ open: false, seed: "" })}
          wsk={wsk}
          id={id}
          w={w}
          pane={pane}
          commands={commands}
          lines={engine()?.lines() ?? 1}
          onLine={(n) => active && gotoAt(wsk, id, active.path, n)}
          onName={(kind, text) => void onName(kind, text)}
        />
      )}
      {ask4 && (
        <div className="absolute bottom-3 right-3 z-10 flex max-w-[320px] flex-col gap-2 rounded-md border border-border bg-card p-3 text-sm shadow-md">
          <span>
            Tell the agent you edited{" "}
            {tell!.saved.length === 1 ? fileLeaf(tell!.saved[0]!) : tell!.saved.length + " files"}?
          </span>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => tellDone(wsk, id)}>
              Dismiss
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => void tellAgent(w!.dir, agent!, tell!.saved).then((sent) => sent && tellDone(wsk, id))}
            >
              Tell agent
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
