// One message in the chat: yours on the right as you wrote it, kaizen's on the left as text, with what it changed and Undo.
import { useState, type ReactNode } from "react";
import { Markdown } from "@components/markdown";
import { TypingDots } from "@components/task";
import { cn } from "@lib/core";
import { undoReply, type Msg } from "@lib/home";
import { Button, Icon, Spinner } from "@web/ui";
import { pill, small } from "./parts.tsx";

const shape =
  "w-fit max-w-[min(85%,560px)] rounded-[20px] px-4 py-2.5 text-[15px] leading-[1.5] [overflow-wrap:anywhere] max-[640px]:rounded-[22px] max-[640px]:text-[17px]";
/** The look of what you wrote. */
export const yours = cn(shape, "self-end whitespace-pre-wrap rounded-br-xs bg-primary text-primary-foreground");
export const Bubble = ({ from, children }: { from: "you" | "kaizen"; children: ReactNode }) => (
  <div className={from === "you" ? yours : cn(shape, "self-start bg-muted")}>{children}</div>
);
/** Files kaizen changed right in the chat, and the way back. Only what the server kept a copy of is listed. */
function Changed({ u }: { u: NonNullable<Msg["undo"]> }) {
  const [list, setList] = useState(false),
    [going, setGoing] = useState(false),
    n = u.files.length;
  return (
    <div className="flex w-full max-w-[400px] flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-expanded={list}
          onClick={() => setList(!list)}
          className={cn(small, "flex min-h-9 items-center gap-2 max-[640px]:min-h-11")}
        >
          <Icon name={u.done ? "x" : "check"} className={cn("size-4", !u.done && "text-success")} />
          {u.done ? "Undone" : `Changed ${n} file${n === 1 ? "" : "s"}`}
          <Icon name="chev" className={cn("size-3.5", list && "rotate-180")} />
        </button>
        {!u.done && (
          <Button
            className={pill}
            disabled={going}
            onClick={() => (setGoing(true), void undoReply(u.id).finally(() => setGoing(false)))}
          >
            Undo
          </Button>
        )}
      </div>
      {list && (
        <ul className="flex flex-col gap-1 font-mono text-sm">
          {u.files.map((f) => (
            <li key={f} className="truncate">
              {f}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
export function Said({ m, live }: { m: Msg; live: boolean }) {
  const steps = (m.steps ?? []).filter((s) => !s.task),
    [open, setOpen] = useState(false);
  if (m.role === "user")
    return (
      <>
        {m.text && <Bubble from="you">{m.text}</Bubble>}
        {!!m.files?.length && (
          <div className="flex max-w-[85%] flex-wrap justify-end gap-1.5 self-end">
            {m.files.map((f, n) => (
              <span
                key={n}
                className="flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-[13px]"
              >
                <Icon name="clip" className="size-3.5 flex-none" />
                <span className="max-w-[200px] truncate">{f.name}</span>
              </span>
            ))}
          </div>
        )}
      </>
    );
  return (
    <>
      {m.text && (
        <Bubble from="kaizen">
          <Markdown
            text={m.text}
            className="[&>:first-child]:mt-0 [&>:last-child]:mb-0 [&_p]:max-w-none [&_pre]:max-w-full [&_pre]:overflow-x-auto"
          />
        </Bubble>
      )}
      {m.error && (
        <p role="alert" className="whitespace-pre-wrap px-1 text-[15px] text-danger max-[640px]:text-[17px]">
          {m.error}
        </p>
      )}
      {live && (
        <div role="status" className="flex items-center gap-2">
          {steps.length || m.text ? (
            <span className={cn(small, "flex min-h-8 min-w-0 items-center gap-2 px-1")}>
              <Spinner className="size-4 flex-none" />
              <span className="truncate">{m.activity || "Working on it"}</span>
            </span>
          ) : (
            <TypingDots />
          )}
        </div>
      )}
      {m.undo && !live && <Changed u={m.undo} />}
      {!!steps.length && !live && (
        <div className="max-w-full">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className={cn(small, "min-h-8 px-1 hover:text-foreground max-[640px]:min-h-11")}
          >
            {open ? "Hide what it did" : "What it did"}
          </button>
          {open && (
            <ul className={cn(small, "flex flex-col gap-1 border-l-2 border-border pl-3 font-mono")}>
              {steps.map((s, n) => (
                <li key={n} className={cn("[overflow-wrap:anywhere]", s.ok === false && "text-danger")}>
                  {s.text}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
