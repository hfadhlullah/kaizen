import { useState } from "react";
import type { PlanQuestion } from "@lib/decision";
import { Button, Input } from "@web/ui";
import { FormFrame } from "@components/shared";

// The answers to a plan's questions: the recommended option preselected (else the first, for a single choice), a note
// for what the options miss. Each answer reaches the agent as one line: `question — "label"; note`.
// Shared by the form below and Simple's own (components/simple/questions.tsx).
export function usePlanAnswers(questions: PlanQuestion[]) {
  const initial = (x: PlanQuestion) =>
    x.options.flatMap((o, j) => (o.rec || (!x.multi && !j && !x.options.some((p) => p.rec)) ? [j] : []));
  const [picked, setPicked] = useState(() => questions.map(initial)),
    [notes, setNotes] = useState(() => questions.map(() => ""));
  return {
    picked,
    notes,
    toggle: (i: number, j: number, multi: boolean) =>
      setPicked((p) =>
        p.map((v, k) => (k !== i ? v : multi ? (v.includes(j) ? v.filter((x) => x !== j) : [...v, j]) : [j])),
      ),
    note: (i: number, text: string) => setNotes((n) => n.map((v, k) => (k === i ? text : v))),
    lines: () =>
      questions.map((x, i) => {
        const names = picked[i]!.map((j) => `"${x.options[j]!.label}"`).join(", ") || "none of the options",
          note = notes[i]!.trim();
        return `${x.q} — ${names}${note ? "; " + note : ""}`;
      }),
  };
}

export function PlanAnswersForm({
  questions,
  busy,
  onCancel,
  onApprove,
}: {
  questions: PlanQuestion[];
  busy?: boolean;
  onCancel: () => void;
  onApprove: (answers: string[]) => void;
}) {
  const { picked, notes, toggle, note, lines } = usePlanAnswers(questions);
  return (
    <div className="max-h-[60vh] min-w-0 flex-1 overflow-auto">
      <FormFrame inline label="Plan questions">
        <div className="text-base font-medium">
          The plan asks {questions.length === 1 ? "one question" : questions.length + " questions"}.
        </div>
        <div className="text-sm text-muted-foreground">
          Your answers go to your agent with the approval. It records them and builds the plan.
        </div>
        {questions.map((x, i) => (
          <fieldset key={i} className="flex flex-col gap-1">
            <legend className="text-base font-medium">{x.q}</legend>
            {x.options.map((o, j) => (
              <label key={j} className="flex items-baseline gap-2 text-base">
                <input
                  type={x.multi ? "checkbox" : "radio"}
                  name={`q${i}`}
                  checked={picked[i]!.includes(j)}
                  onChange={() => toggle(i, j, x.multi)}
                  className="relative top-0.5 shrink-0 accent-primary"
                />
                {o.text}
              </label>
            ))}
            <Input
              placeholder="Note (optional)"
              aria-label={`Note: ${x.q}`}
              value={notes[i]}
              onChange={(e) => note(i, e.target.value)}
            />
          </fieldset>
        ))}
        <div className="flex flex-wrap justify-end gap-1.5">
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => onApprove(lines())}>
            Approve with these answers
          </Button>
        </div>
      </FormFrame>
    </div>
  );
}
