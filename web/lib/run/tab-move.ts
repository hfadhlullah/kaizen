// A tab dragged between the workspace shown and the Home window. A terminal or an agent keeps running: the server only changes
// where it is listed. An Editor, a Browser or a note goes as it is, with its open files (unsaved text included) or its page.
// Preview and History are about the workspace's runs, so they stay. The drag itself is the layout store's `dragging`; an item
// that comes from Home is named with the prefix below there.
import { toast } from "@lib/core";
import { projName } from "@lib/rail";
import { getServer, setShells } from "@lib/server";
import { startUrl } from "./browser.ts";
import { addGuest, dropGuest, GUEST_KINDS, guests } from "@lib/tabs";
import { keepUrl, patch, useLayout, useRunView } from "./index.ts";
import { addTab, moveItem, show } from "./ws-actions.ts";
import { draw, tabs } from "./ws-draw.ts";
import { addShell, cx, getWs, setWs, type WsShell } from "./ws-store.ts";

// A dragged tab carries its id under a type of its own: as plain text, an editor it is let go over would type it in.
export const TAB_DRAG = "application/x-kaizen-tab";
const FROM_HOME = "home:";
export const homeDragId = (key: string) => FROM_HOME + key;
export const draggedHomeKey = (id: string | null) => (id?.startsWith(FROM_HOME) ? id.slice(FROM_HOME.length) : null);
// Why the item cannot go to Home, or null when it can.
export const staysPut = (kind: string | undefined) =>
  !kind || kind === "agent" || kind === "shell" || GUEST_KINDS.includes(kind)
    ? null
    : `${kind === "preview" ? "Preview" : kind === "history" ? "History" : "This tab"} belongs to this workspace's runs`;
export const draggedKind = (id: string | null) => useRunView.getState().items.find((i) => i.id === id)?.kind;

async function moveShell(key: string, to: { home: true } | { dir: string; ws: string }): Promise<WsShell | null> {
  const r = await fetch("/shell/move", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key, ...to }),
    }).catch(() => null),
    j: any = await r?.json().catch(() => null);
  if (!r?.ok) return (toast("Not moved: " + (j?.error ?? "the board did not answer")), null);
  // One opened a moment ago may not be in the board's list yet.
  const all = getServer().shells;
  setShells([...all.filter((x) => x.key !== key), { ...all.find((x) => x.key === key), ...j }]);
  return j;
}
// A pane is taken down before the same one is drawn in its new place: an Editor hands over its unsaved text as it goes.
const gone = () => new Promise((ok) => setTimeout(ok, 0));

/** Moves an item of the workspace shown to Home. Answers the key Home lists it by, or null when it stayed. */
export async function giveToHome(id: string): Promise<string | null> {
  const t = getWs().ctx && tabs().find((x) => x.id === id);
  if (!t) return null;
  const why = staysPut(t.kind);
  if (why) return (toast(why), null);
  const { k, dir, ws } = cx();
  if (t.key) {
    if (!(await moveShell(t.key, { home: true }))) return null;
    setWs((s) => ({ shells: s.shells.filter((x) => x.key !== t.key) }));
    if (getWs().ctx) draw();
    return t.key;
  }
  patch(k, (s) => ({ ...s, tabs: s.tabs.filter((x) => x.id !== id) }));
  draw();
  await gone();
  return addGuest({ ...t, wsk: k, dir, ws }).key;
}

/** Moves a Home item to the workspace shown: beside a pane, into a tab, or (nothing named) into a tab of its own. */
export async function takeFromHome(
  key: string,
  to: string | null,
  at?: { pane: string; dir: "cols" | "rows"; before: boolean },
  beforeScreen?: string,
) {
  if (!getWs().ctx) return;
  const { k, dir, ws } = cx(),
    g = guests().find((x) => x.key === key);
  let id: string;
  useLayout.setState({ target: null });
  if (g) {
    // An Editor or a note reads its own project's files, which another workspace does not have.
    if (g.kind !== "local" && g.wsk !== k)
      return void toast(`This ${g.kind} belongs to ${projName(g.dir)}: open that workspace to move it back`);
    const { key: _k, wsk: _w, dir: _d, ws: _s, ...tab } = g;
    if (g.kind === "local") keepUrl(k, startUrl(g.wsk));
    dropGuest(key);
    await gone();
    if (getWs().ctx?.k !== k) return;
    addTab(tab as Parameters<typeof addTab>[0]);
    id = g.id;
  } else {
    const sh = await moveShell(key, { dir, ws });
    if (!sh || getWs().ctx?.k !== k) return;
    addShell(sh);
    id = "sh:" + key;
    show(id);
  }
  if (to || at || beforeScreen) moveItem(id, to, at, beforeScreen);
}
