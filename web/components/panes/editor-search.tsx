import { useEffect, useRef, useState } from "react";
import { ask, toast } from "@lib/core";
import {
  replacePlan,
  replaceProject,
  replaceSummary,
  searchProject,
  fileLeaf,
  type EdWs,
  type Root,
  type SearchHits,
} from "@lib/editor";
import { dirtyFiles, gotoAt, recheck } from "@lib/run";
import { Button, Icon } from "@web/ui";

const toggle = (on: boolean) =>
  "grid h-6 min-w-6 shrink-0 place-items-center rounded-sm border px-1 text-xs " +
  (on ? "border-[var(--accent)] bg-muted text-foreground" : "border-transparent text-muted-foreground hover:bg-muted");

// Search in the project: the board reads every text file of the folder (git's list, ignored files left out), results are grouped
// by file, a click opens the file at the line. Replace all rewrites only files that are not open with unsaved edits and have not
// changed since the search; the board says which it skipped.
export function EditorSearch({
  wsk,
  id,
  w,
  root,
  onClose,
  seed,
}: {
  wsk: string;
  id: string;
  w: EdWs;
  root: Root;
  onClose: () => void;
  seed: string;
}) {
  const [q, setQ] = useState(seed),
    [rep, setRep] = useState(""),
    [regex, setRegex] = useState(false),
    [matchCase, setMatchCase] = useState(false),
    [hits, setHits] = useState<SearchHits | null>(null),
    [hitsFor, setHitsFor] = useState(""),
    seq = useRef(0),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false),
    input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  useEffect(() => {
    if (seed) setQ(seed);
  }, [seed]);

  const key = JSON.stringify([q, regex, matchCase, root]); // what the results on screen were searched with
  const run = async () => {
    if (!q) return setHits(null);
    const n = ++seq.current;
    setBusy(true);
    const r = await searchProject(w, root, { q, regex, matchCase });
    if (n !== seq.current) return; // a newer search is on its way
    setBusy(false);
    if (r.ok) {
      setHits(r.hits);
      setHitsFor(key);
      setErr("");
    } else {
      setHits(null);
      setErr(r.why);
    }
  };
  // Searching follows typing after a short pause.
  useEffect(() => {
    const t = setTimeout(() => void run(), 300);
    return () => clearTimeout(t);
  }, [q, regex, matchCase, root]);

  const replaceAll = async () => {
    if (!hits || !hits.files.length || hitsFor !== key) return;
    const plan = replacePlan(hits, dirtyFiles(wsk, root));
    if (!plan.files.length) return toast("Every matching file has unsaved edits: save or close them first.");
    const text =
      `${plan.matches} match${plan.matches === 1 ? "" : "es"} in ${plan.files.length} file${plan.files.length === 1 ? "" : "s"} will become “${rep}”.` +
      (plan.skipped.length ? ` ${plan.skipped.length} open with unsaved edits will be skipped.` : "") +
      (hits.truncated ? " The search stopped early, so run it again for the rest." : "");
    if (
      !(await ask({ title: "Replace in the project?", description: text, confirmLabel: "Replace all", danger: true }))
    )
      return;
    setBusy(true);
    if (/[\r\n]/.test(rep)) return toast("The replacement must be one line.");
    const r = await replaceProject(w, root, {
      q,
      regex,
      matchCase,
      replace: rep,
      files: plan.files.map((f) => ({ path: f.path, hash: f.hash })),
    });
    setBusy(false);
    if (!r.ok) return toast(r.why);
    toast(replaceSummary(r.results, plan.skipped));
    void recheck(wsk, id, w); // open clean files follow the disk
    void run();
  };

  return (
    <div
      className="flex w-[340px] shrink-0 flex-col border-l border-border bg-card text-sm"
      role="search"
      aria-label="Search in project"
    >
      <div className="flex items-center gap-1 border-b border-border px-2 py-1.5">
        <span className="flex-1 text-xs uppercase tracking-[.06em] text-muted-foreground">Search</span>
        <button
          type="button"
          aria-label="Close search"
          className="grid size-6 place-items-center rounded-sm text-muted-foreground hover:bg-muted"
          onClick={onClose}
        >
          <Icon name="x" className="size-3" />
        </button>
      </div>
      <div className="flex flex-col gap-1.5 border-b border-border p-2">
        <div className="flex items-center gap-1">
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && onClose()}
            placeholder="Search"
            aria-label="Search"
            spellCheck={false}
            className="h-7 min-w-0 flex-1 rounded-sm border border-border bg-background px-2"
          />
          <button
            type="button"
            aria-label="Match case"
            aria-pressed={matchCase}
            title="Match case"
            className={toggle(matchCase)}
            onClick={() => setMatchCase(!matchCase)}
          >
            Aa
          </button>
          <button
            type="button"
            aria-label="Regular expression"
            aria-pressed={regex}
            title="Regular expression"
            className={toggle(regex)}
            onClick={() => setRegex(!regex)}
          >
            .*
          </button>
        </div>
        <div className="flex items-center gap-1">
          <input
            value={rep}
            onChange={(e) => setRep(e.target.value)}
            placeholder="Replace"
            aria-label="Replace with"
            spellCheck={false}
            className="h-7 min-w-0 flex-1 rounded-sm border border-border bg-background px-2"
          />
          <Button
            size="sm"
            disabled={busy || !hits?.files.length || hitsFor !== key}
            onClick={() => void replaceAll()}
            title="Replace in every file listed"
          >
            Replace all
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-1">
        {err && <p className="px-2 py-1.5 text-danger">{err}</p>}
        {!err && hits && !hits.files.length && q && (
          <p className="px-2 py-1.5 text-muted-foreground">{busy ? "Searching…" : "No results."}</p>
        )}
        {hits && hits.files.length > 0 && (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            {hits.total} result{hits.total === 1 ? "" : "s"} in {hits.files.length} file
            {hits.files.length === 1 ? "" : "s"}
            {hits.truncated ? " (more not shown: narrow the search)" : ""}
          </p>
        )}
        {hits?.files.map((f) => (
          <div key={f.path} className="mb-1">
            <div className="truncate px-2 py-0.5 text-xs font-medium text-foreground" title={f.path}>
              {fileLeaf(f.path)}{" "}
              <span className="font-normal text-muted-foreground">
                {f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : ""}
              </span>
            </div>
            {f.matches.map((m, i) => (
              <button
                key={i}
                type="button"
                className="flex w-full items-baseline gap-2 rounded-sm px-2 py-0.5 text-left hover:bg-muted"
                onClick={() => gotoAt(wsk, id, f.path, m.line, m.col)}
              >
                <span className="w-8 shrink-0 text-right text-xs text-muted-foreground">{m.line}</span>
                <span className="min-w-0 truncate font-mono text-xs">{m.text.trim()}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
