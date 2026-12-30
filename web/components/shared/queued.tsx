// Messages written while the chat still answers, under the conversation. They go together when that answer is done; until then
// each can be taken back, to change it or to drop it. After a stopped or failed answer they wait for a press on Send.
import { cn } from "@lib/core";
import { sendHeld, takeBack, useHome } from "@lib/home";
import { Button, Icon } from "@web/ui";

const act = "min-h-8 px-1 hover:text-foreground hover:underline max-[640px]:min-h-11 max-[640px]:px-2";
export function QueuedMessages({ bubble }: { bubble: string }) {
  const { cur, sending, remoteBusy, tick: _ } = useHome(),
    list = cur?.queue ?? [],
    busy = sending || remoteBusy,
    // Nothing answers any more, so nothing will send them by itself.
    left = !busy && list.some((q) => !q.going);
  if (!list.length) return null;
  return (
    <div role="group" aria-label="Waiting messages" className="flex flex-col items-end gap-2">
      {list.map((q) => (
        <div key={q.id} className="in-up flex max-w-full flex-col items-end">
          <div className={cn(bubble, "opacity-60")}>
            {q.text}
            {!!q.files?.length && (
              <span className={cn("flex flex-wrap items-center gap-x-3 text-[13px]", q.text && "mt-1")}>
                {q.files.map((f, n) => (
                  <span key={n} className="flex min-w-0 items-center gap-1">
                    <Icon name="clip" className="size-3.5 flex-none" />
                    <span className="truncate">{f.name}</span>
                  </span>
                ))}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <span role="status">{q.going ? "Sending" : busy && !q.held ? "Waiting" : "Not sent"}</span>
            {!q.going && (
              <>
                {/* its files would be lost on the way back to the box */}
                {!q.files?.length && (
                  <button type="button" className={act} onClick={() => void takeBack(q, true)}>
                    Edit
                  </button>
                )}
                <button type="button" className={act} onClick={() => void takeBack(q)}>
                  Remove
                </button>
              </>
            )}
          </div>
        </div>
      ))}
      {left && (
        <Button className="press h-9 max-[640px]:h-11" onClick={() => void sendHeld()}>
          {list.length > 1 ? `Send ${list.length} messages` : "Send"}
        </Button>
      )}
    </div>
  );
}
