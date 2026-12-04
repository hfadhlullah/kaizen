import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ask, cn, toast, type EditorHandle, type MergeHandle } from "@lib/core";
import { EMPTY_PANE, editorLoad, fileLeaf, isCrlf, shouldAskTell, useIsWorktree, type EdFile, type Root } from "@lib/editor";
import {
  closeIn, compareFile, loadFile, noteUsed, paneKey, paneOf, patchIn, recheck, saveFile, savers, setRoot, showFile,
  tellAgent, tellDone, typed, useEditor, useRunView,
} from "@lib/run";
import { Button, Icon } from "@web/ui";
import { ProjectFiles } from "./project-files.tsx";
import { RootSwitch } from "./root-switch.tsx";

type W = { dir: string; ws: string };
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
    now = () => paneOf(wsk, id).files.find((f) => f.path === file.path);

  const save = async () => {
    const h = eng.current,
      cur = now();
    if (!h || !cur?.dirty) return;
    const text = h.text();
    patchIn(wsk, id, file.path, { draft: text }); // a clash shows this as "Yours"
    if ((await saveFile(wsk, id, w, file.path, text)) === "conflict") toast("This file changed on disk. Compare the two versions.");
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
    editorLoad().then(
      (ed) => {
        const cur = now();
        if (gone || !cur) return;
        h = ed.open(host.current!, {
          text: cur.draft ?? cur.text,
          name: file.path,
          crlf: cur.crlf,
          onChange: () => {
            typed(wsk, id);
            if (!now()?.dirty) patchIn(wsk, id, file.path, { dirty: true });
          },
          onSave: () => void saveRef.current(),
        });
        eng.current = h;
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
  }, [file.status, !!conflict]);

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
        mv.current = ed.merge(mergeHost.current!, { mine: file.draft ?? file.text, theirs: conflict.theirs!, name: file.path, crlf: file.crlf });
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
    patchIn(wsk, id, file.path, { text: conflict!.theirs!, hash: conflict!.hash, crlf: isCrlf(conflict!.theirs!), dirty: false, draft: undefined, conflict: undefined, changed: false });
  const cancel = () => patchIn(wsk, id, file.path, { draft: mv.current?.mine() ?? file.draft, conflict: undefined, changed: true });

  return (
    <div className={cn("absolute inset-0 flex flex-col", !active && "hidden")}>
      {file.status === "loading" && <p className="p-4 text-muted-foreground">Loading…</p>}
      {file.status === "error" && <p className="p-4 text-danger">{file.error}</p>}
      {failed && <p className="p-4 text-danger">The editor could not load.</p>}
      {file.changed && !conflict && (
        <div className={bar}>
          <span className="min-w-0 flex-1 truncate">This file changed on disk since you opened it.</span>
          <Button size="sm" onClick={() => void compareFile(wsk, id, w, file.path, eng.current?.text() ?? file.draft ?? file.text)}>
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
      <div ref={mergeHost} className={cn("min-h-0 flex-1 overflow-auto", !(conflict && conflict.theirs !== null) && "hidden")} />
      <div ref={host} className={cn("min-h-0 flex-1", (!!conflict || file.status !== "ready") && "hidden")} />
    </div>
  );
}

// The Editor pane: tabs for the open files, the folder switch (project or this workspace's worktree) and Save, then the
// shown file. It opens every text file of the folder; the server refuses binary, non-UTF-8 and over-2-MB files.
export function EditorPane({ id, wsk, ws, live, shown }: { id: string; wsk: string; ws: W | null; live: boolean; shown: boolean }) {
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
    if (f.dirty && !(await ask({ title: `Discard changes to ${fileLeaf(f.path)}?`, description: "It has changes you have not saved.", confirmLabel: "Discard", danger: true }))) return;
    closeIn(wsk, id, f.path);
  };
  const pickRoot = async (root: Root) => {
    if (dirty && !(await ask({ title: "Switch folder and close these files?", description: "Some files have changes you have not saved.", confirmLabel: "Switch and discard", danger: true }))) return;
    setRoot(wsk, id, root);
  };
  const saveActive = () => active && savers.get(k + "|" + active.path)?.();

  // Tell agent: after a save, once typing stopped for a few quiet seconds, when this workspace has an agent open.
  const tell = useEditor((s) => s.tell[k]),
    agent = useRunView((s) => (live && shown ? s.items.find((i) => i.kind === "agent")?.key : undefined)),
    [now, setNow] = useState(Date.now()),
    waiting = !!tell?.saved.length && !tell.asked;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [waiting]);
  const ask4 = !!tell && !!agent && shouldAskTell({ saved: tell.saved, typedAt: tell.typedAt, now, agent: true, asked: tell.asked, dirty });

  return (
    <div className="relative flex min-h-0 flex-1 flex-col" onPointerDown={() => noteUsed(wsk, id)} onFocus={() => noteUsed(wsk, id)}>
      <div className="flex h-8 shrink-0 items-stretch border-b border-border text-sm">
        <div role="tablist" className="flex min-w-0 flex-1 overflow-x-auto">
          {pane.files.map((f) => (
            <div
              key={f.path}
              role="tab"
              aria-selected={f.path === pane.active}
              title={f.path}
              className={cn(
                "group flex max-w-[220px] shrink-0 cursor-default items-center gap-1.5 border-r border-border pl-3 pr-1.5 text-muted-foreground hover:text-foreground",
                f.path === pane.active && "bg-background text-foreground shadow-[inset_0_-2px_var(--accent)]",
              )}
              onClick={() => showFile(wsk, id, f.path)}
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
        <div className="flex shrink-0 items-center gap-2 px-2">
          {isWt && pane.files.length > 0 && <RootSwitch root={pane.root} onPick={(r) => void pickRoot(r)} />}
          <Button size="sm" variant="primary" disabled={!active?.dirty || !!active.conflict} onClick={saveActive} title="Save (Ctrl+S)">
            Save
          </Button>
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        {w &&
          pane.files.map((f) => <FileView key={pane.root + "|" + f.path} wsk={wsk} id={id} w={w} file={f} active={f.path === pane.active} />)}
        {!pane.files.length && (
          // Nothing open yet: the folder's files right here (the side strip's Files button lists the same tree, but that strip
          // is not there in a workspace with no run).
          <div className="h-full overflow-auto p-4">
            <div className="mx-auto max-w-md">
              <p className="mb-3 text-muted-foreground">Open a file to edit it.</p>
              <ProjectFiles />
            </div>
          </div>
        )}
      </div>
      {ask4 && (
        <div className="absolute bottom-3 right-3 z-10 flex max-w-[320px] flex-col gap-2 rounded-md border border-border bg-card p-3 text-sm shadow-md">
          <span>
            Tell the agent you edited {tell!.saved.length === 1 ? fileLeaf(tell!.saved[0]!) : tell!.saved.length + " files"}?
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
