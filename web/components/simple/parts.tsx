// The small parts every Simple page is made of: status marks, a project's letter, round phone buttons, the floating bar, and
// the popups that are a small menu on a computer and a sheet from the bottom on a phone.
import {
  cloneElement,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { AgentMark } from "@components/task";
import { ProjectMark, StatusMark } from "@components/shared";
import { cn } from "@lib/core";
import { bindSheetSwipe } from "@lib/phone";
import { useView, type Item, type Open, type State, type StepState } from "@lib/simple";
import { BottomSheetContent, Icon, Popover, PopoverContent, PopoverTrigger, Sheet, SheetTitle, Spinner } from "@web/ui";

export const useMedia = (q: string) => {
  const [on, setOn] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q),
      f = () => setOn(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [q]);
  return on;
};
export const useNarrow = () => useMedia("(max-width:640px)");
export const small = "text-[13px] text-muted-foreground max-[640px]:text-[15px]";
export const row = "flex w-full items-center gap-3 rounded-md px-2.5 text-left hover:bg-muted";
export const pill = "press h-9 rounded-full px-4 text-base max-[640px]:h-11 max-[640px]:text-[15px]";
export const tall = "press max-[640px]:h-11";

const MARK: Record<State, string> = {
  review: "done",
  input: "wait",
  working: "run",
  todo: "idea",
  done: "done",
  failed: "stall",
};
export function Mark({ i, className }: { i: Pick<Item, "state">; className?: string }) {
  if (i.state === "working") return <Spinner className={cn("size-4 text-muted-foreground", className)} />;
  if (i.state === "review") return <Icon name="eye" className={cn("size-4 text-success", className)} />;
  if (i.state === "failed") return <Icon name="x" className={cn("size-4 text-danger", className)} />;
  return <StatusMark name={MARK[i.state]} className={cn("size-4 [&_svg]:size-4", className)} />;
}
export const OpenMark = ({ o }: { o: Pick<Open, "kind" | "agent"> }) =>
  o.kind === "agent" ? (
    <AgentMark agent={o.agent} size="sm" />
  ) : (
    <Icon
      name={o.kind === "shell" ? "term" : o.kind === "editor" ? "pen" : "link"}
      className="mx-0.5 size-4 flex-none text-muted-foreground"
    />
  );
export const Branch = ({ className }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    aria-hidden="true"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={cn("size-3.5 flex-none fill-none stroke-current stroke-2", className)}
  >
    <circle cx="6" cy="6" r="2" />
    <circle cx="6" cy="18" r="2" />
    <circle cx="18" cy="8" r="2" />
    <path d="M6 8v8M18 10c0 4-6 3-12 6" />
  </svg>
);
// The line is drawn by one kind of border in one place (9px in, 1px wide), the main line and the branches alike: a branch's
// own left edge lies exactly on the line at any zoom, so it can never come loose from it. One solid colour, so that where they
// overlap nothing shows darker.
const INK =
  "pointer-events-none absolute left-[9px] border-[color-mix(in_srgb,var(--color-muted-foreground)_45%,var(--color-background))]";
/** The line down the steps, straight through the big dots. */
export const Line = ({ className }: { className: string }) => (
  <span aria-hidden="true" className={cn(INK, "grow border-l", className)} />
);
/** A small dot and its branch: down along the line, then round the corner to the dot. */
export const Twig = ({ doing }: { doing?: boolean }) => (
  <>
    <span aria-hidden="true" className={cn(INK, "top-0 h-(--s) w-4 rounded-bl-[14px] border-b border-l")} />
    <span
      aria-hidden="true"
      className={cn(
        "absolute left-[22px] top-[calc(var(--s)-4px)] size-[7px] rounded-full",
        doing ? "bg-foreground motion-safe:animate-pulse" : "bg-muted-foreground",
      )}
    />
  </>
);
/** The big dot on the line: how a step stands. */
export const Dot = ({ st }: { st: StepState }) => (
  <span
    aria-hidden="true"
    className={cn(
      "absolute left-0 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full bg-background ring-4 ring-background",
      st === "done" && "bg-foreground text-background",
      st === "wait" && "border-2 border-foreground",
      st === "bad" && "bg-danger text-background",
      st === "todo" && "border-2 border-muted-foreground/60",
    )}
  >
    {st === "done" ? (
      <Icon name="check" className="size-3" />
    ) : st === "now" ? (
      <Spinner className="size-5" />
    ) : st === "bad" ? (
      <Icon name="x" className="size-3" />
    ) : st === "wait" ? (
      <span className="size-2 rounded-full bg-foreground" />
    ) : null}
  </span>
);
// Where a big and a small dot stand in their rows, and the gap between two steps: the lines run from dot to dot.
export const TREE = "flex flex-col [--g:12px] [--h:20px] [--s:19px] max-[640px]:[--h:24px] max-[640px]:[--s:24px]";
export const HEAD = "relative flex min-h-10 w-full items-center gap-3 pl-11 text-left max-[640px]:min-h-12";
/** What opens in place: it takes its height smoothly and goes the same way. `enter`: also when it first shows. */
export function Fold({ open, enter, children }: { open: boolean; enter?: boolean; children: ReactNode }) {
  const [kept, setKept] = useState(open),
    [still, setStill] = useState(open && !enter); // nothing is cut off once it stands still
  if (open && !kept) setKept(true);
  if (!open && still) setStill(false);
  return (
    <div
      data-open={open}
      inert={!open}
      onTransitionEnd={(e) => e.target === e.currentTarget && (open ? setStill(true) : setKept(false))}
      className={cn("fold", enter && "enter")}
    >
      <div className={cn("min-h-0", !still && "overflow-hidden")}>{(open || kept) && children}</div>
    </div>
  );
}
/** A project's own logo, as in Full, or its first letter. */
export function Logo({ dir, name, size = 16 }: { dir: string; name: string; size?: number }) {
  const has = useView((s) => s.projects.some((p) => p.dir === dir && p.logo));
  return has ? (
    <ProjectMark dir={dir} label={name} size={size} logo />
  ) : (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={cn(
        "inline-grid flex-none place-items-center rounded-xs bg-muted text-[12px] leading-none font-semibold text-muted-foreground",
        size > 24 && "text-[14px]",
      )}
    >
      {(name[0] ?? "~").toUpperCase()}
    </span>
  );
}
/** How many need you: strong contrast, no colour of its own. */
export const Count = ({ n, className }: { n?: number; className?: string }) =>
  n ? (
    <span
      aria-label={`${n} need you`}
      className={cn(
        "min-w-5 flex-none rounded-full bg-foreground px-1.5 text-center text-[12px] font-semibold leading-5 tabular-nums text-background",
        className,
      )}
    >
      {n > 99 ? "99+" : n}
    </span>
  ) : null;
