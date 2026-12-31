// The Simple view: Everything and the projects on the left, one chat in the middle, the Tasks pane on the right. On a phone
// the same three are the slide-out menu, the chat and the Tasks tab, and a decision rises over the chat.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AskHost, DictationLive } from "@components/shared";
import { WsMenu } from "@components/project";
import { FileViewer, KeyHint } from "@components/run";
import { UpdateCard } from "@components/settings";
import { Sprite } from "@components/shell";
import {
  Answers,
  Asked,
  Board,
  Body,
  By,
  Chat,
  Composer,
  Count,
  DragSheet,
  EXTRA,
  Find,
  FloatingBar,
  Frame,
  Icebox,
  Look,
  Now,
  Older,
  Pane,
  Push,
  Round,
  Settings,
  TasksPanel,
  TaskView,
  ProjectAbout,
  Terminals,
  Top,
  Unfold,
  Vault,
  Waiting,
  useMedia,
  useNarrow,
  useOpenName,
} from "@components/simple";
import { setPortalRoot } from "@lib/core";
import { checkUpdate, loadWhatsNew } from "@lib/settings";
import { useShell } from "@lib/shell";
import {
  askOf,
  goTab,
  HOME,
  isIn,
  needsYou,
  openItem,
  openPlace,
  projectName,
  setSimple,
  useDetail,
  useOnScreen,
  useSimple,
  useView,
  type Item,
} from "@lib/simple";
import { Button, Sheet, SheetTitle, Toaster, TooltipProvider } from "@web/ui";

