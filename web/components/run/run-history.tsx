import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@lib/core";
import { reading, readRun, run, useRunView, type RvHistory } from "@lib/run";
import { Markdown } from "@components/markdown";
import { StateDot } from "@components/shared";
import { Button, Icon, Spinner } from "@web/ui";

const Rows = ({ list, open }: { list: RvHistory[]; open: (c: RvHistory) => void }) =>
  list.map((c) => (
    <button
      key={c.k}
      type="button"
      onClick={() => open(c)}
      className="grid w-full grid-cols-[18px_1fr_auto] items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-left hover:bg-muted max-[640px]:min-h-11"
    >
      <StateDot state={c.state} />
      <b className="truncate font-medium">{c.title}</b>
      <small className="text-[11.5px] text-muted-foreground">{c.line}</small>
    </button>
  ));

// The board's markdown is set small, for a narrow panel. Here it is read as a page: a text column, larger type, headings that stand out.
const PAGE = cn(
  "text-lg leading-[1.7] text-foreground [&_li]:my-1 [&_p]:mb-3.5",
  "[&_:is(h1,h2,h3)]:px-0 [&_h1]:mb-3 [&_h1]:mt-8 [&_h1]:text-[19px] [&_h2]:mb-3 [&_h2]:mt-8 [&_h2]:text-[19px]",
  "[&_h3]:mb-2 [&_h3]:mt-6 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:normal-case [&_h3]:tracking-normal [&_h3]:text-foreground",
  "[&_code]:break-words [&_img]:my-3 [&_img]:rounded-md [&_img]:border [&_img]:border-border",
  "[&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto",
);

// One finished run, read inside the History tab: what was asked, planned, done and checked, one section at a time.
function RunRead({ of, elsewhere, back }: { of: RvHistory; elsewhere: boolean; back: () => void }) {
  const [doc, setDoc] = useState<Record<string, any> | null>(null),
    [pick, setPick] = useState(""),
    top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    void readRun(of).then((d) => live && setDoc(d));
    return () => void (live = false);
  }, [of.k]);
  const { parts, first } = useMemo(() => (doc && !doc.error ? reading(doc, of) : { parts: [], first: "" }), [doc]),
    on = parts.find((p) => p.k === (pick || first));
  return (
    <div ref={top} className="min-h-0 flex-1 overflow-auto">
      <div className="mx-auto max-w-[780px] px-6 pb-16 pt-4 max-[640px]:px-4">
        <div className="mb-4 flex items-center justify-between gap-2">
          <Button size="sm" variant="ghost" className="-ml-2 max-[640px]:min-h-10" onClick={back} autoFocus>
            <Icon name="chev" className="size-3.5 rotate-90" />
            History
          </Button>
          {elsewhere && (
            <Button size="sm" variant="ghost" className="max-[640px]:min-h-10" onClick={() => run.act.openRun(of.k)}>
              Go to its workspace
            </Button>
          )}
        </div>
        <h1 className="text-[24px] font-semibold leading-snug text-strong">{of.title}</h1>
        <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
          <StateDot state={of.state} />
          {of.line}
        </p>
        {!doc && <Spinner className="mt-8" />}
        {doc?.error && <p className="mt-8 text-muted-foreground">{doc.error}</p>}
        {doc && !doc.error && !parts.length && (
          <p className="mt-8 text-muted-foreground">Nothing was written down for this run.</p>
        )}
        {parts.length > 0 && (
          <div
            role="tablist"
            aria-label="Parts of this run"
            className="sticky top-0 z-1 mb-6 mt-5 flex gap-1 overflow-x-auto border-b border-border bg-background"
          >
            {parts.map((p) => (
              <button
                key={p.k}
                type="button"
                role="tab"
                aria-selected={p === on}
                onClick={() => (setPick(p.k), top.current?.scrollTo({ top: 0 }))}
                className={cn(
                  "shrink-0 px-3 py-2.5 text-base text-muted-foreground hover:text-foreground",
                  p === on && "font-medium text-foreground shadow-[inset_0_-2px_var(--accent)]",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
        {on && (
          <div role="tabpanel" className={PAGE}>
            <Markdown text={on.text} />
          </div>
        )}
      </div>
    </div>
  );
}

// The History tab: the workspace's finished runs, newest first, then those of the project's other workspaces. One opens
// here, to read; the run panel keeps the run it was on.
export function RunHistory() {
  const list = useRunView((s) => s.history),
    elsewhere = useRunView((s) => s.elsewhere),
    [open, setOpen] = useState<RvHistory | null>(null),
    rows = useRef<HTMLDivElement>(null),
    at = useRef(0); // how far the list was scrolled, for the way back
  useEffect(() => {
    if (!open && rows.current) rows.current.scrollTop = at.current;
  }, [open]);
  const read = (c: RvHistory) => {
    at.current = rows.current?.scrollTop ?? 0;
    setOpen(c);
  };
  if (open)
    return (
      <RunRead
        key={open.k}
        of={[...list, ...elsewhere].find((c) => c.k === open.k) ?? open}
        elsewhere={elsewhere.some((c) => c.k === open.k)}
        back={() => setOpen(null)}
      />
    );
  return (
    <div ref={rows} className="flex-1 overflow-auto px-4.5 py-3 max-[640px]:px-2">
      {list.length ? (
        <Rows list={list} open={read} />
      ) : (
        <p className="px-2.5 py-1.5 text-muted-foreground">No finished runs in this workspace yet.</p>
      )}
      {elsewhere.length > 0 && (
        <>
          <h3 className="mt-4 mb-1 px-2.5 text-xs font-semibold text-muted-foreground">Other workspaces</h3>
          <Rows list={elsewhere} open={read} />
        </>
      )}
    </div>
  );
}
