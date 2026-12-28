import type { ReactNode } from "react";
import { cn } from "@lib/core";
import type { TaskAttention } from "@lib/task";
import { Badge } from "@web/ui";

const tone = {
  "needs-you": "warning",
  completed: "success",
  "in-progress": "neutral",
  "not-started": "neutral",
} as const;
// A task's state as a dot or as its words, coloured by what it means: waiting on you is amber, done is green,
// anything else is quiet, abandoned work included. `dot` draws only the 12px marker (waiting pulses, done has a tick, in
// progress is a ring, not started a dashed one, abandoned a faint disc).
export function StatusBadge({ of, dot, children }: { of: TaskAttention; dot?: boolean; children?: ReactNode }) {
  const { category, abandoned } = of;
  if (!dot) return <Badge tone={abandoned ? "neutral" : tone[category]}>{children}</Badge>;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative block size-3 shrink-0 rounded-full",
        category === "needs-you" &&
          "bg-warning after:absolute after:inset-0 after:rounded-full after:bg-warning after:content-[''] motion-safe:after:animate-ping",
        abandoned && "bg-[var(--dim)] opacity-40",
        category === "completed" &&
          !abandoned &&
          "bg-success after:absolute after:left-[4.2px] after:top-[2px] after:h-[5.5px] after:w-[2.5px] after:rotate-45 after:border-solid after:border-background after:border-b-[1.6px] after:border-r-[1.6px] after:content-['']",
        category === "in-progress" && "shadow-[inset_0_0_0_1.5px_var(--dim)]",
        category === "not-started" && "border-[1.5px] border-dashed border-[color:var(--dim)]",
      )}
    />
  );
}
