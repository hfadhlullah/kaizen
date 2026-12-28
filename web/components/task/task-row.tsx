import type { ComponentProps } from "react";
import { age, cn } from "@lib/core";
import { dirName, splitTitle, taskStatus, taskTitle, type TaskView } from "@lib/task";
import { Button, Icon } from "@web/ui";
import { StatusBadge } from "./status-badge.tsx";

// One row of the Tasks list: marker, title and project, state and next step, age. `kb` is the keyboard's row, `run` names
// the run where other rows have the same title, `onDone` adds Mark done (work not started here).
export function TaskRow({
  task,
  kb,
  run,
  onDone,
  ...props
}: { task: TaskView; kb?: boolean; run?: string; onDone?: () => void } & ComponentProps<"button">) {
  const t = task,
    { title, note } = splitTitle(taskTitle(t)),
    when = t.updatedAt ? age(Number(new Date(t.updatedAt)), Date.now()) + " ago" : "";
  return (
    <div
      className={cn(
        "flex items-center border-b border-b-[color:color-mix(in_srgb,var(--line)_30%,transparent)] last:border-b-0 hover:bg-muted",
        // The keyboard's row: a phone has no keyboard to show it for.
        kb && "sm:bg-muted sm:shadow-[inset_0_0_0_1px_var(--line)]",
      )}
    >
      <button
        type="button"
        className="grid min-h-12 min-w-0 flex-1 grid-cols-[12px_minmax(0,1fr)_minmax(0,34%)_auto] items-center gap-3 px-3 py-2 text-left text-foreground focus-visible:shadow-[inset_0_0_0_1px_var(--line)] max-sm:grid-cols-[12px_minmax(0,1fr)] max-sm:gap-3 max-sm:p-3"
        {...props}
      >
        <StatusBadge dot of={t.attention} />
        <span className="min-w-0">
          <strong className="block break-words font-normal max-sm:line-clamp-2">{title}</strong>
          <small className="mt-0.5 block break-words text-xs text-muted-foreground">
            {[
              t.projectName || (t.dir ? dirName(t.dir) : "Project needed"),
              note,
              run,
              t.currentResultId && "Result available",
            ]
              .filter(Boolean)
              .join(" · ")}
            {when && <span className="sm:hidden"> · {when}</span>}
          </small>
        </span>
        <span className="min-w-0 text-sm max-sm:hidden">
          <StatusBadge of={t.attention}>{taskStatus(t)}</StatusBadge>
        </span>
        <span className="min-w-16 whitespace-nowrap text-right text-xs tabular-nums text-muted-foreground max-sm:hidden">
          {when}
        </span>
      </button>
      {onDone && (
        <Button
          size="sm"
          variant="ghost"
          className="mr-2 shrink-0 max-sm:mr-1 max-sm:size-10 max-sm:p-0"
          title="Mark done"
          aria-label={`Mark done: ${title}`}
          onClick={onDone}
        >
          <Icon name="check" className="size-4 sm:hidden" />
          <span className="max-sm:hidden">Mark done</span>
        </Button>
      )}
    </div>
  );
}
