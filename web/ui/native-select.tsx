import type { ComponentProps } from "react";
import { cn } from "@lib/core/utils.ts";
import { Icon } from "./icon.tsx";

// The browser's own select, for a page only a phone draws: it opens the phone's picker. Elsewhere use Select.
export function NativeSelect({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <span className={cn("relative block", className)}>
      <select
        className="h-11 w-full appearance-none truncate rounded-sm border border-border bg-card pr-9 pl-3 text-[16px] text-foreground"
        {...props}
      >
        {children}
      </select>
      <Icon
        name="chev"
        className="pointer-events-none absolute top-1/2 right-3 size-3 -translate-y-1/2 text-muted-foreground"
      />
    </span>
  );
}
