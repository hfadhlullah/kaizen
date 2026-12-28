import { useState } from "react";
import { run, TAB_DRAG, useRunView, type RvScreen } from "@lib/run";
import { cn } from "@lib/core";
import { numbered } from "@lib/shared";
import { Icon } from "@web/ui";
import { FEW_TABS, IconButton, TabMenu } from "@components/shared";
import { RunAddMenu } from "./run-add-menu.tsx";

const MARKS = ["claude", "codex", "gemini"];
const KIND = {
  agent: "ai",
  shell: "term",
  local: "link",
  preview: "eye",
  note: "note",
  wait: "ai",
  history: "note",
  editor: "pen",
} as Record<string, string>;

// Where on a tab a dragged pane lands: the left or right quarter puts it in a tab of its own beside this one, the middle joins this tab.
const zone = (e: React.DragEvent) => {
  const r = e.currentTarget.getBoundingClientRect(),
    f = (e.clientX - r.left) / r.width;
  return f < 0.25 ? "before" : f > 0.75 ? "after" : "in";
};
const iconOf = ({ first }: RvScreen) =>
  first.agent && MARKS.includes(first.agent) ? first.agent : (KIND[first.kind] ?? "ai");
// `many`: more tabs than fit a phone, where the ones not shown keep only the start of their name.
function Tab({ sc, on, next, many }: { sc: RvScreen; on: boolean; next?: string; many: boolean }) {
  const [over, setOver] = useState<"in" | "before" | "after" | null>(null);
  return (
    <div
      draggable
      title={sc.title}
      onDragStart={(e) => {
        run.act.drag(sc.ids.includes(sc.focus) ? sc.focus : sc.ids[0]!);
        e.dataTransfer.setData(TAB_DRAG, sc.focus);
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragEnd={() => run.act.drag(null)}
      onDragOver={(e) => {
        if (!run.act.dragging()) return;
        e.preventDefault();
        setOver(zone(e));
      }}
      onDragLeave={() => setOver(null)}
      onDrop={(e) => {
        e.preventDefault();
        const z = zone(e);
        setOver(null);
        if (z === "before") run.act.drop(null, sc.id);
        else if (z === "after") run.act.drop(null, next);
        else run.act.drop(sc.id);
      }}
      className={cn(
        "group/tab flex h-auto min-w-35 max-w-60 items-center gap-2 pl-3 pr-2 text-muted-foreground hover:bg-muted hover:text-foreground max-[640px]:min-w-0 max-[640px]:max-w-[min(15rem,60vw)] max-[640px]:shrink-0 max-[640px]:gap-1.5 max-[640px]:pl-2.5 max-[640px]:pr-0.5 max-[640px]:text-sm max-[640px]:hover:bg-transparent",
        many && !on && "max-[640px]:max-w-28",
        !on && "max-[640px]:pr-2.5",
        on && "text-strong shadow-[inset_0_-2px_var(--ink-hi)] hover:text-strong",
        over === "in" && "bg-muted shadow-[inset_0_-2px_0_var(--accent)]",
        over === "before" && "shadow-[inset_3px_0_0_var(--accent)]",
        over === "after" && "shadow-[inset_-3px_0_0_var(--accent)]",
      )}
    >
      <button
        type="button"
        role="tab"
        aria-selected={on}
        onClick={() => run.act.select(sc.id)}
        className="flex min-w-0 flex-1 items-center gap-2 self-stretch text-left max-[640px]:gap-1.5"
      >
        <Icon name={iconOf(sc)} className="size-(--ico) shrink-0" />
        <span className="min-w-0 flex-1 truncate">{sc.title}</span>
      </button>
      <button
        type="button"
        aria-label={`Close ${sc.title}`}
        title="Close tab"
        onClick={() => run.act.close(sc.id)}
        className={cn(
          "grid size-5 shrink-0 place-items-center rounded-sm opacity-0 hover:bg-muted hover:opacity-100 focus-visible:opacity-60 group-hover/tab:opacity-60 max-[640px]:size-10 max-[640px]:place-items-center max-[640px]:p-0 max-[640px]:opacity-60",
          // On a phone only the tab shown can be closed: the others are for a finger to pick.
          on ? "opacity-60" : "max-[640px]:hidden",
        )}
      >
        <Icon name="x" className="size-(--ico)" />
      </button>
    </div>
  );
}
// The workspace's tab bar: one tab per screen (items side by side count as one), the + menu, Run app, and the split menus.
// A tab or the + is a drop target for a dragged pane header (run-view.ts moves the item).
export function RunTabs() {
  const message = useRunView((s) => s.message),
    open = useRunView((s) => s.screens),
    on = useRunView((s) => s.on),
    split = useRunView((s) => s.split),
    [plus, setPlus] = useState(false);
  const names = numbered(open.map((sc) => sc.title)),
    screens = open.map((sc, i) => ({ ...sc, title: names[i]! }));
  const many = screens.length > FEW_TABS;
  if (message) return <span className="px-3 text-muted-foreground">{message}</span>;
  return (
    <>
      {/* On a phone the tabs scroll in a strip of their own, so + and the buttons after it never leave the screen. */}
      <div
        className={cn(
          "contents max-[640px]:flex max-[640px]:min-w-0 max-[640px]:self-stretch max-[640px]:overflow-x-auto max-[640px]:[scrollbar-width:none]",
          many &&
            "max-[640px]:pr-5 max-[640px]:[mask-image:linear-gradient(to_right,#000_calc(100%-20px),transparent)]",
        )}
      >
        {screens.map((sc, i) => (
          <Tab key={sc.id} sc={sc} on={sc.id === on} next={screens[i + 1]?.id} many={many} />
        ))}
      </div>
      <TabMenu
        tabs={screens.map((sc) => ({ id: sc.id, title: sc.title, icon: iconOf(sc), on: sc.id === on }))}
        onPick={run.act.select}
      />
      <RunAddMenu mode="tab">
        <IconButton
          size="sm"
          icon="plus"
          label="New tab"
          className={cn(
            "self-center",
            // With no tab before it, clear of the bar's rounded corner, its icon where a tab's would be.
            screens.length ? "ml-1" : "ml-2",
            plus && "bg-muted shadow-[inset_0_-2px_0_var(--accent)]",
          )}
          onDragOver={(e) => {
            if (!run.act.dragging()) return;
            e.preventDefault();
            setPlus(true);
          }}
          onDragLeave={() => setPlus(false)}
          onDrop={(e) => {
            e.preventDefault();
            setPlus(false);
            run.act.drop(null);
          }}
        />
      </RunAddMenu>
      <span className="flex-1" />
      <IconButton
        size="sm"
        icon="play"
        label="Run app: start the dev server if it is off and open the app"
        aria-label="Run app"
        onClick={() => run.act.runApp()}
        // With many tabs a phone keeps the room for them: the + menu has it then.
        className={cn("self-center", many && "max-[640px]:hidden")}
      />
      {split && (
        <>
          <RunAddMenu mode="cols">
            <IconButton
              size="sm"
              icon="lcols"
              label="Split right: add to this tab"
              aria-label="Split right"
              className={"self-center max-[640px]:hidden"}
            />
          </RunAddMenu>
          <RunAddMenu mode="rows">
            <IconButton
              size="sm"
              icon="lrows"
              label="Split down: add to this tab"
              aria-label="Split down"
              className={"self-center max-[640px]:hidden"}
            />
          </RunAddMenu>
        </>
      )}
    </>
  );
}
