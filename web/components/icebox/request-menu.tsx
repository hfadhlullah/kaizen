import { useRef, useState } from "react";
import { isLive, type Board, type IceItem, armPromote, iceAct, setBoard, snoozeAll } from "@lib/icebox";
import { cn } from "@lib/core";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  Icon,
} from "@web/ui";
import { IconButton } from "@components/shared";
import type { Choice } from "./choice-menu.tsx";
import { SnoozeMenu } from "./snooze-menu.tsx";
import { boardChoices, kindChoices, pickKind } from "./request-choices.tsx";

function Choices({
  icon,
  label,
  choices,
  onPick,
}: {
  icon: string;
  label: string;
  choices: Choice[];
  onPick: (v: string) => void;
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Icon name={icon} className="size-3.5" />
        <span className="flex-1">{label}</span>
        <Icon name="chev" className="size-3 -rotate-90" />
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        {choices.map((c) => (
          <DropdownMenuItem
            key={c.value}
            onSelect={() => onPick(c.value)}
            aria-current={c.on || undefined}
            className={cn(c.on && "bg-muted font-medium text-foreground")}
          >
            {c.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

// A card's one button: everything that can be done to the request, in a menu, so a card looks the same with the pointer over
// it and never grows under it. A promoted or done request has none.
export function RequestMenu({ item, boards }: { item: IceItem; boards: Board[] }) {
  const [snooze, setSnooze] = useState(false),
    asked = useRef(false); // Snooze… was chosen: its list opens once the menu has closed
  if (item.status === "promoted" || item.status === "done") return null;
  const gone = item.status === "dismissed";
  return (
    <SnoozeMenu
      open={snooze}
      onOpenChange={setSnooze}
      onPick={(u) => void snoozeAll([item], u)}
      anchor={
        <span className="-my-1 -mr-1.5 inline-flex">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton size="sm" icon="more" label="Actions" aria-label={`Actions: ${item.text}`} />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              aria-label="Actions"
              className="min-w-[190px]"
              onCloseAutoFocus={(e) => {
                if (!asked.current) return;
                asked.current = false;
                e.preventDefault(); // the focus going back to ⋯ would close the list again
                setSnooze(true);
              }}
            >
              {!gone && (
                <DropdownMenuItem onSelect={() => armPromote(item)}>
                  <Icon name="arrow" className="size-3.5" />
                  Make it a task
                </DropdownMenuItem>
              )}
              {isLive(item) && (
                <>
                  <DropdownMenuItem onSelect={() => void (asked.current = true)}>
                    <Icon name="clock" className="size-3.5" />
                    Snooze…
                  </DropdownMenuItem>
                  <Choices icon="filter" label="Kind" choices={kindChoices(item)} onPick={(v) => pickKind(item, v)} />
                  <Choices
                    icon="folder"
                    label="Collection"
                    choices={boardChoices(item, boards)}
                    onPick={(v) => void setBoard(item, v)}
                  />
                </>
              )}
              {!gone && <DropdownMenuSeparator />}
              {gone ? (
                <DropdownMenuItem onSelect={() => void iceAct("restore", item, "Restored")}>
                  <Icon name="arrow" className="size-3.5" />
                  Restore to waiting
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onSelect={() => void iceAct("dismiss", item, "Dismissed")}>
                  <Icon name="x" className="size-3.5" />
                  Dismiss
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      }
    />
  );
}
