import { useEffect } from "react";
import { addHomeBrowser, addHomeEditor, readHomeAgents, setHomeMenu, startHomeShell, useHomeWs } from "@lib/home";
import { projName } from "@lib/rail";
import { newEditorId, useRunView } from "@lib/run";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@web/ui";
import { IconButton } from "@components/shared";
import { MenuAgents, MenuRow, walkMenu } from "@components/run";

const HOW = {
  tab: { icon: "plus", label: "New tab" },
  cols: { icon: "lcols", label: "Split right" },
  rows: { icon: "lrows", label: "Split down" },
} as const;
// The Home window's "+", Split right and Split down: the workspace's own menu (components/run/run-add-menu.tsx), with what can
// work outside a project. The agents and Shell start in the Home folder; the Browser is Home's own; the Editor shows the open
// workspace's files, as kaizen reads files of projects only. Preview and History are about a workspace's runs, so they are
// not here. A split takes a terminal. It reads the agents when it opens.
export function HomeWsAdd({ mode = "tab" }: { mode?: keyof typeof HOW }) {
  const { agents, dflt, menu } = useHomeWs(),
    ws = useRunView((s) => s.ws),
    wsk = useRunView((s) => s.wsk),
    tab = mode === "tab"; // the one Ctrl+Space c opens
  useEffect(() => {
    if (tab && menu) void readHomeAgents();
  }, [menu]);
  const start = (cmd?: string, bypass?: boolean) =>
    void startHomeShell(cmd, bypass, undefined, mode === "tab" ? undefined : mode);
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
      <DropdownMenuContent
        align={mode === "tab" ? "start" : "end"}
        className="min-w-[250px] max-h-[calc(100vh-60px)] overflow-y-auto"
        onKeyDown={walkMenu}
      >
        <MenuAgents
          agents={agents}
          dflt={agents.find((a) => a.cmd === dflt) ?? agents[0]}
          note="default agent, in your Home folder"
          other="in your Home folder"
          onPick={start}
        />
        <MenuRow icon="term" name="Shell" note="a terminal in your Home folder" onSelect={() => start()} />
        {tab && ws && wsk && (
          <MenuRow
            icon="pen"
            name="Editor"
            note={`edit the files of ${projName(ws.dir)}`}
            onSelect={() => addHomeEditor({ k: wsk, dir: ws.dir, ws: ws.ws }, newEditorId(wsk))}
          />
        )}
        {tab && (
          <MenuRow
            icon="link"
            name="Browser"
            note="localhost pages, e.g. the dev server"
            onSelect={() => addHomeBrowser()}
          />
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