export const By = ({ i }: { i: Item }) => (
  <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
    <Logo dir={i.dir} name={i.project} />
    <span className="truncate">{i.project || "Home"}</span>
    {i.agent && <AgentMark agent={i.agent} size="sm" className="ml-1" />}
  </span>
);
export const More = ({ n, open, onClick }: { n: number; open: boolean; onClick: () => void }) =>
  n > 0 ? (
    <button type="button" aria-expanded={open} onClick={onClick} className={cn(row, small, "h-9 max-[640px]:h-12")}>
      <Icon name="chev" className={cn("mx-0.5 size-3.5 flex-none", open && "rotate-180")} />
      {open ? "Show less" : `Show ${n} more`}
    </button>
  ) : null;

export const Round = ({
  icon,
  sprite,
  label,
  corner,
  onClick,
}: {
  icon: string;
  corner?: boolean; // the page's top right button: a swipe from the right edge presses it
  sprite?: "r" | "i";
  label: string;
  onClick?: () => void;
}) => (
  <button
    type="button"
    aria-label={label}
    data-corner={corner ? "" : undefined}
    onClick={onClick}
    className="press grid size-11 flex-none place-items-center rounded-full border border-border bg-card text-foreground shadow-sm"
  >
    <Icon sprite={sprite} name={icon} className="size-[18px] fill-none stroke-current stroke-[1.8]" />
  </button>
);
export function FloatingBar({
  tabs,
  on,
  onPick,
}: {
  tabs: { id: string; label: string; icon: string; n?: number }[];
  on: string;
  onPick: (id: string) => void;
}) {
  return (
    <nav
      aria-label="Pages"
      className="mx-auto mb-[calc(10px+env(safe-area-inset-bottom))] mt-2 flex w-[calc(100%-48px)] max-w-[330px] flex-none rounded-full border border-border bg-card p-1 shadow-md"
    >
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-current={on === t.id ? "page" : undefined}
          onClick={() => onPick(t.id)}
          className={cn(
            "press relative flex h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[12px] font-medium text-muted-foreground",
            on === t.id && "bg-muted text-foreground",
          )}
        >
          <Icon sprite="r" name={t.icon} className="size-5 fill-none stroke-current stroke-[1.8]" />
          {t.label}
          <Count n={t.n} className="absolute left-[calc(50%+7px)] top-0.5 min-w-[18px] px-1 leading-[18px]" />
        </button>
      ))}
    </nav>
  );
}

