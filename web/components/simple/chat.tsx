// The chat: what was said and the tasks it is about, in the order it happened. It never moves what you are reading.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { QueuedMessages } from "@components/shared";
import { cn } from "@lib/core";
import { send, useHome } from "@lib/home";
import { readAnswer, timeline, useEmptyJoke, useView, type Item } from "@lib/simple";
import { Button, Icon, Skeleton } from "@web/ui";
import { Said, yours } from "./bubble.tsx";
import { TaskCard } from "./task-card.tsx";

export const Loading = () => (
  <div aria-busy="true" aria-label="Loading" className="flex flex-1 flex-col justify-end gap-3 px-4 pb-4">
    <Skeleton className="h-10 w-3/5 rounded-[18px]" />
    <Skeleton className="h-24 w-4/5 rounded-[18px]" />
    <Skeleton className="h-10 w-2/5 self-end rounded-[18px]" />
    <Skeleton className="h-16 w-3/5 rounded-[18px]" />
  </div>
);
const START = ["What is waiting for me?", "Explain a project to me", "What changed this week?"];
const CHAT_JOKES = [
  "No job today, boss? I was about to put the kettle on.",
  "This chat is so quiet, I can hear the backlog thinking.",
  "I’ve cleared my calendar for whichever idea you had in the shower.",
  "I’m ready for a small task with a surprisingly long backstory.",
  "If this is a meeting, I vote to end it early.",
  "I had a great opening line, but it’s still in review.",
  "The first message gets the best seat in the chat.",
  "The backlog said it would give us a minute.",
  "I can start with a plan, or we can stare at this very tidy chat.",
  "This is the only chat where “quick question” can become a project.",
  "I brought zero slides. We’re already ahead of most meetings.",
  "I’ve done all the prep. In this case, that means opening the chat.",
] as const;
const DAY = 864e5;
const LOADED = Date.now();
const when = (at: number) => {
  const d = new Date(at),
    t = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return new Date().toDateString() === d.toDateString()
    ? t
    : `${d.toLocaleDateString([], Date.now() - at < 6 * DAY ? { weekday: "long" } : { day: "numeric", month: "short" })}, ${t}`;
};
export function Chat({
  project,
  opened,
  onOpen,
  end,
  jump,
  onJumped,
  shown,
}: {
  project: string;
  opened: boolean; // this place's chat has been read
  onOpen: (i: Item, step?: string) => void;
  end?: ReactNode;
  jump?: string | null; // a line to bring into view (search opened it, or the pill at the top)
  onJumped: () => void;
  shown: { current: string[] }; // the lines it has, for who wants to jump to one
}) {
  const { cur, tick, sending, remoteBusy } = useHome(),
    { items, ready } = useView(),
    messages = cur?.messages ?? [],
    list = useMemo(() => timeline(messages, items, project), [messages, messages.length, tick, items, project]),
    lastDone = list.findLast((e) => e.item)?.k,
    // What kaizen asked last can be answered until something else is said.
    tail = messages.at(-1),
    asks = tail?.role === "agent" && !sending && !remoteBusy && !cur?.queue?.length,
    about = asks && tail.about && readAnswer(tail.text, tail.cuts).questions.length ? tail.about : null,
    log = useRef<HTMLDivElement>(null),
    low = useRef(true),
    first = useRef(true),
    [more, setMore] = useState(false),
    said = messages.length + (cur?.queue?.length ?? 0),
    // What stands at the end greets you; once you write, it is out of the way (the pill at the top lists the same tasks).
    talked = messages.some((m) => m.role === "user" && Date.parse(m.at ?? "") > LOADED),
    mine = (messages.at(-2)?.role === "user" && sending) || !!cur?.queue?.length;
  const joke = useEmptyJoke(CHAT_JOKES, opened && ready && !list.length, project);
  shown.current = list.map((e) => e.k);
  const bottom = (behavior: ScrollBehavior) => log.current?.scrollTo({ top: log.current.scrollHeight, behavior });
  useEffect(() => {
    first.current = true;
  }, [cur?.id && !sending ? cur.id : "", project]);
  const shape = list.map((e) => e.k).join() + said;
  useEffect(() => {
    if (!opened || !ready || jump) return;
    if (first.current || low.current || (mine && said)) bottom(first.current ? "instant" : "smooth");
    else setMore(true);
    if (list.length) first.current = false;
  }, [shape, tick, opened, ready]);
  // What grows after it is drawn (a card's details, a picture) keeps a chat that was at its end there.
  useEffect(() => {
    const el = log.current?.firstElementChild;
    if (!el) return;
    const o = new ResizeObserver(() => low.current && !jump && bottom("instant"));
    o.observe(el);
    o.observe(log.current!); // the message box grows into it
    return () => o.disconnect();
  }, [opened, ready, !list.length]);
  useEffect(() => {
    if (!jump || !opened || !ready) return;
    log.current?.querySelector(`[data-msg="${CSS.escape(jump)}"]`)?.scrollIntoView({ block: "center" });
    first.current = low.current = false;
    onJumped();
  }, [jump, opened, ready]);
  if (!opened || !ready) return <Loading />;
  if (!list.length)
    return (
      <div className="grid flex-1 place-content-center justify-items-center gap-4 p-6 text-center">
        <h2 className="max-w-md text-balance text-[22px] font-semibold text-strong">{joke}</h2>
        <div className="flex flex-col gap-2">
          {START.map((s) => (
            <Button key={s} className="press h-11 rounded-full px-5 text-lg" onClick={() => void send(s)}>
              {s}
            </Button>
          ))}
        </div>
      </div>
    );
  let at = 0;
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={log}
        role="log"
        aria-label="Chat"
        onScroll={(e) => {
          const x = e.currentTarget;
          low.current = x.scrollHeight - x.scrollTop - x.clientHeight < 60;
          if (low.current) setMore(false);
        }}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain [scrollbar-gutter:stable_both-edges]"
      >
        <div className="mx-auto mt-auto flex w-full max-w-[744px] flex-col gap-2 px-3 py-4 max-[640px]:px-4">
          {list.map((e) => {
            // A time stands where the talk paused for ten minutes or more.
            const gap = e.at > 0 && Math.abs(e.at - at) > 6e5;
            if (e.at) at = e.at;
            return (
              <div key={e.k} data-msg={e.k} className="in-up flex flex-col gap-2">
                {gap && (
                  <time className="self-center pt-3 text-[12px] tabular-nums text-muted-foreground">{when(e.at)}</time>
                )}
                {e.item ? (
                  <TaskCard
                    i={e.item}
                    newest={e.k === lastDone}
                    asked={!!about && e.item.id === about}
                    onOpen={(step) => onOpen(e.item!, step)}
                  />
                ) : (
                  <Said
                    m={e.m!}
                    next={messages[e.n! + 1]}
                    open={asks && e.n === messages.length - 1}
                    live={e.n === messages.length - 1 && (sending || remoteBusy) && e.m!.role === "agent"}
                  />
                )}
              </div>
            );
          })}
          <QueuedMessages bubble={yours} />
          {!talked && end}
        </div>
      </div>
      {more && (
        <Button
          className={cn(
            "press absolute bottom-2 left-1/2 h-9 -translate-x-1/2 rounded-full px-4 shadow-md max-[640px]:h-11",
          )}
          onClick={() => (setMore(false), bottom("smooth"))}
        >
          New message
          <Icon name="chev" className="size-3.5" />
        </Button>
      )}
    </div>
  );
}