/** The phone's decision over the chat: the request, what came of it, and the answers. */
function Decide({ i, onClose }: { i: Item; onClose: () => void }) {
  const d = useDetail(i);
  return (
    <DragSheet onClose={onClose} className="gap-4 px-5 text-[17px]">
      <By i={i} />
      <SheetTitle className="text-[24px] leading-tight">{i.title}</SheetTitle>
      <Asked i={i} d={d} />
      <Body i={i} d={d} />
      <Answers i={i} d={d} wide onRevise={() => (onClose(), setSimple({ tab: "chat" }))} />
      <Button className="press h-11 flex-none" onClick={() => (onClose(), openItem(i.key))}>
        See the task
      </Button>
    </DragSheet>
  );
}
function Pages() {
  const phone = useNarrow(),
    room = useMedia("(min-width:1080px)"),
    { tab, project, home, open, panel, look, fold } = useSimple(),
    { items } = useView(),
    at = useOnScreen(phone),
    name = useOpenName(),
    [up, setUp] = useState<string | null>(null),
    [jump, setJump] = useState<string | null>(null),
    [opened, setOpened] = useState<string | null>(null),
    [beside, setBeside] = useState(false),
    // The chat and the terminals are one project's: what they count and list is that project's too.
    place = tab === "chat" || tab === "terminal" ? project : "",
    waitingTasks = items.filter((i) => i.task && needsYou(i)),
    waits = waitingTasks.filter((i) => isIn(i, place)).length,
    task = items.find((i) => i.key === open),
    deciding = items.find((i) => i.key === up && askOf(i));
  // Each place has its own chat.
  useEffect(() => {
    let on = true;
    void openPlace(project).then(() => on && setOpened(project));
    return () => {
      on = false;
    };
  }, [project]);
  useEffect(() => setJump(null), [project, tab === "chat"]);
  // The task behind the session on screen: the Tasks button opens it beside the page, and it follows as you change sessions.
  const run = items.find((i) => i.task && i.key === at?.item),
    mine = run?.key ?? null,
    // Home is outside every project: it has no tasks, so no list beside it.
    side = tab === "terminal" && !home && room && (beside || !!open);
  useEffect(() => {
    if (beside && tab === "terminal" && !home) setSimple({ open: mine });
  }, [mine, beside, tab, home]);
  const flip = () => {
    if (side) (setBeside(false), setSimple({ open: null }));
    else if (room) setBeside(true);
    else if (run) show(run);
    else goTab("tasks");
  };
  const show = (i: Item, step?: string) => {
    const ask = askOf(i);
    if (phone && !step && ["plan", "result", "explore"].includes(ask ?? "")) return setUp(i.key);
    if (!phone && !(tab === "board" && room) && !(tab === "terminal" && room)) setSimple({ tab: "chat" });
    openItem(i.key, step);
  };
  // The pill at the top leads to the task's card in the chat, where it can be answered, or to its page when it has none here.
  const inChat = useRef<string[]>([]),
    find = (i: Item) => (tab === "chat" && !open && inChat.current.includes(i.key) ? setJump(i.key) : show(i));
  const back = () => setSimple({ open: null, to: null }),
    fresh = opened === project,
    list = (
      <TasksPanel
        project={place}
        onOpen={(i) => (tab === "tasks" && !phone ? openItem(i.key) : show(i))}
        onClose={
          phone || tab === "tasks" ? undefined : () => (tab === "terminal" ? flip() : setSimple({ panel: false }))
        }
      />
    ),
    view = task && (
      <TaskView
        key={task.key}
        i={task}
        one={tab === "chat" && room && !phone}
        back={tab === "board" ? "Close the task" : "All tasks"}
        onBack={() => (tab === "terminal" && beside ? flip() : back())}
        onClose={
          !phone && room && (tab === "chat" || tab === "terminal")
            ? () => (tab === "terminal" ? flip() : setSimple({ open: null, to: null, panel: false }))
            : undefined
        }
      />
    ),
    chat = (
      <>
        <Chat
          project={project}
          opened={fresh}
          jump={jump}
          onJumped={() => setJump(null)}
          shown={inChat}
          onOpen={show}
          end={(phone || !panel) && <Waiting project={project} onOpen={show} />}
        />
        <Composer
          project={project}
          chatReady={fresh}
          className={phone ? "mx-4 flex-none" : "mx-auto mb-4 w-[calc(100%-40px)] max-w-[720px] flex-none"}
        />
      </>
    );
  const other: Record<string, () => ReactNode> = {
      search: () => (
        <Find
          onLeave={() => goTab("chat")}
          onTask={show}
          onMessage={(k) => (goTab("chat"), setTimeout(() => setJump(k)))}
        />
      ),
      board: () => (phone ? list : <Board onTask={show} />),
      notes: () => <Vault />,
      icebox: () => <Icebox />,
      older: () => <Older />,
      settings: () => (
        <div className="min-h-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
          <Settings />
        </div>
      ),
    },
    // A page rises in as it opens, as the chat's messages do.
    rise = (draw: () => ReactNode) => (
      <div key={tab} className="in-up flex min-h-0 flex-1 flex-col">
        {draw()}
      </div>
    ),
    title =
      tab === "chat"
        ? project
          ? projectName(project)
          : "Everything"
        : tab === "tasks"
          ? "Tasks"
          : tab === "search"
            ? "Search"
            : (EXTRA[tab] ?? (home ? "Home" : project ? projectName(project) : name));
  // Terminals stay drawn once opened: leaving the page neither ends a session nor reloads a page in it.
  const seen = useRef(false);
  if (tab === "terminal") seen.current = true;
  const tasksButton = (tab === "terminal" ? !side && !home : tab === "chat" && !panel) && (
    <Button className="press" onClick={() => (tab === "terminal" ? flip() : setSimple({ panel: true }))}>
      Tasks
      <Count n={waits} />
    </Button>
  );
  const terms = seen.current && (
    <div className={tab === "terminal" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
      {phone ? (
        <Terminals project={home ? HOME : project} />
      ) : (
        <Terminals
          project={home ? HOME : project}
          start={
            <>
              <h1 className="sr-only">{title}</h1>
              <Unfold className="ml-3" />
            </>
          }
          end={tasksButton && <span className="ml-2 flex-none">{tasksButton}</span>}
        />
      )}
    </div>
  );
  if (phone)
    return (
      <Frame
        over={!!task || !!look}
        page={
          <>
            <Push>{task && view}</Push>
            <Look />
            <Sheet open={!!deciding && !look} onOpenChange={(o) => !o && setUp(null)}>
              {deciding && <Decide i={deciding} onClose={() => setUp(null)} />}
            </Sheet>
          </>
        }
        // An open terminal gets the whole page; the menu leads to the chat and the tasks.
        bar={
          !(tab === "terminal" && at && name === "Terminal") && (
            <FloatingBar
              on={tab}
              onPick={(t) => (t === "chat" ? setSimple({ tab: "chat", open: null }) : goTab(t as "tasks"))}
              tabs={[
                { id: "chat", label: "Chat", icon: "chat" },
                { id: "tasks", label: "Tasks", icon: "bulb", n: waitingTasks.length },
                { id: "terminal", label: "Terminal", icon: "term" },
              ]}
            />
          )
        }
      >
        <div role="main" className="flex min-h-0 flex-1 flex-col">
          {/* the same top row on every page, so the menu is always in the same place */}
          <div className="chrome grid flex-none grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-2 px-4 py-2.5">
            <Round icon="menu" label="Menu" onClick={() => setSimple({ menu: true })} />
            <div className="flex min-w-0 items-center justify-center gap-2">
              {tab === "chat" && !project ? (
                <Now onOpen={find} />
              ) : (
                <h1 className="truncate text-[17px] font-semibold">{title}</h1>
              )}
            </div>
            {tab !== "search" && (
              <Round corner icon="search" sprite="i" label="Search" onClick={() => goTab("search")} />
            )}
          </div>
          {tab === "chat" ? chat : tab === "tasks" ? list : other[tab] && rise(other[tab])}
          {terms}
        </div>
      </Frame>
    );
  const middle = tab === "tasks" || (tab === "chat" && (panel || task) && !room);
  return (
    <Frame
      page={
        <Pane label="Tasks" still={tab === "terminal"}>
          {((tab === "chat" && panel && room) || side || (tab === "board" && task && room)) && (view || list)}
        </Pane>
      }
    >
      <div role="region" aria-label={title} className="flex min-w-0 flex-1 flex-col">
        {/* a terminal's tabs are its top line */}
        {!middle && tab !== "terminal" && <Top title={title} project={place} onOpen={find} right={tasksButton} />}
        {middle ? (
          <div className="flex min-h-0 w-full flex-1 flex-col">
            {fold && <Top title="" onOpen={find} />}
            <div className="flex min-h-0 flex-1">{view || list}</div>
          </div>
        ) : tab === "chat" ? (
          chat
        ) : tab === "board" && task && !room ? (
          view
        ) : (
          other[tab] && rise(other[tab])
        )}
        {terms}
      </div>
    </Frame>
  );
}

export function SimpleApp() {
  const dark = useShell((s) => s.dark);
  // Hourly so a page left open still hears of a release.
  useEffect(() => {
    void checkUpdate();
    void loadWhatsNew();
    const t = setInterval(checkUpdate, 3600_000);
    return () => clearInterval(t);
  }, []);
  return (
    <TooltipProvider>
      <Sprite />
      <div className="kz-ui flex h-full w-full overflow-hidden bg-background text-foreground max-[640px]:flex-col">
        <Pages />
      </div>
      <DictationLive />
      {/* where every popup, menu, dialog and toast is drawn, as in the board (pages/board/portal.tsx) */}
      <div id="kz-portal" className="kz-ui" ref={setPortalRoot}>
        <div>
          <Toaster theme={dark ? "dark" : "light"} />
        </div>
        <div>
          <AskHost />
          <FileViewer />
          <KeyHint plain />
          <WsMenu />
          <ProjectAbout />
          <UpdateCard />
        </div>
      </div>
    </TooltipProvider>
  );
}
