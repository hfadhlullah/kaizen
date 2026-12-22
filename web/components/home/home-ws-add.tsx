import { useEffect } from "react";
import { markOf, readHomeAgents, setHomeMenu, startHomeShell, useHomeWs } from "@lib/home";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
} from "@web/ui";
import { IconButton } from "@components/shared";

const HOW = {
  tab: { icon: "plus", label: "New tab" },
  cols: { icon: "lcols", label: "Split right" },
  rows: { icon: "lrows", label: "Split down" },
} as const;
// The Home window's "+", Split right and Split down: a menu of the agents that can start in the Home folder, then Shell. It
// reads the agents when it opens.
export function HomeWsAdd({ mode = "tab" }: { mode?: keyof typeof HOW }) {
  const { agents, dflt, menu } = useHomeWs(),
    tab = mode === "tab"; // the one Ctrl+Space c opens
  useEffect(() => {
    if (tab && menu) void readHomeAgents();
  }, [menu]);
  const row = (cmd: string, name: string, note: string, icon: string) => (
    <DropdownMenuItem
      key={cmd || "shell"}
      onSelect={() => void startHomeShell(cmd || undefined, undefined, undefined, mode === "tab" ? undefined : mode)}
      className="items-start gap-2.5 px-2.5 py-1.5 text-foreground"
    >
      <Icon name={icon} className="mt-0.5 size-4" />
      <span className="flex flex-col">
        {name}
        <small className="text-xs text-muted-foreground">{note}</small>
      </span>
    </DropdownMenuItem>
  );
  return (
    <DropdownMenu
      {...(tab ? { open: menu } : {})}
      onOpenChange={(o) => {
        if (tab) setHomeMenu(o);
        else if (o) void readHomeAgents();
      }}
    >
      <DropdownMenuTrigger asChild>
        <IconButton
          {...HOW[mode]}
          size={mode === "tab" ? "md" : "sm"}
          className={mode === "tab" ? "size-(--btn-xs) max-[640px]:size-10" : "size-(--btn-xs) max-[640px]:hidden"}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align={mode === "tab" ? "start" : "end"} className="min-w-[250px]">
        {agents.map((a) =>
          row(
            a.cmd,
            a.name,
            a.cmd === dflt ? "default agent, in your Home folder" : "in your Home folder",
            markOf(a.cmd),
          ),
        )}
        {!!agents.length && <DropdownMenuSeparator />}
        {row("", "Shell", "a terminal in your Home folder", "term")}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
