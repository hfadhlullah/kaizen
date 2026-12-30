// Idea 1, Duet style: Everything and the projects on the left, the chat in the middle, the Tasks pane on the right. On a
// phone the same three are the slide-out menu, the chat and the Tasks tab, and a decision rises over the chat.
import { useEffect, useState } from "react";
import { cn } from "@lib/core";
import { Asked, Mark, WORD, Answers, Body, By, Composer, DragSheet, FloatingBar, Round, Sheet, SheetTitle, useMedia, useNeeds, usePhone } from "@base/bits.tsx";
import { menu0, needs, scene, tab0, task0, useKz } from "@base/data.ts";
import { Chat } from "@base/chat.tsx";
import { Extra, EXTRA } from "@base/extra.tsx";
import { TaskView, Terminals } from "@base/screens.tsx";
import { Find } from "@base/find.tsx";
import { Frame, Now, Pane, Push, Top } from "@base/shell.tsx";
import { Button } from "@web/ui";
import { useOpenName } from "@base/work.tsx";
import { TaskCard } from "./task-card.tsx";
import { TasksPanel } from "./tasks-panel.tsx";
import { Waiting } from "./waiting.tsx";

export function App() {
  const phone = usePhone(), room = useMedia("(min-width:1080px)"), n = useNeeds(), tasks = useKz((s) => s.tasks), about = useKz((s) => s.about);
  const [project, setProject] = useState<string | null>(null), [open, setOpen] = useState<string | null>(task0), [panel, setPanel] = useState(room || !!task0);
  const [tab, setTab] = useState(tab0("chat")), [menu, setMenu] = useState(menu0), [fold, setFold] = useState(false);
  const [up, setUp] = useState<string | null>(["decide", "plan"].includes(scene) ? "dark" : null), deciding = tasks.find((t) => t.id === up && t.ask);
  const look = useKz((s) => !!s.look), asked = useKz((s) => s.asked), name = useOpenName(), jump = useKz((s) => s.jump); // something was opened: go to it, and on a phone let it have the screen
  useEffect(() => { if (jump) (setTab("terminal"), setMenu(false), setUp(null), phone && setOpen(null)); }, [jump]);
  // The run behind the session on screen: the panel button opens it beside the page, and it follows as you change sessions.
  const [beside, setBeside] = useState(false), mine = useKz((s) => s.opens.find((o) => o.id === s.at)?.task), run = tasks.find((t) => t.id === mine), shown = tab === "terminal" && room && (beside || !!open);
  useEffect(() => { if (beside) setOpen(mine ?? null); }, [mine, beside]);
  const flip = () => (shown ? (setBeside(false), setOpen(null)) : room ? setBeside(true) : mine ? show(mine) : pick("tasks"));
  useEffect(() => useKz.setState({ to: null }), [open, tab]);
  const show = (id: string) => {
    const t = tasks.find((x) => x.id === id);
    if (phone && t?.ask && t.ask !== "question") return setUp(id);
    setOpen(id); if (tab === "board" && room) return; setPanel(true); if (!phone) setTab("chat");
  };
  const pick = (t: string) => (setTab(t), setOpen(null), setMenu(false), setProject(null)), choose = (p: string | null) => (setProject(p), setOpen(null), setTab("chat"), setMenu(false));
  const only = project ? (m: { project?: string }) => m.project === project : undefined;
  const chat = <Chat only={only} task={(t) => <TaskCard t={t} onOpen={() => show(t.id)} />} end={(phone || !panel) && !asked && <Waiting project={project} onOpen={show} />} />;
  const list = <TasksPanel project={project} onOpen={show} onClose={phone ? undefined : () => (tab === "terminal" ? flip() : setPanel(false))} />;
  const view = open && <TaskView key={open} id={open} one={tab === "chat" && room && !phone} back={tab === "board" ? "Close the task" : "All tasks"} onBack={() => setOpen(null)} onClose={!phone && room && (tab === "chat" || tab === "terminal") ? () => (tab === "terminal" ? flip() : (setOpen(null), setPanel(false))) : undefined} />;
  const box = <Composer project={project ?? undefined} className={phone ? "mx-4 flex-none" : "mx-auto mb-4 w-[calc(100%-40px)] max-w-[720px] flex-none"} />;
  const side = { on: tab === "chat" ? "all" : tab, onNav: (id: string) => (id === "all" ? choose(null) : pick(id)), project: tab === "chat" ? project : null, onProject: choose, menu, onMenu: setMenu, fold, onFold: setFold, onSearch: () => pick("search"),
    nav: [{ id: "all", label: "Everything", icon: "chat" }, { id: "tasks", label: "Tasks", icon: "bulb", n }, { id: "search", label: "Search", icon: "search", sprite: "i" as const, keys: "Ctrl K" }] };
  const toMsg = (id: string) => (choose(null), setTimeout(() => document.querySelector(`[data-msg="${id}"]`)?.scrollIntoView({ block: "center" }), 80));
  const other = tab === "search" ? <Find onLeave={() => choose(null)} onTask={show} onProject={choose} onMessage={toMsg} /> : tab === "terminal" ? <Terminals point={scene === "point"} /> : EXTRA[tab] ? <Extra tab={tab} bare onTask={show} /> : null;
  if (phone)
    return (
      <Frame {...side} page={<>{open && <Push onBack={() => setOpen(null)}>{view}</Push>}
        <Sheet open={!!deciding && !about && !look} onOpenChange={(o) => !o && setUp(null)}><DragSheet onClose={() => setUp(null)} className="gap-4 px-5 text-[17px]">{deciding && <><By t={deciding} /><SheetTitle className="text-[24px] leading-tight">{deciding.title}</SheetTitle><Asked t={deciding} /><Body t={deciding} /><Answers t={deciding} wide onRevise={() => (setUp(null), setTab("chat"))} /></>}</DragSheet></Sheet></>}
        bar={<FloatingBar on={tab} onPick={(t) => (t === "chat" ? (setTab(t), setOpen(null)) : pick(t))} tabs={[{ id: "chat", label: "Chat", icon: "chat" }, { id: "tasks", label: "Tasks", icon: "bulb", n }, { id: "terminal", label: "Terminal", icon: "term" }]} />}>
        <div role="main" className="flex min-h-0 flex-1 flex-col">{/* the same top row on every page, so the menu is always in the same place */}
          <header className="chrome grid flex-none grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-2 px-4 py-2.5"><Round icon="menu" label="Menu" onClick={() => setMenu(true)} /><div className="flex min-w-0 justify-center">{tab === "chat" && !project ? <Now onOpen={show} /> : <h1 className="truncate text-[17px] font-semibold">{tab === "chat" ? project : tab === "tasks" ? "Tasks" : tab === "search" ? "Search" : (EXTRA[tab] ?? name)}</h1>}</div>{tab !== "search" && <Round icon="search" label="Search" onClick={() => pick("search")} />}</header>
          {tab === "chat" ? <>{chat}{box}</> : tab === "tasks" ? list : <>{tab === "terminal" && run && <button type="button" onClick={() => show(run.id)} className="mx-4 mb-2 flex min-h-11 flex-none items-center gap-3 rounded-[14px] border border-border bg-card px-4 text-left text-[15px]"><Mark t={run} /><span className="min-w-0 flex-1 truncate">{WORD[run.state]}</span><span className="text-muted-foreground">See the task</span></button>}{other}</>}</div>
      </Frame>
    );
  return (
    <Frame {...side} page={(tab === "chat" && panel && room) || shown || (tab === "board" && open && room) ? <Pane label="Tasks">{view || list}</Pane> : undefined}>
      <div role="region" aria-label={project ?? "Everything"} className="flex min-w-0 flex-1 flex-col">
        {tab === "tasks" || (tab === "chat" && panel && !room) ? <div className="mx-auto flex min-h-0 w-full max-w-[820px] flex-1">{view || (tab === "tasks" ? <TasksPanel project={null} onOpen={setOpen} /> : list)}</div>
          : <><Top fold={fold} onFold={setFold} title={tab === "chat" ? (project ?? "Everything") : tab === "search" ? "Search" : (EXTRA[tab] ?? name)} onOpen={show} right={(tab === "terminal" ? !shown : tab === "chat" && !panel) && <Button className="press" onClick={() => (tab === "terminal" ? flip() : setPanel(true))}>Tasks{!!n && <span aria-label={`${n} need you`} className="min-w-5 rounded-full bg-foreground px-1.5 text-xs font-semibold tabular-nums text-background">{n}</span>}</Button>} />{other ?? <>{chat}{box}</>}</>}
      </div>
    </Frame>
  );
}
