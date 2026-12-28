import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { endDictation, restartDictation, setSheet, useMic, type Live } from "@lib/dictation";
import { cn } from "@lib/core";
import { Button, Dialog, DialogContent, DialogTitle } from "@web/ui";

const Dot = () => (
  <span
    aria-hidden="true"
    className="size-3 flex-none rounded-full bg-primary [transform:scale(calc(.6+1.2*min(1,var(--lvl,0))))] transition-transform duration-75"
  />
);
const status = (live: Live) =>
  live.ending ? "Finishing…" : live.left ? `Sending in ${live.left}. Keep talking to go on` : "Listening";

function Words({ live, className }: { live: Live; className: string }) {
  const end = useRef<HTMLDivElement>(null);
  // The newest words stay in view.
  useEffect(() => void end.current?.scrollIntoView({ block: "nearest" }), [live.text, live.now]); // void: Chrome returns a promise
  return (
    <div aria-live="polite" className={cn("overflow-y-auto [overflow-wrap:anywhere]", className)}>
      {!live.text && !live.now && <span className="text-muted-foreground">{live.ending ? "" : "Say something…"}</span>}
      {live.text} <span className="text-muted-foreground">{live.now}</span>
      <div ref={end} />
    </div>
  );
}

// Cancel drops the words, Start over clears them and goes on listening, `keep` writes them, Send writes and sends them.
function Actions({ live, keep, className }: { live: Live; keep: string; className?: string }) {
  const none = !live.text && !live.now;
  return (
    <>
      <Button className={className} disabled={live.ending} onClick={() => endDictation("drop")}>
        Cancel
      </Button>
      <Button className={className} disabled={live.ending || none} onClick={restartDictation}>
        Start over
      </Button>
      <Button
        variant={live.send ? "default" : "primary"}
        className={cn(className, !live.send && "col-span-2")}
        disabled={live.ending}
        onClick={() => endDictation("keep")}
      >
        {keep}
      </Button>
      {live.send && (
        <Button
          variant="primary"
          className={className}
          disabled={live.ending || none}
          onClick={() => endDictation("send")}
        >
          Send
        </Button>
      )}
    </>
  );
}

// What was said, as it is said: over the terminal it goes to, or large over the whole screen on a phone.
export function DictationLive() {
  const live = useMic((s) => s.live);
  if (!live) return null;
  if (live.at)
    return createPortal(
      <div
        ref={setSheet}
        role="group"
        aria-label="Dictation"
        // The cursor stays in the terminal.
        onMouseDown={(e) => e.preventDefault()}
        className="absolute inset-x-2.5 top-10 z-10 mx-auto flex max-w-[640px] flex-col gap-2.5 rounded-lg border border-border bg-card p-3 font-sans text-foreground shadow-md"
      >
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Dot />
          {status(live)}
        </div>
        <Words live={live} className="max-h-32 text-lg leading-snug" />
        <div className="flex flex-wrap justify-end gap-2">
          <Actions live={live} keep="Insert" />
        </div>
      </div>,
      live.at,
    );
  return (
    <Dialog open onOpenChange={(o) => !o && endDictation("drop")}>
      <DialogContent
        ref={setSheet}
        aria-describedby={undefined}
        // Focus stays off the field behind: it would bring up the phone's keyboard.
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
        className="left-0 top-0 z-[200] h-dvh max-h-none w-full translate-x-0 translate-y-0 gap-0 rounded-none border-0 px-5 pb-[calc(16px+env(safe-area-inset-bottom))] pt-[calc(20px+env(safe-area-inset-top))]"
      >
        <DialogTitle className="flex items-center gap-2.5 text-base font-normal text-muted-foreground">
          <Dot />
          {status(live)}
        </DialogTitle>
        <Words live={live} className="min-h-0 flex-1 py-5 text-[30px] font-medium leading-[1.35]" />
        <div className="grid grid-cols-2 gap-3">
          <Actions live={live} keep="Done" className="h-14 text-lg" />
        </div>
      </DialogContent>
    </Dialog>
  );
}
