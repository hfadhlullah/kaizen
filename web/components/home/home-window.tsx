import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { cn, isPhone } from "@lib/core";
import {
  TAB_DRAG,
  draggedHomeKey,
  draggedKind,
  giveToHome,
  homeDragId,
  leaves,
  rects,
  setDragging,
  staysPut,
  useLayout,
} from "@lib/run";
import { useServer } from "@lib/server";
import { numbered } from "@lib/shared";
import {
  BUTTON_AT,
  closeAllHome,
  closeHomePane,
  closeHomeTab,
  dockCss,
  focusHomePane,
  homeItems,
  type HomeShell,
  AGENT_MARKS,
  refreshHomeWs,
  saveDockW,
  saveHomePanes,
  selectHomeTab,
  setDock,
  setDockW,
  showHomeWs,
  showMoved,
  sizeHomePanes,
  toggleHome,
  toggleMax,
  useFloatDrag,
  useHomeKeys,
  useHomeWs,
  WINDOW_AT,
} from "@lib/home";
import { IconButton, TabMenu } from "@components/shared";
import { Icon, Tooltip, TooltipContent, TooltipTrigger } from "@web/ui";
import { BrowserPane, EditorPane, TerminalPane } from "@components/panes";
import { PaneGutter } from "@components/run";
import { useGuests, type Guest } from "@lib/tabs";
import { HomeWsAdd } from "./home-ws-add.tsx";

const barBtn =
  "grid size-(--btn-xs) place-items-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground max-[640px]:size-10";

