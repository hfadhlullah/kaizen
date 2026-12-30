// A task in the chat: one line that keeps itself up to date. A plan or a result opens in place on a computer and rises as a
// sheet on a phone; a question is asked as a message, with its answers to tap under it.
import { useState } from "react";
import { cn } from "@lib/core";
import { askOf, resume, start, useDetail, useSimple, useView, isIn, needsYou, type Item } from "@lib/simple";
import { Button, Icon } from "@web/ui";
import { Answers, Body } from "./decide.tsx";
import { Bubble } from "./bubble.tsx";
import { By, Mark, tall, useNarrow } from "./parts.tsx";
import { Ship } from "./ship.tsx";

export function TaskCard({ i, newest, onOpen }: { i: Item; newest: boolean; onOpen: () => void }) {
  const phone = useNarrow(),
    waits = useSimple((s) => !!s.pending[i.key]),
    ask = askOf(i),
    asked = ask === "question" || ask === "project" || ask === "allow" || ask === "look",
    can = ask === "plan" || ask === "result" || ask === "explore",
    [set, setSet] = useState<boolean | null>(null),
    open = can && !phone && (set ?? newest) && !waits,
    d = useDetail(open || asked || waits ? i : null),
    [going, setGoing] = useState(false),
    press = (run: () => Promise<unknown>) => (setGoing(true), void run().finally(() => setGoing(false)));
  return (
    <>
      <article
        aria-label={i.title}
        className="w-full max-w-[520px] self-start rounded-[16px] border border-border bg-card text-[14px] max-[640px]:text-[16px]"
      >
        <div className="flex items-center gap-3 px-3.5 py-2 [&>:nth-child(3)]:-mr-1.5">
          <Mark i={i} />
          <button
            type="button"
            onClick={onOpen}
            className="flex min-h-11 min-w-0 flex-1 flex-col justify-center text-left"
          >
            <b className="max-w-full truncate text-[15px] font-semibold max-[640px]:text-[17px]">{i.title}</b>
            <span className="max-w-full truncate text-muted-foreground">{asked ? "Needs input" : i.line}</span>
          </button>
          {can &&
            !waits &&
            (phone ? (
              <Button variant="primary" className="press h-11 rounded-full px-4" onClick={onOpen}>
                Open
              </Button>
            ) : (
              <button
                type="button"
                aria-expanded={open}
                aria-label={open ? "Close details" : "Show details"}
                onClick={() => setSet(!open)}
                className="grid size-9 flex-none place-items-center rounded-full text-muted-foreground hover:bg-muted"
              >
                <Icon
                  name="chev"
                  className={cn(
                    "size-4 transition-transform duration-150 motion-reduce:transition-none",
                    open && "rotate-180",
                  )}
                />
              </button>
            ))}
          {ask === "retry" && (
            <Button className={tall} disabled={going} onClick={() => press(() => resume(i))}>
              Continue
            </Button>
          )}
          {i.state === "todo" && (
            <Button variant="primary" className={tall} disabled={going} onClick={() => press(() => start(i))}>
              Start
            </Button>
          )}
          {i.state === "done" && newest && <Ship i={i} />}
        </div>
        {waits && (
          <div className="border-t border-border/60 px-3.5 py-2">
            <Answers i={i} d={d} />
          </div>
        )}
        {open && (
          <div className="in-up flex flex-col gap-3 border-t border-border/60 px-3.5 py-3">
            <Body i={i} d={d} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <By i={i} />
              <Answers i={i} d={d} />
            </div>
          </div>
        )}
      </article>
      {asked && !waits && (
        <>
          <Bubble from="kaizen">
            <Body i={i} d={d} />
          </Bubble>
          <Answers i={i} d={d} />
        </>
      )}
    </>
  );
}
/** The chat's last word: what still waits for you, each one a link to it. It goes away when little does. */
export function Waiting({ project, onOpen }: { project: string; onOpen: (i: Item) => void }) {
  const items = useView((s) => s.items),
    pending = useSimple((s) => s.pending),
    list = items.filter((i) => needsYou(i) && !pending[i.key] && isIn(i, project)).sort((a, b) => b.at - a.at);
  if (list.length < 2) return null;
  return (
    <Bubble from="kaizen">
      {list.length} things wait for you:
      {list.slice(0, 5).map((i) => (
        <button
          key={i.key}
          type="button"
          onClick={() => onOpen(i)}
          className="block min-h-7 text-left font-medium underline decoration-muted-foreground/60 underline-offset-4 hover:decoration-foreground max-[640px]:min-h-11"
        >
          {i.title}
        </button>
      ))}
      {list.length > 5 && <span className="text-muted-foreground">and {list.length - 5} more in Tasks</span>}
    </Bubble>
  );
}
