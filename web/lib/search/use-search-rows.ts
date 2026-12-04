// The palette's rows as a hook: the side menu's data (the server store) and the chats, read when the palette opens. Nothing
// refills a store by hand: a change of the data is a new render, and closing the palette aborts a read in flight.
import { useEffect, useMemo, useState } from "react";
import { host } from "@lib/core";
import { useIsWorktree } from "@lib/editor";
import { openFileInEditor, useRunView } from "@lib/run";
import { useRailData } from "@lib/server";
import { buildRows } from "./search-rows.ts";
import type { Item } from "./search-match.ts";

export function useSearchRows(open: boolean): Item[] {
  const data = useRailData(),
    [chats, setChats] = useState<any[]>([]);
  useEffect(() => {
    // Closed: forget them, so the next open never shows a chat deleted since.
    if (!open) return setChats([]);
    const ac = new AbortController();
    fetch("/chats", { signal: ac.signal })
      .then((r) => r.json())
      .then((d) => setChats(d.chats ?? []))
      .catch(() => {});
    return () => ac.abort();
  }, [open]);
  return useMemo(() => (open ? buildRows(data, chats) : []), [open, data, chats]);
}

// File names of the workspace open now that match what is typed: asked of the board a moment after typing stops (`/project-find`:
// git's list, so ignored folders stay out). Choosing one opens its workspace and then the file in an Editor pane. Nothing is
// asked for under two letters, with the palette closed, or with no workspace open.
export function useFileRows(open: boolean, q: string): Item[] {
  const ws = useRunView((s) => s.ws),
    w = useMemo(() => (ws ? { dir: ws.dir, ws: ws.ws } : null), [ws?.dir, ws?.ws]),
    isWt = useIsWorktree(w),
    [rows, setRows] = useState<Item[]>([]),
    t = q.trim();
  useEffect(() => {
    if (!open || !w || t.length < 2) return setRows([]);
    const ac = new AbortController(),
      timer = setTimeout(() => {
        const params = new URLSearchParams({ dir: w.dir, root: isWt ? "worktree" : "project", ws: w.ws, q: t });
        fetch("/project-find?" + params, { signal: ac.signal })
          .then((r) => (r.ok ? r.json() : { files: [] }))
          .then((d: { files?: string[] }) =>
            setRows(
              (d.files ?? []).map((f) => {
                const i = f.lastIndexOf("/");
                return {
                  group: "Files",
                  title: f.slice(i + 1),
                  sub: i < 0 ? undefined : f.slice(0, i),
                  hay: f,
                  ico: "doc",
                  act: () => {
                    host.open.ws({ dir: w.dir, ws: w.ws });
                    setTimeout(() => openFileInEditor(f), 200);
                  },
                };
              }),
            ),
          )
          .catch(() => {});
      }, 150);
    return () => (clearTimeout(timer), ac.abort());
  }, [open, w, isWt, t]);
  return rows;
}
