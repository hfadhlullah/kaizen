import { cn } from "@lib/core";
import { useRunView } from "@lib/run";

const KEYS = [
  ["←↓↑→", "pane"],
  ["1-9", "tab"],
  ["n p", "next, prev"],
  ["c", "new tab"],
  ["r", "split right, same as this pane"],
  ["d", "split down, same as this pane"],
  ["x", "close pane"],
  ["?", "all keys"],
];
// The keys of the Simple view, in its words: where to go on the left, what to do with it on the right.
const PLAIN = [
  [
    ["Move between panes", "← ↓ ↑ →"],
    ["Go to a tab", "1 to 9"],
    ["Next or previous tab", "N or P"],
    ["New session", "C"],
    ["Split right", "R"],
    ["Split down", "D"],
    ["Close this pane", "X"],
  ],
  [
    ["Fill the window, or go back", "Z"],
    ["Move this tab", "< or >"],
    ["Move this pane", "Shift ← ↓ ↑ →"],
    ["Combine with the previous tab", "M"],
    ["Give this pane its own tab", "T"],
    ["Text size, any time", "Ctrl + or −"],
  ],
];
// While Ctrl+Space waits for its key, the keys are listed: a chip in Full, a card like its menus in Simple (`plain`).
export function KeyHint({ plain }: { plain?: boolean }) {
  if (!useRunView((s) => s.hint)) return null;
  return (
    <div
      role="status"
      className={cn(
        "fixed z-[60] border border-border bg-card text-foreground animate-fade-in",
        plain
          ? "bottom-4 right-4 grid w-[600px] max-w-[calc(100vw-32px)] grid-cols-2 gap-x-2 rounded-md p-1.5 text-[14px] shadow-md"
          : "bottom-11 left-1/2 flex w-max max-w-[calc(100vw-32px)] -translate-x-1/2 flex-wrap justify-center gap-x-4 gap-y-1.5 rounded-lg px-3.5 py-2 text-sm shadow-[0_8px_24px_rgba(0,0,0,.35)]",
      )}
    >
      {plain
        ? PLAIN.map((side) => (
            <div key={side[0]![0]} className="min-w-0">
              {side.map(([what, k]) => (
                <div key={what} className="flex h-9 items-center justify-between gap-3 px-2.5">
                  <span className="truncate">{what}</span>
                  <kbd className="flex-none font-sans text-[12px] text-muted-foreground">{k}</kbd>
                </div>
              ))}
            </div>
          ))
        : KEYS.map(([k, t]) => (
            <span key={k} className="flex items-center gap-1.5 whitespace-nowrap">
              <kbd className="rounded-xs border border-border px-1.5 py-0.5 font-mono text-xs text-strong">{k}</kbd>
              {t}
            </span>
          ))}
    </div>
  );
}
