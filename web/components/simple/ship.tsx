// Sending finished work on: the commit message, Commit & push, and for work on its own branch the pull request. Nothing
// leaves this computer until one of these is pressed.
import { useState } from "react";
import { ask, cn } from "@lib/core";
import { gitPendingIn, gitShownIn, PR_WORD, steps, targetOf, type StepId } from "@lib/git";
import { commitMsg } from "@lib/markdown";
import { cardOf, commitHere, readDetail, ship, suggestMessage, useDetail, type Detail, type Item } from "@lib/simple";
import { Button, Icon, Input, Spinner, Textarea } from "@web/ui";
import { escape, small, tall } from "./parts.tsx";

const pf = async (found: any) =>
  ask({
    title: "Other work needs a look first",
    description: (found?.issues ?? [])
      .map((x: any) => x.what + (x.files?.length ? `: ${x.files.slice(0, 4).join(", ")}` : ""))
      .join(". "),
    confirmLabel: "Go ahead anyway",
    danger: true,
  });
const first = (s: string) => s.split("\n")[0]!;
const messageOf = (i: Item, d: Detail) => commitMsg(d.run?.impl) || i.title;
const pending = (i: Item, d: Detail) => {
  const c = cardOf(i);
  return !!c && !!d.run && gitPendingIn(c, d.run);
};
const push = async (i: Item, d: Detail, message: string) => {
  const ok = await ship(
    i,
    "/commit",
    { message: d.run!.git!.files.length ? message : "", files: d.run!.git!.files },
    pf,
  );
  await readDetail(i);
  return ok;
};
/** The one button on a finished task's card in the chat. */
export function Ship({ i }: { i: Item }) {
  const d = useDetail(i),
    [going, setGoing] = useState(false);
  if (going)
    return (
      <span role="status" className="flex h-9 items-center gap-2 pr-2">
        <Spinner className="size-4" />
        Pushing
      </span>
    );
  if (!pending(i, d) || !d.run?.git?.files.length) return null;
  return (
    <Button
      variant="primary"
      className={tall}
      onClick={() => (setGoing(true), void push(i, d, messageOf(i, d)).finally(() => setGoing(false)))}
    >
      Commit & push
    </Button>
  );
}
export function Send({ i, d }: { i: Item; d: Detail }) {
  const g = d.run?.git,
    b = d.run?.branch ?? null,
    [typed, setTyped] = useState<string | null>(null),
    [busy, setBusy] = useState(""),
    [draft, setDraft] = useState<{ title: string; body: string; draft: boolean } | null>(null);
  const c = cardOf(i),
    all = g && c && gitShownIn(c, d.run) ? steps(g, b) : [];
  // Work on its own branch is not done when it is committed: its pull request comes after, with nothing left to push.
  if (!g || !all.some((x) => !x.why)) return b?.pr ? <PrLine pr={b.pr} /> : null;
  const can = (a: StepId) => all.find((x) => x.a === a && !x.why),
    message = typed ?? messageOf(i, d),
    run = async <T,>(id: string, f: () => Promise<T>) => {
      setBusy(id);
      const r = await f();
      await readDetail(i);
      setBusy("");
      return r;
    },
    // Sent: the next changes get a message of their own. Kept when it failed.
    committed = async (id: string, f: () => Promise<boolean>) => {
      if (await run(id, f)) setTyped(null);
    },
    pr = (op: string, extra: object = {}) => run(op, () => ship(i, "/pr", { op, ...extra }, pf)),
    write = (draft: boolean) => setDraft({ title: first(messageOf(i, d)), body: `Run ${d.run!.id}.`, draft });
  if (draft && !busy)
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void pr("create", { ...draft, title: draft.title.trim() }).then((ok) => ok && setDraft(null));
        }}
        onKeyDown={(e) => escape(e, () => setDraft(null))}
        className="flex flex-col gap-3"
      >
        <label className="flex flex-col gap-1.5">
          <span className={small}>Pull request title</span>
          <Input
            autoFocus
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            className="h-10 text-[14px] max-[640px]:h-11 max-[640px]:text-[16px]"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={small}>Description</span>
          <Textarea
            value={draft.body}
            rows={4}
            onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            className="rounded-md border border-border bg-card px-3 py-2 focus-visible:border-muted-foreground text-[14px] max-[640px]:text-[16px]"
          />
        </label>
        <div className="flex justify-end gap-2">
          <Button className={tall} onClick={() => setDraft(null)}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" className={tall} disabled={!draft.title.trim()}>
            {draft.draft ? "Create draft" : "Create PR"}
          </Button>
        </div>
      </form>
    );
  return (
    <div className="flex flex-col gap-3">
      {!!g.files.length && (
        <label className="flex flex-col gap-1.5">
          <span className="flex items-center justify-between gap-2">
            <span className={small}>Commit message</span>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void run("write", async () => setTyped((await suggestMessage(i)) || message))}
              className={cn(small, "min-h-8 hover:text-foreground max-[640px]:min-h-11")}
            >
              {busy === "write" ? "Writing" : "Write it for me"}
            </button>
          </span>
          <Textarea
            value={message}
            rows={Math.min(5, message.split("\n").length)}
            onChange={(e) => setTyped(e.target.value)}
            className="rounded-md border border-border bg-card px-3 py-2 focus-visible:border-muted-foreground text-[14px] max-[640px]:text-[16px]"
          />
        </label>
      )}
      {b?.pr && <PrLine pr={b.pr} />}
      {busy && busy !== "write" ? (
        <span role="status" className="flex h-9 items-center gap-2">
          <Spinner className="size-4" />
          {busy === "push" ? "Pushing" : busy === "commit" ? "Committing" : "Asking GitHub"}
        </span>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {(can("commitpush") || can("push")) && (
            <Button
              variant="primary"
              className={tall}
              disabled={!!g.files.length && !message.trim()}
              onClick={() => void committed("push", () => push(i, d, message))}
            >
              {can("commitpush") ? "Commit & push" : "Push"}
            </Button>
          )}
          {!!g.files.length && (
            <Button
              className={tall}
              title="Keeps it on this computer until you push"
              disabled={!message.trim()}
              onClick={() =>
                void committed("commit", () =>
                  commitHere(
                    i,
                    (g.rows ?? []).filter((r) => !r.staged).map((r) => r.path),
                    message,
                  ),
                )
              }
            >
              Commit
            </Button>
          )}
          {can("pr") && (
            <Button variant="primary" className={tall} onClick={() => write(false)}>
              Create PR
            </Button>
          )}
          {can("draft") && (
            <Button className={tall} onClick={() => write(true)}>
              Draft PR
            </Button>
          )}
          {b?.pr?.draft && b.pr.state === "OPEN" && (
            <Button className={tall} onClick={() => void pr("ready")}>
              Mark ready
            </Button>
          )}
          {can("merge") && (
            <Button
              variant="primary"
              className={tall}
              onClick={async () => {
                if (
                  await ask({
                    title: `Merge into ${b!.base}?`,
                    description: `This puts the work in ${b!.base}.`,
                    confirmLabel: "Merge",
                  })
                )
                  void pr("merge");
              }}
            >
              Merge PR
            </Button>
          )}
          {can("remove") && (
            <Button className={tall} onClick={() => void pr("remove")}>
              Remove worktree
            </Button>
          )}
          {!!g.files.length && <span className={small}>to {targetOf(g, b)}</span>}
        </div>
      )}
    </div>
  );
}
const PrLine = ({ pr }: { pr: { number: number; state: string; draft?: boolean; url: string } }) => (
  <a
    href={pr.url}
    target="_blank"
    rel="noopener noreferrer"
    className="flex min-h-9 items-center gap-2 hover:underline max-[640px]:min-h-11"
  >
    <Icon
      name={pr.state === "MERGED" ? "check" : "link"}
      className={cn("size-4", pr.state === "MERGED" ? "text-success" : "text-muted-foreground")}
    />
    Pull request {pr.number},{" "}
    {(pr.draft && pr.state === "OPEN" ? "draft" : ((PR_WORD as any)[pr.state] ?? pr.state)).toLowerCase()}
  </a>
);
