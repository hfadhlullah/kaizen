import { useEffect } from "react";
import { getRoute } from "@lib/router";
import { focusWorkspace, inHome, prefixKeys } from "@lib/run";
import { getServer } from "@lib/server";
import { setHelp } from "@lib/shell";
import {
  closeHomePane,
  focusHome,
  focusHomePane,
  homeKey,
  selectHomeTab,
  setHomeMenu,
  startHomeShell,
  useHomeWs,
} from "./home-window.ts";

// Ctrl+Space, then a key, in the Home window: the run workspace's pane keys, for whichever of the two the cursor is in. With the
// cursor in neither, they are the workspace's when one is shown and Home's otherwise.
function act(k: string) {
  const s = useHomeWs.getState(),
    todo = homeKey(k, s.screens, s.on),
    focus = s.screens.find((x) => x.id === s.on)?.focus;
  if (!todo) return;
  if (todo === "help") {
    (document.activeElement as HTMLElement | null)?.blur(); // Escape closes it only from outside the terminal
    return setHelp(true);
  }
  if (todo === "menu") return setHomeMenu(true);
  if (todo === "page") return s.dock && !s.max && getRoute().view === "run" ? focusWorkspace() : undefined;
  if (todo === "close") return void closeHomePane(focus!);
  if ("pane" in todo) return (focusHomePane(todo.pane), focusHome());
  if ("tab" in todo) return (selectHomeTab(todo.tab), focusHome());
  // Another terminal like this one: the same agent, or a shell.
  void startHomeShell(
    getServer().shells.find((x) => x.key === focus)?.agent || undefined,
    undefined,
    undefined,
    todo.split,
  );
}
export function useHomeKeys(open: boolean) {
  useEffect(() => {
    if (!open) return;
    const nowhere = () => document.activeElement === document.body && getRoute().view !== "run";
    return prefixKeys({ mine: () => inHome() || nowhere(), focus: focusHome, key: act });
  }, [open]);
}
