import { useEffect, useRef } from "react";
import type { EditorHandle } from "@lib/core";
import { bindSpaceDrag } from "@lib/phone";
import { trackTerminalViewport } from "@lib/terminal";

// The Editor's key row on a phone: Space (a tap types one; hold and slide moves the cursor, up and down a line too), and
// the keys a phone keyboard buries. Every key keeps the focus in the file (pointerdown + preventDefault), so the soft
// keyboard stays up, and while the file is focused the page fits the visible area above that keyboard (lib/terminal/viewport.ts).
const KEYS: [string, string][] = [
  ["Tab", "Tab"],
  ["Esc", "Escape"],
  ["{", "{"],
  ["}", "}"],
  ["(", "("],
  [")", ")"],
  ["[", "["],
  ["]", "]"],
  [";", ";"],
  ['"', '"'],
];
const key =
  "h-8 min-w-8 max-[640px]:h-10 shrink-0 rounded-md bg-muted px-2 font-mono text-xs text-foreground active:bg-accent";

export function EditorKeys({ engine }: { engine: () => EditorHandle | null }) {
  const space = useRef<HTMLButtonElement>(null),
    eng = useRef(engine);
  eng.current = engine;
  useEffect(() => trackTerminalViewport(), []);
  useEffect(
    () =>
      bindSpaceDrag(space.current!, {
        onTap: () => eng.current()?.type(" "),
        onStep: (d) => eng.current()?.move(d),
      }),
    [],
  );
  const press = (k: string) => {
    const e = eng.current();
    if (!e) return;
    if (k === "Tab" || k === "Escape") e.key(k);
    else e.type(k);
  };
  return (
    <div className="edkeys flex shrink-0 items-center gap-1.5 overflow-x-auto border-t border-border bg-card px-2 py-1.5 [scrollbar-width:none]">
      <button
        ref={space}
        type="button"
        aria-label="Space: hold and slide to move the cursor"
        className={
          key + " min-w-28 font-sans text-muted-foreground [&.on]:bg-[var(--accent)] [&.on]:text-[var(--on-accent)]"
        }
      >
        Space · slide
      </button>
      {KEYS.map(([label, k]) => (
        <button
          key={k}
          type="button"
          className={key}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => press(k)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
