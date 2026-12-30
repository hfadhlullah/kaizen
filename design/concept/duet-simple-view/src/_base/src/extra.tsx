// The quiet pages behind the menu's "…": the icebox, older chats and Settings.
import { useState } from "react";
import { Button, Icon } from "@web/ui";
import { usePhone } from "./bits.tsx";
import { Bubble } from "./chat.tsx";
import { Settings } from "./settings.tsx";
import { dropIdea, keepIdea, promote, scene, useKz } from "./data.ts";

import { Board, NotesPage } from "./pages.tsx";
import { Full } from "./run.tsx";

/** The pages behind the three dots. The Board needs a wide screen, so a phone does not list it. */
export const EXTRA: Record<string, string> = { board: "Board", notes: "Notes", icebox: "Icebox", older: "Older chats", settings: "Settings" };
const OLD = [["Loyalty points, worth it?", "kedai-web", "Mon", "Would loyalty points bring people back?", "Only if a visit happens at least twice a month. Yours do, so a simple stamp card is worth trying first."], ["Name for the new API", "orders-api", "Sun", "Is orders-api a good name?", "Yes. It says what it holds, and nothing else uses it."]];
export function Extra({ tab, bare, onTask = () => {} }: { tab: string; bare?: boolean; onTask?: (id: string) => void }) {
  const phone = usePhone(), ideas = useKz((s) => s.ideas), gone = useKz((s) => s.gone), [v, setV] = useState(""), [open, setOpen] = useState(scene === "older" ? 0 : -1);
  if (tab === "board") return <Board onTask={onTask} />;
  if (tab === "notes") return <NotesPage />;
  if (tab === "settings") return <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[env(safe-area-inset-bottom)]">{phone && !bare && <h1 className="px-1 pb-4 text-[28px] font-bold">Settings</h1>}<Settings /></div>;
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-[720px] flex-1 flex-col gap-1 overflow-y-auto px-4 py-3 text-[15px] max-[640px]:text-[17px]">
      {phone && !bare && <h1 className="px-1 pb-2 text-[28px] font-bold">{EXTRA[tab]}</h1>}
      {tab === "icebox" ? <>
        <form onSubmit={(e) => { e.preventDefault(); if (v.trim()) (keepIdea(v.trim()), setV("")); }} className="mb-3 flex h-12 flex-none items-center rounded-[14px] border border-border bg-card px-4 focus-within:border-muted-foreground"><input value={v} onChange={(e) => setV(e.target.value)} aria-label="Save for later" placeholder="An idea or a link for later" className="min-w-0 flex-1 bg-transparent outline-none max-[640px]:text-[17px]" /></form>
        <Full>Sources, collections, snooze and replies</Full>
        {ideas.map((x) => <div key={x} className="flex min-h-14 flex-none items-center gap-2 border-b border-border/60 px-1"><span className="min-w-0 flex-1">{x}</span><Button className="press max-[640px]:h-11" onClick={() => promote(x)}>Make task</Button><Button variant="ghost" className="press max-[640px]:h-11" onClick={() => dropIdea(x)}>Dismiss</Button></div>)}
        {!ideas.length && <p className="px-1 text-muted-foreground">Nothing saved.</p>}
        {gone && <p role="status" className="flex items-center gap-3 px-1 pt-2 text-[14px]">{gone.made ? "Added to To do" : "Dismissed"}<Button className="press" onClick={gone.back}>Undo</Button></p>}
      </> : OLD.map(([title, project, day, q, a], i) => <div key={title} className="flex-none border-b border-border/60"><button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)} className="flex min-h-14 w-full items-center gap-3 px-1 text-left"><Icon name="ask" className="size-4 flex-none text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{title}</span><span className="text-[13px] text-muted-foreground">{project}, {day}</span></button>{open === i && <div className="flex flex-col gap-2 pb-4"><Bubble from="you">{q}</Bubble><Bubble from="kaizen">{a}</Bubble></div>}</div>)}
    </div>
  );
}
