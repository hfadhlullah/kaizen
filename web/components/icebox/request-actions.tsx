import { isLive, type Board, type IceItem, armPromote, iceAct, snoozeAll } from "@lib/icebox";
import { cn } from "@lib/core";
import { Button, Icon } from "@web/ui";
import { IconButton } from "@components/shared";
import { SnoozeMenu } from "./snooze-menu.tsx";
import { BoardMenu } from "./request-choices.tsx";

// What can be done to one request: make it a task, snooze it, change its kind or collection, dismiss it or bring a
// dismissed one back. The row shows icons, the phone row's opened form names Snooze, Collection and Dismiss (a card has
// request-menu.tsx). A promoted or done request has none.
export function RequestActions({
  item,
  boards,
  variant,
  className,
}: {
  item: IceItem;
  boards: Board[];
  variant: "row" | "phone";
  className?: string;
}) {
  const closed = item.status === "promoted" || item.status === "done",
    live = isLive(item),
    text = item.text;

  const dismiss = closed ? null : item.status === "dismissed" ? (
    <Button
      variant="ghost"
      size="sm"
      title="Restore to waiting"
      aria-label={`Restore: ${text}`}
      onClick={() => void iceAct("restore", item, "Restored")}
    >
      Restore
    </Button>
  ) : variant === "phone" ? (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Dismiss: ${text}`}
      className="min-h-11"
      onClick={() => void iceAct("dismiss", item, "Dismissed")}
    >
      <Icon name="x" className="size-3.5" />
      Dismiss
    </Button>
  ) : (
    <IconButton
      icon="x"
      label="Dismiss (d)"
      aria-label={`Dismiss: ${text}`}
      className="size-7"
      onClick={() => void iceAct("dismiss", item, "Dismissed")}
    />
  );
  if (variant === "phone")
    return (
      <div className={cn("flex flex-wrap items-center gap-1", className)}>
        {live && (
          <SnoozeMenu onPick={(u) => void snoozeAll([item], u)}>
            <Button variant="ghost" size="sm" aria-label={`Snooze: ${text}`} className="min-h-11 gap-1.5">
              <Icon name="clock" className="size-3.5" />
              Snooze
            </Button>
          </SnoozeMenu>
        )}
        {live && (
          <BoardMenu item={item} boards={boards}>
            <Button variant="ghost" size="sm" aria-label={`Collection: ${text}`} className="min-h-11">
              {item.board || "Inbox"}
            </Button>
          </BoardMenu>
        )}
        <span className="flex-1" />
        {dismiss}
      </div>
    );
  return (
    <div className={cn("flex items-center gap-0.5", className)}>
      {!closed && (
        <IconButton
          icon="plus"
          label="Promote to Tasks (p)"
          aria-label={`Promote to Tasks: ${text}`}
          className="size-7"
          onClick={() => armPromote(item)}
        />
      )}
      {live && (
        <SnoozeMenu onPick={(u) => void snoozeAll([item], u)}>
          <IconButton icon="clock" label="Snooze (h: a week)" aria-label={`Snooze: ${text}`} className="size-7" />
        </SnoozeMenu>
      )}
      {dismiss}
    </div>
  );
}
