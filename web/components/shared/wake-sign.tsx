import { useWake } from "@lib/dictation";
import { cn } from "@lib/core";
import { Icon } from "@web/ui";

// The sign that the microphone is open for "Hey Kaizen". In the footer it says what is wrong when it cannot listen, and opens
// its setting; on a phone it is a mark at the top of the screen that nothing can be pressed by.
export function WakeSign({ onOpen }: { onOpen?: () => void }) {
  const { on, st, why } = useWake();
  if (!on || (st === "off" && !why)) return null;
  const live = st === "listening",
    title = live
      ? 'Listening for "Hey Kaizen"'
      : st === "tap"
        ? 'Click the page once to listen for "Hey Kaizen"'
        : st === "starting"
          ? 'Getting ready for "Hey Kaizen"'
          : `"Hey Kaizen" is not listening: ${why}`,
    face = (
      <>
        <Icon name="mic" className="size-[15px]" />
        <span
          aria-hidden="true"
          className={cn("size-[7px] rounded-full", live ? "bg-success" : st === "error" ? "bg-danger" : "bg-warning")}
        />
      </>
    );
  if (!onOpen)
    return (
      <span
        role="status"
        aria-label={title}
        className="pointer-events-none fixed left-1/2 top-[calc(2px+env(safe-area-inset-top))] z-[60] hidden -translate-x-1/2 items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-muted-foreground max-[640px]:inline-flex [&_svg]:size-3"
      >
        {face}
      </span>
    );
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onOpen}
      className="flex items-center gap-1.5 rounded-sm px-[7px] py-[3px] text-muted-foreground hover:bg-muted hover:text-foreground max-[640px]:hidden"
    >
      {face}
    </button>
  );
}
