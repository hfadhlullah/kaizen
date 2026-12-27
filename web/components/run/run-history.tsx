import { run, useRunView, type RvHistory } from "@lib/run";
import { StateDot } from "@components/shared";

const Rows = ({ list, open }: { list: RvHistory[]; open: (k: string) => void }) =>
  list.map((c) => (
    <button
      key={c.k}
      type="button"
      onClick={() => open(c.k)}
      className="grid w-full grid-cols-[18px_1fr_auto] items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-left hover:bg-muted max-[640px]:min-h-11"
    >
      <StateDot state={c.state} />
      <b className="truncate font-medium">{c.title}</b>
      <small className="text-[11.5px] text-muted-foreground">{c.line}</small>
    </button>
  ));

// The History tab: the workspace's finished runs, newest first; one opens read-only in the run panel. Those of the
// project's other workspaces follow, and open there.
export function RunHistory() {
  const list = useRunView((s) => s.history),
    elsewhere = useRunView((s) => s.elsewhere);
  return (
    <div className="flex-1 overflow-auto px-4.5 py-3 max-[640px]:px-2">
      {list.length ? (
        <Rows list={list} open={(k) => run.act.pick(k)} />
      ) : (
        <p className="px-2.5 py-1.5 text-muted-foreground">No finished runs in this workspace yet.</p>
      )}
      {elsewhere.length > 0 && (
        <>
          <h3 className="mt-4 mb-1 px-2.5 text-xs font-semibold text-muted-foreground">Other workspaces</h3>
          <Rows list={elsewhere} open={(k) => run.act.openRun(k)} />
        </>
      )}
    </div>
  );
}
