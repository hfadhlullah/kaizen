import { useState } from "react";
import { Computer, DeviceRow } from "@components/phone";
import { cn } from "@lib/core";
import { useFooter } from "@lib/footer";
import { loadBoards, usePhone } from "@lib/phone";
import { Icon, Popover, PopoverContent, PopoverTrigger } from "@web/ui";

// The footer's switch: the computer whose kaizen this is, and on a click the others on the tailnet that run one. A pick
// goes there in this tab; the desktop app's window stays on its own board, so there the default browser opens it.
export function KaizenSwitch({ className }: { className: string }) {
  const { self, tailscale } = useFooter((s) => s.net),
    boards = usePhone((s) => s.boards),
    [open, setOpen] = useState(false);
  if (!tailscale || !self) return null;
  const toggle = (on: boolean) => {
    setOpen(on);
    if (on) void loadBoards();
  };
  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(className, open && "bg-muted text-foreground")}
          title="Switch to kaizen on another computer"
          aria-label={`Kaizen on ${self.name}. Switch to another computer`}
        >
          <Icon sprite="r" name="desk" className="size-[15px] fill-none stroke-current stroke-[1.8]" />
          <span className="max-w-[140px] truncate max-[900px]:hidden">{self.name}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        collisionPadding={12}
        aria-label="Switch kaizen"
        className="flex max-h-[min(60vh,440px)] w-[300px] flex-col p-1.5"
      >
        <h3 className="px-3 pt-1.5 pb-1 text-[12px] font-medium text-muted-foreground">Kaizen on your tailnet</h3>
        <div className="min-h-0 overflow-y-auto">
          <DeviceRow name={self.name} online>
            You are here
          </DeviceRow>
          {boards?.map((d) => (
            <Computer
              key={d.dns}
              d={d}
              className="rounded-md hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
            />
          ))}
        </div>
        {!boards?.length && (
          <p role="status" className="px-3 pt-1 pb-1.5 text-[12px] text-muted-foreground">
            {boards ? "No other computer on your tailnet runs kaizen right now." : "Looking for your other computers…"}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
