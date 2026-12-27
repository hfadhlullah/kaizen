import { cn } from "@lib/core";
import type { Root } from "@lib/editor";

// Project | Worktree: which folder the Editor reads and writes, in a workspace that is a git worktree.
export function RootSwitch({ root, onPick }: { root: Root; onPick: (r: Root) => void }) {
  return (
    <div
      role="group"
      aria-label="Folder"
      className="flex shrink-0 overflow-hidden rounded-sm border border-border text-xs"
    >
      {(["project", "worktree"] as const).map((r) => (
        <button
          key={r}
          type="button"
          aria-pressed={root === r}
          title={r === "project" ? "The project's main folder" : "This workspace's own folder (its git worktree)"}
          onClick={() => root !== r && onPick(r)}
          className={cn(
            "px-2 py-0.5 capitalize text-muted-foreground hover:text-foreground",
            root === r && "bg-muted text-foreground",
          )}
        >
          {r}
        </button>
      ))}
    </div>
  );
}