function BarButton({
  label,
  onClick,
  children,
  className,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" aria-label={label} onClick={onClick} className={cn(barBtn, className)}>
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
// The bar's own small glyphs (minimize, maximize, close), drawn as the old window drew them.
const glyph = "size-(--ico) fill-none stroke-current stroke-2 [stroke-linecap:round]";

const KIND: Record<string, string> = { editor: "pen", local: "link", note: "note" };
const iconOf = (t?: HomeShell) =>
  t?.guest ? (KIND[t.guest.kind] ?? "note") : t?.agent && AGENT_MARKS.includes(t.agent) ? t.agent : "term";
// A tab that came from a workspace: its own Editor, Browser or note, on that workspace's files.
function GuestPane({ g, live, shown }: { g: Guest; live: boolean; shown: boolean }) {
  if (g.kind === "editor") return <EditorPane id={g.id} wsk={g.wsk} ws={g} live={live} shown={shown} />;
  if (g.kind === "local") return <BrowserPane wsk={g.wsk} live={live} shown={shown} />;
  return (
    <iframe
      className="rframe"
      title={g.title}
      src={`/notebook?dir=${encodeURIComponent(g.dir)}&note=${encodeURIComponent(g.note ?? "")}&embed=1`}
    />
  );
}

const pct = (v: number) => `${v * 100}%`;
// The shown tab's panes, each placed by its rectangle in the tab's layout, so a split or a resize never reconnects one. An
// Editor, Browser or note of another tab stays in the page, hidden, also while the window is minimized: taken down it would
// lose its place, and a page its state. A terminal is only mounted while it shows.
function HomePanes({ tabs, open }: { tabs: HomeShell[]; open: boolean }) {
  const sc = useHomeWs((s) => s.screens.find((x) => x.id === s.on)),
    box = useRef<HTMLDivElement>(null),
    order = useRef<string[]>([]),
    { panes, guts } = useMemo(() => (sc ? rects(sc.tree) : { panes: {}, guts: [] }), [sc?.tree]);
  // A closed pane took the cursor with it: it goes to the pane now in focus. So does an ask from the keyboard.
  const count = Object.keys(panes).length,
    cursor = useHomeWs((s) => s.cursor),
    had = useRef({ count, cursor });
  useEffect(() => {
    if (count < had.current.count || cursor !== had.current.cursor)
      box.current
        ?.querySelector<HTMLElement>(
          `[data-pane="${sc?.focus}"] .xterm-helper-textarea, [data-pane="${sc?.focus}"] .cm-content`,
        )
        ?.focus({ preventScroll: true });
    had.current = { count, cursor };
  }, [count, cursor]);
  if (!sc) return null;
  // Kept in the order they first showed: React moving one in the page would redraw its terminal.
  const here = open ? leaves(sc.tree) : [],
    ids = [...here, ...tabs.filter((t) => t.guest && !here.includes(t.key)).map((t) => t.key)];
  order.current = [...order.current.filter((k) => ids.includes(k)), ...ids.filter((k) => !order.current.includes(k))];
  const split = here.length > 1;
  return (
    <div ref={box} className="relative min-h-0 flex-1">
      {order.current.map((k) => {
        const shown = here.includes(k),
          r = shown ? panes[k] : undefined,
          t = tabs.find((x) => x.key === k),
          title = t?.title ?? "";
        return (
          <section
            key={k}
            data-pane={k}
            aria-label={title}
            onFocusCapture={() => focusHomePane(k)}
            onPointerDown={() => focusHomePane(k)}
            hidden={!r}
            style={r && { left: pct(r.l), top: pct(r.t), width: pct(r.w), height: pct(r.h) }}
            className={cn(
              "absolute min-h-0 min-w-0 flex-col",
              r ? "flex" : "hidden",
              t?.guest && "bg-background",
              split &&
                sc.focus === k &&
                "after:pointer-events-none after:absolute after:inset-0 after:z-3 after:shadow-[inset_0_0_0_1px_var(--ring-soft)] after:content-['']",
            )}
          >
            {split && (
              <header className="flex h-(--pane-h) flex-none items-center gap-1.5 pr-1.5 pl-2.5 text-[11px] text-muted-foreground">
                <span className="min-w-0 flex-1 truncate">{title}</span>
                <button
                  type="button"
                  aria-label={`Close ${title}`}
                  title="Close"
                  onClick={() => void closeHomePane(k)}
                  className="grid size-5 flex-none place-items-center rounded-sm opacity-60 hover:bg-muted hover:opacity-100"
                >
                  <Icon name="x" className="size-(--ico)" />
                </button>
              </header>
            )}
            {t?.guest ? (
              <GuestPane g={t.guest} live={open} shown={shown} />
            ) : (
              <TerminalPane
                sessionKey={k}
                focus={sc.focus === k}
                onEnd={() => void refreshHomeWs()}
                className="p-[8px_4px_4px_10px] [&_.xterm]:h-full [&_.xterm-viewport]:bg-transparent!"
              />
            )}
          </section>
        );
      })}
      {(open ? guts : []).map((g) => (
        <PaneGutter
          key={g.path.join(".") + "/" + g.i}
          g={g}
          box={() => box.current!.getBoundingClientRect()}
          onSize={(f) => sizeHomePanes(sc.id, g.path, g.i, f)}
          onDone={saveHomePanes}
        />
      ))}
    </div>
  );
}

// A workspace tab is being dragged: which one, and why it cannot come here when it cannot.
function useIncoming() {
  const id = useLayout((s) => s.dragging);
  return !id || draggedHomeKey(id) || isPhone() ? null : { id, why: staysPut(draggedKind(id)) };
}
const bring = (id: string, right: boolean) =>
  void giveToHome(id).then((key) => {
    if (!key) return;
    if (right) (setDock(true), showHomeWs("open"));
    showMoved(key, right);
  });
// Over the whole open window while a workspace tab is dragged: a terminal or a frame below would keep the drop to itself.
function DropHere() {
  const drop = useIncoming(),
    [over, setOver] = useState(false);
  useEffect(() => setOver(false), [!drop]);
  if (!drop) return null;
  return (
    <div
      data-drop="home"
      onDragOver={(e) => {
        if (!drop.why) e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(null);
        bring(drop.id, false);
      }}
      className={cn(
        "absolute inset-0 z-4 grid place-items-center rounded-lg border-2 border-transparent text-sm",
        over && "border-primary bg-primary/15",
      )}
    >
      {over && <span className="rounded-md bg-card px-3 py-1.5 shadow-md">{drop.why ?? "Move here"}</span>}
    </div>
  );
}
// The right edge of the page while a workspace tab is dragged: let go and it opens on the right. With nothing docked there the
// window docks with that tab first, Home's own after it; docked already (`there`), it becomes one more tab.
function RightEdge({ width, there }: { width: string; there: boolean }) {
  const drop = useIncoming(),
    [over, setOver] = useState(false);
  useEffect(() => setOver(false), [!drop]);
  if (!drop) return null;
  return (
    <>
      <div
        data-drop="right"
        onDragOver={(e) => {
          if (!drop.why) e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(null);
          bring(drop.id, !there);
        }}
        className="fixed inset-y-0 right-0 z-36 w-14"
      />
      {over && (
        <div
          aria-hidden="true"
          style={{ width }}
          className="pointer-events-none fixed inset-y-2 right-2 z-34 grid place-items-center rounded-lg border-2 border-primary bg-primary/15 text-sm"
        >
          <span className="rounded-md bg-card px-3 py-1.5 shadow-md">{drop.why ?? "Open on the right"}</span>
        </div>
      )}
    </>
  );
}

// The docked window's left edge: drag it to share the width with the page.
function DockGrip({ win }: { win: React.RefObject<HTMLElement | null> }) {
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const right = win.current!.getBoundingClientRect().right;
    const move = (m: PointerEvent) => setDockW(Math.max(360, Math.min(innerWidth * 0.65, right - m.clientX))),
      up = () => {
        removeEventListener("pointermove", move);
        removeEventListener("pointerup", up);
        removeEventListener("pointercancel", up);
        document.body.classList.remove("rdrag");
        saveDockW();
      };
    document.body.classList.add("rdrag"); // frames under the pointer do not take the moves
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the Home window"
      onPointerDown={down}
      className="absolute inset-y-0 left-0 z-3 w-1.5 cursor-col-resize touch-none hover:bg-border"
    />
  );
}

// The panel over the board: a header (drag it by the empty part) with a tab per Home terminal, then the terminal of the
// tab shown. It stays in the page when minimized or closed, so its spot and size are kept; the terminal is only
// mounted while it is open. Docked (its button, or a drag to the right edge of the page) it stands beside the page, which makes
// room for it (html.hdock, board.css). On a phone it is full screen, with no drag, split, dock or maximize; on its side a phone is wide
// enough for the window, and then it docks too.
export function HomeWindow() {
  const s = useHomeWs(),
    el = useRef<HTMLElement>(null),
    shells = useServer((x) => x.shells),
    hosted = useGuests((x) => x.list),
    tabs = homeItems(shells, s.ending, hosted),
    open = s.st === "open",
    docked = s.dock && !s.max && !isPhone(),
    [hint, setHint] = useState(false),
    drag = useFloatDrag(
      el,
      WINDOW_AT,
      Math.min(760, innerWidth - 32),
      (e) => isPhone() || s.max || !!(e.target as Element).closest("button,summary,[draggable=true]"),
      {
        over: setHint,
        drop: () => setDock(true),
        leave: () => docked && (setDock(false), true),
      },
    );
  useHomeKeys(open);
  // The page beside a docked window ends where the window starts.
  useEffect(() => {
    const root = document.documentElement;
    if (!open || !docked) return;
    root.classList.add("hdock");
    root.style.setProperty("--home-dock", dockCss(s.dockW));
    return () => root.classList.remove("hdock");
  }, [open, docked, s.dockW]);
  // Read in capture, before a focused terminal sends the keys to its agent.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // AltGr reads as Ctrl+Alt on Windows: AltGr+A types a letter (ą) on some layouts, so it is left alone.
      if (
        !e.ctrlKey ||
        !e.altKey ||
        e.shiftKey ||
        e.metaKey ||
        e.code !== "KeyA" ||
        e.getModifierState?.("AltGraph") ||
        isPhone()
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      toggleHome();
    };
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  }, []);
  const panes = s.screens.map((sc) => leaves(sc.tree).flatMap((k) => tabs.find((t) => t.key === k) ?? [])),
    names = numbered(panes.map((ts) => ts.map((x) => x.title).join(" | "))),
    bar = s.screens.map((sc, i) => ({ key: sc.id, icon: iconOf(panes[i]![0]), title: names[i]!, item: sc.focus }));
  return (
    <>
      <RightEdge width={dockCss(s.dockW)} there={open && docked} />
      {hint && (
        // Where the window goes when it is let go here.
        <div
          aria-hidden="true"
          style={{ width: dockCss(s.dockW) }}
          className="pointer-events-none fixed inset-y-2 right-2 z-34 rounded-lg border-2 border-primary bg-primary/15"
        />
      )}
      <section
        ref={el}
        data-home
        aria-label="Home workspace"
        hidden={!open}
        style={
          drag.at && !s.max && !docked ? { left: drag.at.x, top: drag.at.y, right: "auto", bottom: "auto" } : undefined
        }
        className={cn(
          open ? "flex" : "hidden",
          // The desktop app's title bar (the page headers and tab bar) is a window drag region, which swallows clicks under it
          // whatever sits on top; dragged up there, the window must cut itself out of that region.
          "[-webkit-app-region:no-drag]",
          "fixed right-4 bottom-[calc(var(--foot-h,0px)+16px)] z-35 h-[min(480px,calc(100vh-96px))] max-h-[calc(100vh-16px)] min-h-[220px] w-[min(760px,calc(100vw-32px))] max-w-[calc(100vw-16px)] min-w-[360px] resize flex-col overflow-hidden rounded-lg border border-border bg-card text-foreground shadow-[var(--shadow-2),0_18px_48px_-12px_var(--shade)]",
          s.max && "inset-2! h-auto! max-h-none! w-auto! max-w-none! resize-none",
          docked &&
            "inset-y-2! right-2! bottom-2! left-auto! h-auto! max-h-none! w-(--home-dock)! max-w-none! resize-none shadow-none",
          // Its own fixed box, so it fits itself above the soft keyboard (lib/terminal/viewport sets these while that is up).
          "max-[640px]:in-[.term-keyboard]:pb-0!",
          "max-[640px]:inset-x-0! max-[640px]:top-[var(--term-viewport-top,0px)]! max-[640px]:bottom-auto! max-[640px]:z-45 max-[640px]:h-[var(--term-viewport-height,100%)]! max-[640px]:max-h-none! max-[640px]:min-h-0 max-[640px]:w-auto! max-[640px]:max-w-none! max-[640px]:min-w-0 max-[640px]:resize-none max-[640px]:rounded-none max-[640px]:border-0 max-[640px]:pt-[env(safe-area-inset-top)] max-[640px]:pb-[env(safe-area-inset-bottom)] max-[640px]:shadow-none",
        )}
      >
        {docked && <DockGrip win={el} />}
        {open && <DropHere />}
        <header
          onPointerDown={drag.onPointerDown}
          className="flex h-(--tabbar) flex-none cursor-default touch-none items-center gap-1.5 border-b border-border pr-1.5 pl-3 select-none max-[640px]:h-12 max-[640px]:cursor-default max-[640px]:pr-1 max-[640px]:pl-3"
        >
          <Icon name="home" className="size-(--ico) flex-none stroke-[1.8] text-muted-foreground" />
          <span className="sr-only">Home</span>
          <div
            role="tablist"
            aria-label="Home terminals"
            className="ml-1.5 flex min-w-0 self-stretch overflow-x-auto overflow-y-hidden [scrollbar-width:none]"
          >
            {bar.map((t) => {
              const cur = s.on;
              return (
                <div
                  key={t.key}
                  role="presentation"
                  // Dragged onto the workspace's tabs, its + or a pane's edge, it moves there (lib/run/tab-move.ts).
                  draggable={!isPhone()}
                  onDragStart={(e) => {
                    setDragging(homeDragId(t.item));
                    e.dataTransfer.setData(TAB_DRAG, t.item);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => setDragging(null)}
                  className={cn(
                    "group flex max-w-[220px] min-w-[120px] flex-none items-center gap-2 pr-1.5 pl-3 text-base max-[640px]:max-w-40 max-[640px]:min-w-0 max-[640px]:pr-1 max-[640px]:pl-2.5",
                    t.key === cur
                      ? "text-strong shadow-[inset_0_-2px_var(--ink-hi)]"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={t.key === cur}
                    title={t.title}
                    onClick={() => selectHomeTab(t.key)}
                    className="flex h-full min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <Icon name={t.icon} className="size-(--ico-s) flex-none" />
                    <span className="min-w-0 flex-1 truncate">{t.title}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Close ${t.title}`}
                    title="Close tab"
                    onClick={() => void closeHomeTab(t.key)}
                    className={cn(
                      "grid size-5 flex-none place-items-center rounded-sm opacity-0 group-hover:opacity-60 hover:bg-muted hover:opacity-100 max-[640px]:size-10",
                      t.key === cur ? "opacity-60" : "max-[640px]:hidden",
                    )}
                  >
                    <Icon name="x" className="size-(--ico)" />
                  </button>
                </div>
              );
            })}
          </div>
          <TabMenu
            tabs={bar.map((t) => ({
              id: t.key,
              title: t.title,
              icon: t.icon,
              on: t.key === s.on,
            }))}
            onPick={selectHomeTab}
          />
          <HomeWsAdd />
          <span className="flex-1" />
          {!!tabs.length && (
            <>
              <HomeWsAdd mode="cols" />
              <HomeWsAdd mode="rows" />
            </>
          )}
          <IconButton
            size="sm"
            icon={docked ? "float" : "dockr"}
            label={docked ? "Float over the page" : "Dock to the right"}
            onClick={() => setDock(!docked)}
            className="max-[640px]:hidden"
          />
          <BarButton
            label={isPhone() ? "Minimize (agents keep running)" : "Minimize to the sidebar"}
            onClick={() => showHomeWs(isPhone() ? "closed" : "min", !isPhone())}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className={glyph}>
              <path d="M5 18h14" />
            </svg>
          </BarButton>
          <BarButton label={s.max ? "Restore size" : "Maximize"} onClick={toggleMax} className="max-[640px]:hidden">
            <svg viewBox="0 0 24 24" aria-hidden="true" className={glyph}>
              <rect x="5" y="5" width="14" height="14" rx="2" />
            </svg>
          </BarButton>
          <BarButton
            label="Close the Home workspace"
            onClick={() => void closeAllHome()}
            className="max-[640px]:size-10"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className={glyph}>
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </BarButton>
        </header>
        <div className={cn("flex min-h-0 flex-1 flex-col", tabs.length ? "bg-(--term-bg,var(--bg))" : "bg-background")}>
          {tabs.length ? (
            <HomePanes tabs={tabs} open={open} />
          ) : !open ? null : (
            <p className="m-auto text-sm text-muted-foreground">No terminals. Start an agent or a shell with +.</p>
          )}
        </div>
      </section>
    </>
  );
}

// The round button at the bottom right while the window is not open: it opens it, and it drags like the window does.
export function HomeWsButton() {
  const open = useHomeWs((s) => s.st === "open"),
    el = useRef<HTMLButtonElement>(null),
    drag = useFloatDrag(el, BUTTON_AT, 40, () => false);
  return (
    <button
      ref={el}
      type="button"
      hidden={open}
      title="Home workspace (Ctrl+Alt+A)"
      aria-label="Home workspace"
      onPointerDown={drag.onPointerDown}
      onClick={() => !drag.wasDrag() && toggleHome()}
      style={drag.at ? { left: drag.at.x, top: drag.at.y, right: "auto", bottom: "auto" } : undefined}
      className={cn(
        "fixed right-4 bottom-[calc(var(--foot-h,0px)+16px)] z-34 size-10 touch-none place-items-center rounded-full border border-border bg-card text-foreground shadow-md hover:bg-[color-mix(in_srgb,var(--bg-2)_85%,var(--ink))] hover:text-strong max-[640px]:hidden!",
        open ? "hidden" : "grid",
      )}
    >
      <Icon sprite="r" name="term" className="size-[18px] fill-none stroke-current stroke-2" />
    </button>
  );
}
