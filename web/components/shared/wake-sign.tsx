import { useWake } from "@lib/dictation";
import { cn } from "@lib/core";
import { Icon } from "@web/ui";

// The sign that the microphone is open for "Hey Kaizen". In the footer it says what is wrong when it cannot listen, and opens
// its setting; on a phone it is a mark beside the page's title
// (`className` places it where a page has no title row).
export function WakeSign({ onOpen, className }: { onOpen?: () => void; className?: string }) {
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
          className={cn(
            "size-[7px] rounded-full",
            live ? "bg-success" : st === "error" ? "bg-danger" : "bg-warning in-data-[ui=simple]:bg-foreground",
          )}
        />
      </>
    );
  if (!onOpen)
    return (
      <span
        role="status"
        aria-label={title}
        className={cn(
          "pointer-events-none hidden flex-none items-center gap-1 text-muted-foreground max-[640px]:inline-flex",
          className,
        )}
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
