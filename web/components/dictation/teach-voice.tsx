import { useEffect, useRef, useState } from "react";
import { TEACH, forgetVoice, hasMic, loadVoice, meter, rms, startTeach, stopTeach, useTeach } from "@lib/dictation";
import { cn } from "@lib/core";
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, Icon } from "@web/ui";
import { Field } from "@components/shared";

// Settings' row for "Hey Kaizen" in the person's own voice: teach it, do it again, or forget it.
export function VoiceRow() {
  const [open, setOpen] = useState(false),
    [taught, setTaught] = useState(false);
  const look = () =>
    void loadVoice().then(
      (n) => setTaught(n > 0),
      () => {},
    );
  useEffect(look, []);
  return (
    <>
      <Field
        row
        id="v-voice"
        label="Your voice"
        help={
          taught
            ? "Taught. Do it again if you change microphone or it still misses you."
            : `Say "Hey Kaizen" ${TEACH} times so it knows how you say it. Your computer keeps the pattern of your voice, not the recording.`
        }
      >
        {({ id }) => (
          <div className="flex gap-2">
            {taught && (
              <Button size="sm" variant="ghost" onClick={() => void forgetVoice().then(look)}>
                Forget
              </Button>
            )}
            <Button id={id} size="sm" disabled={!hasMic()} onClick={() => setOpen(true)}>
              {taught ? "Teach again" : "Teach"}
            </Button>
          </div>
        )}
      </Field>
      {open && <TeachDialog onClose={() => (setOpen(false), look())} />}
    </>
  );
}

function TeachDialog({ onClose }: { onClose: () => void }) {
  const { st, n, say } = useTeach(),
    ring = useRef<HTMLDivElement>(null);
  const start = () => void startTeach((c) => ring.current?.style.setProperty("--lvl", meter(rms(c))));
  useEffect(() => (start(), stopTeach), []);
  const done = st === "done",
    failed = st === "error";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-w-sm flex-col items-center gap-4 text-center">
        <DialogTitle>{done ? "It knows your voice" : 'Say "Hey Kaizen"'}</DialogTitle>
        <div
          ref={ring}
          aria-hidden="true"
          className={cn(
            "flex size-20 items-center justify-center rounded-full border border-border",
            done ? "text-success" : failed ? "text-danger" : "text-foreground",
            st === "listening" &&
              "shadow-[0_0_0_calc(18px*min(1,var(--lvl,0)))_color-mix(in_srgb,var(--accent)_18%,transparent)] transition-shadow duration-75",
          )}
        >
          <Icon name={done ? "check" : "mic"} className="size-7" />
        </div>
        <div className="flex gap-2" role="img" aria-label={`${n} of ${TEACH} heard`}>
          {Array.from({ length: TEACH }, (_, i) => (
            <span key={i} className={cn("size-2.5 rounded-full", i < n ? "bg-success" : "bg-muted")} />
          ))}
        </div>
        <DialogDescription aria-live="polite" className="min-h-12">
          {done
            ? 'Turn on "Hey Kaizen" and try it.'
            : say ||
              (st === "listening"
                ? n
                  ? `${n} of ${TEACH}. Once more, with a short pause between.`
                  : "The way you normally would, with a short pause between each."
                : "Getting ready…")}
        </DialogDescription>
        <div className="flex gap-2">
          {failed && (
            <Button variant="primary" onClick={start}>
              Try again
            </Button>
          )}
          <Button variant={done ? "primary" : "default"} onClick={onClose}>
            {done ? "Done" : "Cancel"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
