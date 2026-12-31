// One message in the chat: yours on the right as you wrote it, kaizen's on the left as text, with what it changed and Undo.
import { useState, type ReactNode } from "react";
import { Markdown } from "@components/markdown";
import { TypingDots } from "@components/task";
import { cn } from "@lib/core";
import { send, undoReply, type Msg } from "@lib/home";
import type { PlanQuestion } from "@lib/decision";
import { picks, plain, quick, readAnswer } from "@lib/simple";
import { Button, Icon, Spinner } from "@web/ui";
import { Long } from "./decide.tsx";
import { pill, small, tall } from "./parts.tsx";
import { Questions } from "./questions.tsx";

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
const Words = ({ text }: { text: string }) => (
  <Markdown
    text={text}
    className="[&>:first-child]:mt-0 [&>:last-child]:mb-0 [&_p]:max-w-none [&_pre]:max-w-full [&_pre]:overflow-x-auto"
  />
);
/** The choices of what kaizen just asked: one question is answered with a press, more of them with a small form. */
function Choices({ list }: { list: PlanQuestion[] }) {
  if (!quick(list))
    return (
      <Questions
        questions={list}
        button={tall}
        className="max-w-[520px] rounded-[16px] border border-border bg-card p-3.5"
        send={list.length === 1 ? "Send answer" : "Send answers"}
        onApprove={(lines) => void send(lines.join("\n"))}
      />
    );
  return (
    <div role="group" aria-label={list[0]!.q} className="flex max-w-[560px] flex-wrap gap-2">
      {list[0]!.options.map((o) => (
        <Button
          key={o.text}
          variant={o.rec ? "primary" : undefined}
          className={cn(pill, "h-auto min-h-9 whitespace-normal py-1.5 text-left max-[640px]:min-h-11")}
          onClick={() => void send(o.label)}
        >
          {o.label}
          {o.rec && <span className="sr-only">, recommended</span>}
        </Button>
      ))}
    </div>
  );
}
/** `open`: nothing was said after it, so what it asks can still be answered. `next`: what was said after it. */
export function Said({ m, live, open: asks, next }: { m: Msg; live: boolean; open?: boolean; next?: Msg }) {
  const chosen = m.role === "user" ? picks(m.text) : null;
  const a = readAnswer(m.role === "user" ? "" : m.text, m.cuts),
    ask = asks && !live && !m.error ? a.questions : [],
    // Answered by a press: what was asked stands in your answer. In words of your own: as text, the way it was asked.
    said =
      !!next &&
      (picks(next.text)?.length === a.questions.length ||
        (quick(a.questions) && a.questions[0]!.options.some((o) => o.label === next.text))),
    rest =
      ask.length || !a.questions.length
        ? ""
        : !said
          ? a.questions.map((q) => [q.q, ...q.options.map((o, n) => `${n + 1}. ${o.text}`)].join("\n")).join("\n\n")
          : quick(a.questions)
            ? a.questions[0]!.q
            : "",
    one = quick(ask) ? ask[0]!.q : "";
  const steps = (m.steps ?? []).filter((s) => !s.task),
    [open, setOpen] = useState(false);
  if (m.role === "user")
    return (
      <>
        {m.text &&
          (chosen ? (
            <dl aria-label="You chose" className={cn(yours, "m-0 flex flex-col gap-2 whitespace-normal")}>
              {chosen.map((x) => (
                <div key={x.q}>
                  <dt className="text-[13px] opacity-65 max-[640px]:text-[15px]">{plain(x.q)}</dt>
                  <dd className="m-0 flex items-start gap-1.5 font-medium">
                    <Icon name="check" className="mt-[0.3em] size-3.5 flex-none" />
                    {x.a}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <Bubble from="you">{m.text}</Bubble>
          ))}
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
      {!!(a.text || a.tail || rest || one) && (
        <Bubble from="kaizen">
          {a.text && (
            <Long long={a.long} lines="max-h-[230px]">
              <Words text={a.text} />
            </Long>
          )}
          {[a.tail, rest, one].filter(Boolean).map((t) => (
            <div key={t} className="[&:not(:first-child)]:mt-2">
              <Words text={t} />
            </div>
          ))}
        </Bubble>
      )}
      {!!ask.length && <Choices list={ask} />}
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
      {!!(steps.length || a.notes.length) && !live && (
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
              {a.notes.map((t, n) => (
                <li key={"n" + n} className="font-sans">
                  {plain(t)}
                </li>
              ))}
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