// Focus goes to the popup itself, so its first control does not open with a ring around it. Tab goes on to it as usual.
export const calm = (e: Event) => (e.preventDefault(), (e.currentTarget as HTMLElement | null)?.focus());
/** The kit's bottom sheet with a grabber, dragged down to close. */
export function DragSheet({
  onClose,
  children,
  className,
}: {
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const bind = (el: HTMLElement | null) =>
    el ? bindSheetSwipe({ panel: el, active: () => true, close: onClose, keep: "*" }) : undefined;
  return (
    <BottomSheetContent
      ref={bind}
      onOpenAutoFocus={calm}
      aria-describedby={undefined}
      className={cn("rounded-t-[28px]", className)}
    >
      <span aria-hidden="true" className="mx-auto mb-1 h-1.5 w-10 flex-none rounded-full bg-muted-foreground/40" />
      {children}
    </BottomSheetContent>
  );
}
type Trigger = ReactElement<{ onClick?: () => void }>;
const opener = (t: Trigger, open: boolean, set: (o: boolean) => void) =>
  cloneElement(t, { onClick: () => set(true), "aria-haspopup": "dialog", "aria-expanded": open } as object);

export type Choice = { id: string; name: string; note?: string; mark?: ReactNode; on?: boolean; run: () => void };
/** A small menu: a sheet with full-size rows on a phone, `desk` on a computer. */
export function PhoneMenu({
  title,
  items,
  trigger,
  desk,
  empty,
}: {
  title: string;
  items: Choice[];
  trigger: Trigger;
  desk: ReactNode;
  empty?: string;
}) {
  const phone = useNarrow(),
    [open, setOpen] = useState(false);
  if (!phone) return <>{desk}</>;
  return (
    <>
      {opener(trigger, open, setOpen)}
      <Sheet open={open} onOpenChange={setOpen}>
        <DragSheet onClose={() => setOpen(false)}>
          <SheetTitle className="px-3 pb-1 pt-2 text-[20px] font-semibold">{title}</SheetTitle>
          <div className="body overflow-y-auto pb-[calc(8px+env(safe-area-inset-bottom))]">
            {items.map((x) => (
              <button
                key={x.id}
                type="button"
                aria-pressed={x.on}
                onClick={() => (setOpen(false), x.run())}
                className="flex min-h-14 w-full items-center gap-3.5 rounded-lg px-3 py-2 text-left active:bg-muted"
              >
                {x.mark}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[17px]">{x.name}</span>
                  {x.note && <span className="block truncate text-[14px] text-muted-foreground">{x.note}</span>}
                </span>
                {x.on && <Icon name="check" className="size-5 flex-none" />}
              </button>
            ))}
            {!items.length && <p className="px-3 py-3 text-[16px]">{empty}</p>}
          </div>
        </DragSheet>
      </Sheet>
    </>
  );
}
/** The same content as a popup on a computer and a sheet on a phone. `onOpen` runs each time it opens. */
export function Pop({
  title,
  trigger,
  children,
  side,
  align,
  className,
  onOpen,
  asked = 0,
  onLeave,
}: {
  title: string;
  trigger: Trigger;
  children: (close: () => void) => ReactNode;
  side?: "top" | "bottom";
  align?: "start" | "end";
  className?: string;
  onOpen?: () => void;
  asked?: number; // counts the times a key asked for it: then the arrows or j and k walk its buttons
  onLeave?: () => void; // closed after a key opened it: where the cursor goes instead of the trigger
}) {
  const phone = useNarrow(),
    [open, put] = useState(false),
    set = (o: boolean) => (o && onOpen?.(), put(o)),
    close = () => put(false),
    seen = useRef(asked),
    keyed = useRef(false);
  useEffect(() => {
    if (asked === seen.current) return;
    seen.current = asked;
    keyed.current = true;
    set(true);
  }, [asked]);
  const walk = (e: KeyboardEvent<HTMLElement>) => {
    const step = { j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 }[e.key];
    if (!step || e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).matches("input,textarea")) return;
    e.preventDefault();
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled)")],
      i = all.indexOf(document.activeElement as HTMLElement);
    all[i < 0 ? (step > 0 ? 0 : all.length - 1) : (i + step + all.length) % all.length]?.focus();
  };
  if (!phone)
    return (
      <Popover open={open} onOpenChange={set}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent
          aria-label={title}
          onOpenAutoFocus={calm}
          onCloseAutoFocus={(e) => {
            if (keyed.current && onLeave) (e.preventDefault(), onLeave());
            keyed.current = false;
          }}
          onKeyDown={walk}
          side={side}
          align={align}
          className={cn("max-h-[min(640px,80vh)] overflow-y-auto p-1.5", className)}
        >
          {open && children(close)}
        </PopoverContent>
      </Popover>
    );
  return (
    <>
      {opener(trigger, open, set)}
      <Sheet open={open} onOpenChange={set}>
        <DragSheet onClose={close}>
          <SheetTitle className="px-3 pb-1 pt-2 text-[20px] font-semibold">{title}</SheetTitle>
          <div className="body overflow-y-auto pb-[calc(8px+env(safe-area-inset-bottom))]">{children(close)}</div>
        </DragSheet>
      </Sheet>
    </>
  );
}
/** Brings a part into view inside its own scroller only. */
export function reveal(el: HTMLElement | null) {
  const p = el?.closest<HTMLElement>(".overflow-y-auto");
  if (!el || !p) return;
  const a = el.getBoundingClientRect(),
    b = p.getBoundingClientRect();
  if (a.bottom > b.bottom) p.scrollTop += Math.min(a.bottom - b.bottom, a.top - b.top);
  else if (a.top < b.top) p.scrollTop += a.top - b.top;
}

/** Escape in a form closes the form, not the page behind it. A list the form opened closes itself first. */
export const escape = (e: KeyboardEvent<HTMLElement>, close: () => void) => {
  if (e.key !== "Escape" || !e.currentTarget.contains(e.target as Node)) return;
  e.stopPropagation();
  close();
};
