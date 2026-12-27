import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Icon } from "@web/ui";
import { cn } from "@lib/core";

// More tabs than this do not fit across a phone.
export const FEW_TABS = 3;
// Every open tab in one list, for a phone's tab bar once there are more than fit: the button carries how many are open, and
// the list shows each name whole. A computer's bar has the room and does not show it.
export function TabMenu({
  tabs,
  onPick,
}: {
  tabs: { id: string; title: string; icon: string; on: boolean }[];
  onPick: (id: string) => void;
}) {
  if (tabs.length <= FEW_TABS) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`All ${tabs.length} tabs`}
          title="All tabs"
          className="hidden size-10 shrink-0 place-items-center self-center text-muted-foreground max-[640px]:grid"
        >
          <span className="grid h-5 min-w-5 place-items-center rounded-xs border-[1.5px] border-current px-0.5 text-[11px] font-semibold leading-none tabular-nums">
            {tabs.length}
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[60vh] w-72 max-w-[85vw] overflow-y-auto">
        {tabs.map((t) => (
          <DropdownMenuItem
            key={t.id}
            onSelect={() => onPick(t.id)}
            className={cn("min-h-11 text-base", t.on && "bg-muted text-foreground")}
          >
            <Icon name={t.icon} className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{t.title}</span>
            {t.on && <Icon name="check" className="size-4 shrink-0" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
