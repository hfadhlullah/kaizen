import { useEffect, useState, type KeyboardEvent, type ReactElement } from "react";
import { run, setRunView, useRunView, type RvMenu } from "@lib/run";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
  Switch,
} from "@web/ui";

// The agents with their own mark in the sprite; the rest show the generic one.
const MARKS = ["claude", "codex", "gemini"];
const row = "grid grid-cols-[18px_1fr] items-start gap-2.5 px-2.5 py-1.5";
export const MenuRow = ({
  icon,
  name,
  note,
  onSelect,
}: {
  icon: string;
  name: string;
  note: string;
  onSelect: () => void;
}) => (
  <DropdownMenuItem className={row} onSelect={onSelect}>
    <Icon name={icon} className="mt-px size-4" />
    <span className="text-foreground">
      {name}
      <small className="block text-[11.5px] text-muted-foreground">{note}</small>
    </span>
  </DropdownMenuItem>
);
// j and k walk a menu as the arrows do (the board's other lists are walked that way).
export const walkMenu = (e: KeyboardEvent) => {
  const step = { j: 1, k: -1 }[e.key];
  if (!step) return;
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]")];
  items[(items.indexOf(document.activeElement as HTMLElement) + step + items.length) % items.length]?.focus();
};
type Agent = { cmd: string; name: string; yolo?: boolean; bypassDefault?: boolean };
// The agents a + menu starts, the default first, under a Bypass switch for this launch. The Home window's + has the same. The
// switch starts from Settings → Agents → Permissions (the default agent's) each time the menu opens; `onPick` gets it only when
// it was changed, so the server's own setting stands otherwise.
export function MenuAgents({
  agents,
  dflt,
  note,
  other,
  onPick,
}: {
  agents: Agent[];
  dflt?: Agent;
  note: string;
  other: string;
  onPick: (cmd: string, bypass?: boolean) => void;
}) {
  const [bypass, setBypass] = useState(!!dflt?.bypassDefault);
  useEffect(() => setBypass(!!dflt?.bypassDefault), [dflt?.bypassDefault]);
  if (!agents.length) return null;
  return (
    <>
      {agents.some((a) => a.yolo) && (
        <label className="mb-1 flex items-center justify-between gap-4 border-b border-border px-2.5 pb-2.5 pt-1.5 text-base">
          <span>
            Bypass permissions
            <small className="block text-[11.5px] text-muted-foreground">run commands without asking</small>
          </span>
          <Switch checked={bypass} onCheckedChange={setBypass} aria-label="Bypass permissions" />
        </label>
      )}
      {[...agents]
        .sort((a, b) => +(b === dflt) - +(a === dflt))
        .map((a) => (
          <MenuRow
            key={a.cmd}
            icon={MARKS.includes(a.cmd) ? a.cmd : "ai"}
            name={a.name}
            note={a === dflt ? note : other}
            onSelect={() => onPick(a.cmd, bypass !== !!dflt?.bypassDefault ? bypass : undefined)}
          />
        ))}
      <DropdownMenuSeparator />
    </>
  );
}
// The + (a new tab), split right and split down menus: the agents (default first), a Bypass switch for this launch, then
// Shell, Editor, Browser, Preview and History. `mode` says where the new item goes. One is open at a time (`menu` in the store,
// which the Ctrl+Space keys also set); the child is the button that opens it.
export function RunAddMenu({ mode, children }: { mode: RvMenu; children: ReactElement }) {
  const agents = useRunView((s) => s.agents),
    defAgent = useRunView((s) => s.defAgent),
    pty = useRunView((s) => s.pty),
    open = useRunView((s) => s.menu === mode),
    dflt = agents.find((a) => a.cmd === defAgent) ?? agents[0],
    pick = (n: string, bypass?: boolean) => run.act.openNew(n, mode, bypass);
  return (
    <DropdownMenu open={open} onOpenChange={(o) => setRunView({ menu: o ? mode : null })}>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="min-w-[250px] max-h-[calc(100vh-60px)] overflow-y-auto"
        onKeyDown={walkMenu}
      >
        {pty && (
          <MenuAgents
            agents={agents}
            dflt={dflt}
            note="default agent, in this folder"
            other="the agent alone, no run"
            onPick={(cmd, bypass) => pick("agent:" + cmd, bypass)}
          />
        )}
        {mode === "tab" && (
          <div className="hidden max-[640px]:block">
            <MenuRow
              icon="play"
              name="Run app"
              note="start the dev server and open it"
              onSelect={() => run.act.runApp()}
            />
          </div>
        )}
        {pty && <MenuRow icon="term" name="Shell" note="a terminal in this folder" onSelect={() => pick("shell")} />}
        <MenuRow icon="pen" name="Editor" note="edit the files of this folder" onSelect={() => pick("editor")} />
        <MenuRow
          icon="link"
          name="Browser"
          note="localhost pages, e.g. the dev server"
          onSelect={() => pick("local")}
        />
        <MenuRow icon="eye" name="Preview" note="the run's Preview" onSelect={() => pick("preview")} />
        <MenuRow icon="note" name="History" note="finished runs in this workspace" onSelect={() => pick("history")} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
