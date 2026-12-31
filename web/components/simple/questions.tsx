// A plan's questions in Simple: each one a title over a soft group of choices, the picked one filled, a note on request.
import { useId, useState } from "react";
import { usePlanAnswers } from "@components/decision";
import { cn } from "@lib/core";
import type { PlanQuestion } from "@lib/decision";
import { plain } from "@lib/simple";
import { Button, Icon, Input } from "@web/ui";
import { small } from "./parts.tsx";

// "Label (recommended) — why": the label on its own line, the reason small under it.
const why = (o: PlanQuestion["options"][number]) =>
  plain(
    o.text
      .replace(/\s*\(recommended\)/i, "")
      .slice(o.label.length)
      .replace(/^\s*[—–:-]\s*/, ""),
  );

export function Questions({
  questions,
  className,
  button,
  back = "Back",
  send = "Approve plan",
  onCancel,
  onApprove,
}: {
  questions: PlanQuestion[];
  className?: string;
  /** The look of the two buttons, the same as the ones this form replaces. */
  button: string;
  back?: string;
  send?: string;
  onCancel?: () => void;
  onApprove: (answers: string[]) => void;
}) {
  const { picked, notes, toggle, note, lines } = usePlanAnswers(questions),
    [open, setOpen] = useState<number[]>([]),
    id = useId();
  return (
    <form
      aria-label="Questions"
      onSubmit={(e) => e.preventDefault()} // Enter in a note must not approve the plan
      className={cn("flex w-full min-w-0 flex-col gap-5 [overflow-wrap:anywhere]", className)}
    >
      {questions.map((x, i) => (
        <fieldset key={i} className="min-w-0">
          <legend className="pb-2">
            {questions.length > 1 && (
              <span className={cn(small, "block tabular-nums")}>
                Question {i + 1} of {questions.length}
              </span>
            )}
            <span className="block text-pretty font-medium text-strong">{plain(x.q)}</span>
          </legend>
          <div className="flex flex-col gap-1 rounded-[14px] border border-border p-1">
            {x.options.map((o, j) => {
              const on = picked[i]!.includes(j),
                more = why(o);
              return (
                <label
                  key={j}
                  className={cn(
                    "relative flex min-h-11 cursor-pointer items-start gap-3 rounded-[10px] px-3 py-2.5 hover:bg-muted has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary",
                    on && "bg-muted",
                  )}
                >
                  <input
                    type={x.multi ? "checkbox" : "radio"}
                    name={`${id}${i}`}
                    checked={on}
                    onChange={() => toggle(i, j, x.multi)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-[0.15em] grid size-[18px] flex-none place-items-center border",
                      x.multi ? "rounded-xs" : "rounded-full",
                      on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground",
                    )}
                  >
                    {on && <Icon name="check" className="size-3" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    {plain(o.label)}
                    {o.rec && <span className={cn(small, "ml-2")}>Recommended</span>}
                    {more && <span className={cn(small, "block text-pretty")}>{more}</span>}
                  </span>
                </label>
              );
            })}
          </div>
          {open.includes(i) ? (
            <Input
              autoFocus
              placeholder="Anything the agent should know"
              aria-label={`Note: ${plain(x.q)}`}
              value={notes[i]}
              onChange={(e) => note(i, e.target.value)}
              className="mt-2 h-10 text-[15px] max-[640px]:h-11 max-[640px]:text-[16px]"
            />
          ) : (
            <button
              type="button"
              onClick={() => setOpen([...open, i])}
              className={cn(small, "min-h-8 hover:text-foreground max-[640px]:min-h-11")}
            >
              Add a note
            </button>
          )}
        </fieldset>
      ))}
      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && (
          <Button className={button} onClick={onCancel}>
            {back}
          </Button>
        )}
        <Button variant="primary" className={button} onClick={() => onApprove(lines())}>
          {send}
        </Button>
      </div>
    </form>
  );
}
