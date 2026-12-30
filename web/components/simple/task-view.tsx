// One task: what you asked, where it stands, what it wants from you, the run behind it, and a box that talks to it.
import { useEffect, useRef, useState } from "react";
import { IconButton } from "@components/shared";
import { agentName, conversationItems } from "@lib/task";
import { cn, layerOpen } from "@lib/core";
import {
  askOf,
  canResume,
  edit,
  notesOf,
  reopenSession,
  setSimple,
  showOpen,
  start,
  stop,
  readDetail,
  useDetail,
  useSimple,
  useView,
  WORD,
  type Choice,
  type Item,
} from "@lib/simple";
import { Button, Icon, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@web/ui";
import { Answers, Asked, Body, SeeAgent } from "./decide.tsx";
import { Bubble } from "./bubble.tsx";
import { Composer } from "./composer.tsx";
import { Options } from "./options.tsx";
import { By, escape, Mark, reveal, small, tall } from "./parts.tsx";
import { Details, TaskMenu } from "./run.tsx";
import { Send } from "./ship.tsx";

export function TaskView({
  i,
  onBack,
  onClose,
  back,
  one,
}: {
  i: Item;
  onBack: () => void;
  onClose?: () => void;
  back: string;
  one?: boolean; // the chat's box is beside it: no second box here
}) {
  const d = useDetail(i),
    to = useSimple((s) => s.to),
    [name, setName] = useState<string | null>(null),
    [words, setWords] = useState(""),
    [dir, setDir] = useState(i.dir),
    projects = useView((s) => s.projects),
    [more, setMore] = useState(false),
    [opts, setOpts] = useState<Choice | null>(null),
    [going, setGoing] = useState(false),
    end = useRef<HTMLDivElement>(null),
    ask = askOf(i),
    // Your first words are at the top; what was said since is at the end.
    talk = conversationItems({
      messages: d.data?.task.messages ?? [],
      decision: d.data?.task.decision,
      pendingDecision: d.data?.task.pendingDecision,
    })
      .filter((x) => x.kind === "message")
      .slice(1),
    said = talk.length,
    had = useRef<number | null>(null);
  useEffect(() => {
    if (had.current !== null && said > had.current) reveal(end.current);
    if (d.loaded) had.current = said;
  }, [said, d.loaded]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !layerOpen()) onBack();
    };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  });
  const press = (f: () => Promise<unknown>) => (
    setGoing(true),
    void f().finally(() => (setGoing(false), void readDetail(i)))
  );
  return (
    <div role="region" aria-label={i.title} className="in-right flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="chrome flex h-[52px] flex-none items-center gap-0.5 px-[max(8px,calc(50%-402px))] max-[640px]:h-14">
        <IconButton icon="chev" label={back} className="[&_svg]:rotate-90" onClick={onBack} />
        <span className="flex-1" />
        {i.task && (
          <TaskMenu
            i={i}
            onEdit={() => (setName(i.task!.goal.split("\n")[0]!), setWords(notesOf(i)), setDir(i.dir))}
            onGone={onBack}
          />
        )}
        {onClose && <IconButton icon="x" label="Hide tasks" onClick={onClose} />}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-[max(16px,calc(50%-394px))] pb-5 pt-1 [scrollbar-gutter:stable_both-edges] text-[15px] max-[640px]:px-5 max-[640px]:text-[17px]">
        <div>
          {name === null ? (
            <h2 className="text-balance text-[22px] font-semibold leading-tight text-strong [overflow-wrap:anywhere] max-[640px]:text-[26px]">
              {i.title}
            </h2>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const v = name.trim();
                if (v) press(async () => (await edit(i, v, words, dir)) && setName(null));
              }}
              onKeyDown={(e) => escape(e, () => setName(null))}
              className="flex flex-col gap-2"
            >
              <Input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-label="Task"
                className="h-11 text-[16px]"
              />
              <Textarea
                value={words}
                rows={4}
                onChange={(e) => setWords(e.target.value)}
                aria-label="Notes"
                placeholder="Anything the agent should know"
                className="rounded-md border border-border bg-card px-3 py-2 focus-visible:border-muted-foreground text-[15px] max-[640px]:text-[16px]"
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Select value={dir} onValueChange={setDir}>
                  <SelectTrigger aria-label="Project" className="mr-auto h-9 max-w-[200px] max-[640px]:h-11">
                    <SelectValue placeholder="Home" />
                  </SelectTrigger>
                  <SelectContent>
                    {projects.map((p) => (
                      <SelectItem key={p.dir} value={p.dir}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button className={tall} onClick={() => setName(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" className={tall} disabled={going || !name.trim()}>
                  Save
                </Button>
              </div>
            </form>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
            <span className="flex items-center gap-2">
              <Mark i={i} />
              {WORD[i.state]}
            </span>
            <By i={i} />
          </div>
        </div>
        {i.outside && (
          <p className="text-pretty text-muted-foreground">
            You gave this to {agentName(i.agent)} directly, in {i.dir}.{" "}
            {i.state === "input"
              ? "It is open in another terminal, so answer it there."
              : "It is open in another terminal, so here you can only follow it."}
          </p>
        )}
        {i.task && <Asked i={i} d={d} />}
        {d.failed && <p className={small}>The board did not answer. What shows here may be old.</p>}
        {i.state === "working" && i.task && (
          <div className="flex gap-2">
            <SeeAgent i={i} />
            {i.task.actions?.stop && (
              <Button className={tall} disabled={going} onClick={() => press(() => stop(i))}>
                Stop
              </Button>
            )}
          </div>
        )}
        {i.task && <Body i={i} d={d} />}
        {ask && <Answers i={i} d={d} wide />}
        {i.state === "todo" && (
          <>
            <div className="flex gap-2">
              <Button
                variant="primary"
                className={tall}
                disabled={going}
                onClick={() => press(() => start(i, opts ?? undefined))}
              >
                Start now
              </Button>
              <Button className={tall} aria-expanded={more} onClick={() => setMore(!more)}>
                {more ? "Less" : "More"}
              </Button>
            </div>
            {more && <Options dir={i.dir} value={opts ?? undefined} onChange={setOpts} />}
          </>
        )}
        {i.state === "done" && <Send i={i} d={d} />}
        {i.state === "done" && !i.session && canResume(i) && (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              className={tall}
              disabled={going}
              onClick={() =>
                press(async () => {
                  const key = await reopenSession(i);
                  if (key) showOpen(key);
                })
              }
            >
              <Icon name="term" className="size-4" />
              Continue session
            </Button>
            <span className={small}>Its agent, with all it knows about this task</span>
          </div>
        )}
        {i.task && <Details i={i} d={d} />}
        {!!talk.length && (
          <div className="flex flex-col gap-2">
            {talk.map((x) =>
              x.kind === "message" ? (
                <Bubble key={x.m.id} from={x.user ? "you" : "kaizen"}>
                  <span className="whitespace-pre-wrap">{x.m.text}</span>
                </Bubble>
              ) : null,
            )}
            <div ref={end} />
          </div>
        )}
      </div>
      {i.session && (
        <div className="flex-none border-t border-border p-3">
          <Button className="press h-10 w-full" onClick={() => showOpen(i.session!)}>
            Open its terminal
          </Button>
        </div>
      )}
      {i.task && one && (
        <div className="flex-none border-t border-border p-3">
          <Button
            className="press h-10 w-full"
            aria-pressed={to === i.key}
            onClick={() => setSimple({ to: to === i.key ? null : i.key })}
          >
            <Icon name="ask" className="size-4" />
            Message about this task
          </Button>
        </div>
      )}
      {i.task && !one && (
        <Composer
          project={i.dir}
          item={i}
          className="mx-[max(24px,calc(50%-386px))] mb-3 flex-none max-[640px]:mx-5 max-[640px]:mb-[calc(14px+env(safe-area-inset-bottom))]"
        />
      )}
    </div>
  );
}
