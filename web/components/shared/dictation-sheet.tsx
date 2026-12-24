import { useEffect, useRef } from "react";
import { endDictation, setSheet, useMic } from "@lib/dictation";
import { Button, Dialog, DialogContent, DialogTitle } from "@web/ui";

// Dictating on a phone: what was said, large, as it is said. Done puts it in the field that asked; Cancel drops it.
export function DictationSheet() {
  const live = useMic((s) => s.live),
    end = useRef<HTMLDivElement>(null);
  // The newest words stay in view.
  useEffect(() => void end.current?.scrollIntoView({ block: "end" }), [live?.text, live?.now]); // void: Chrome returns a promise
  if (!live) return null;
  const none = !live.text && !live.now;
  return (
    <Dialog open onOpenChange={(o) => !o && endDictation(false)}>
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
          <span
            aria-hidden="true"
            className="size-3 rounded-full bg-primary [transform:scale(calc(.6+1.2*min(1,var(--lvl,0))))] transition-transform duration-75"
          />
          {live.ending ? "Finishing…" : "Listening"}
        </DialogTitle>
        <div
          aria-live="polite"
          className="min-h-0 flex-1 overflow-y-auto py-5 text-[30px] font-medium leading-[1.35] [overflow-wrap:anywhere]"
        >
          {none && <span className="text-muted-foreground">{live.ending ? "" : "Say something…"}</span>}
          {live.text} <span className="text-muted-foreground">{live.now}</span>
          <div ref={end} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Button className="h-14 text-lg" disabled={live.ending} onClick={() => endDictation(false)}>
            Cancel
          </Button>
          <Button variant="primary" className="h-14 text-lg" disabled={live.ending} onClick={() => endDictation(true)}>
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
