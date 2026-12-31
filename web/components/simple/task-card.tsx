// A task in the chat: the short form of its line, from the same parts as its page, so it always looks the same and says what the
// task itself says. It stays where the task began and moves on by itself; a finished one is a single row.
import { useState } from "react";
import { cn } from "@lib/core";
import {
  detailNow,
  isIn,
  needsYou,
  next,
  readDetail,
  start,
  useDetail,
  useSimple,
  useView,
  type Item,
} from "@lib/simple";
import { Button, Skeleton } from "@web/ui";
import { Bubble } from "./bubble.tsx";
import { seeResult, StartAt } from "./decide.tsx";
import { Logo, Mark, small, tall, useNarrow } from "./parts.tsx";
import { Trail } from "./run.tsx";
import { Ship } from "./ship.tsx";

const SEE: Record<string, string> = {
  explore: "See what it found",
  concept: "See the design",
  plan: "Read the plan",
};
export function TaskCard({
  i,
  newest,
  asked,
  onOpen,
}: {
  i: Item;
  newest: boolean;
  asked?: boolean; // the chat's last question is about it
  onOpen: (step?: string) => void;
}) {
  const phone = useNarrow(),
    done = i.state === "done",
    ended = i.task?.path?.ended, // you finished it after that step
    d = useDetail(done ? null : i),
    [going, setGoing] = useState(false),
    press = (run: () => Promise<unknown>) => (setGoing(true), void run().finally(() => setGoing(false)));
  // The page or app it made, or its own page when it made none.
  const see = async () => {
    await readDetail(i);
    (seeResult(i, detailNow(i.key), phone) ?? (() => onOpen("done")))();
  };
  return (
    <article
      aria-label={i.title}
      className={cn(
        "w-full max-w-[520px] self-start rounded-[16px] border border-border bg-card px-3.5 text-[14px] [&_.ring-background]:ring-card [&_.ring-background:not(.bg-foreground,.bg-danger)]:bg-card max-[640px]:text-[16px]",
        done ? "py-1.5" : "pb-3 pt-1.5",
      )}
    >
      <div className="flex min-h-11 items-center gap-2.5 max-[640px]:flex-wrap">
        {done && <Mark i={i} />}
        <button type="button" onClick={() => onOpen()} className="flex min-h-11 min-w-0 flex-1 items-center text-left">
          <b className="truncate text-[15px] font-semibold max-[640px]:text-[17px]">{i.title}</b>
        </button>
        {!done && (
          <span className={cn(small, "flex max-w-[40%] flex-none items-center gap-1.5")}>
            <Logo dir={i.dir} name={i.project} />
            <span className="truncate">{i.project || "Home"}</span>
          </span>
        )}
        {done && newest && <Ship i={i} />}
        {done && (
          <Button className={tall} disabled={going} onClick={() => (ended ? onOpen(ended) : press(see))}>
            {ended ? SEE[ended] : "See the result"}
          </Button>
        )}
        {done && ended && (
          <Button className={tall} disabled={going} onClick={() => press(() => next(i, "continue"))}>
            Continue
          </Button>
        )}
      </div>
      {/* its steps are on their way: hold their place */}
      {!done && i.run && !d.loaded && <Skeleton className="h-32 rounded-md" />}
      {!done && (!i.run || d.loaded) && (
        <Trail
          i={i}
          d={d}
          asked={asked}
          onStep={onOpen}
          now={
            i.state === "todo" ? (
              <StartAt i={i} off={going} onPick={(step) => press(() => start(i, step))} />
            ) : undefined
          }
        />
      )}
    </article>
  );
}
/** The chat's last word: what still waits for you, each one a link to it. It goes away when little does. */
export function Waiting({ project, onOpen }: { project: string; onOpen: (i: Item) => void }) {
  const items = useView((s) => s.items),
    pending = useSimple((s) => s.pending),
    list = items
      .filter((i) => i.task && needsYou(i) && !pending[i.key] && isIn(i, project))
      .sort((a, b) => b.at - a.at);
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
