// The Board: the same tasks in four columns, on a computer. A press opens the task beside it.
import { useState } from "react";
import { useSimple, useView, type Item, type State } from "@lib/simple";
import { Input, NativeSelect } from "@web/ui";
import { By, Mark, small } from "./parts.tsx";
import { goneKey } from "./run.tsx";

const COLS: [string, State[]][] = [
    ["To do", ["todo"]],
    ["In progress", ["working"]],
    ["Needs you", ["input", "review", "failed"]],
    ["Done", ["done"]],
  ],
  MAX = 60; // cards a column draws: hundreds are done
const pick = "[&>select]:h-9 [&>select]:text-[14px]";
export function Board({ onTask }: { onTask: (i: Item) => void }) {
  const { items, projects } = useView(),
    pending = useSimple((s) => s.pending),
    [p, setP] = useState(""),
    [q, setQ] = useState(""),
    [old, setOld] = useState(false),
    words = q.trim().toLowerCase(),
    all = items.filter(
      (i) =>
        i.task &&
        (!p || i.dir === p) &&
        (i.title + " " + i.project).toLowerCase().includes(words) &&
        !pending[goneKey(i)],
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-none items-center gap-2 px-5 pb-3">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Filter the board"
          placeholder="Filter"
          className="h-9 max-w-[220px] text-[14px]"
        />
        <NativeSelect
          aria-label="Project"
          value={p}
          onChange={(e) => setP(e.target.value)}
          className={`w-[180px] ${pick}`}
        >
          <option value="">All projects</option>
          {projects.map((x) => (
            <option key={x.dir} value={x.dir}>
              {x.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Order"
          value={old ? "old" : "new"}
          onChange={(e) => setOld(e.target.value === "old")}
          className={`w-[130px] ${pick}`}
        >
          <option value="new">Newest</option>
          <option value="old">Oldest</option>
        </NativeSelect>
      </div>
      <div className="grid min-h-0 flex-1 auto-cols-[minmax(216px,1fr)] grid-flow-col gap-3 overflow-x-auto px-5 pb-5">
        {COLS.map(([name, has]) => {
          const list = all.filter((i) => has.includes(i.state)).sort((a, b) => (old ? a.at - b.at : b.at - a.at));
          return (
            <div role="group" key={name} aria-label={name} className="flex min-h-0 flex-col gap-2 overflow-y-auto">
              <h2 className="flex flex-none gap-2 text-[13px] font-semibold">
                {name}
                <span className="font-normal tabular-nums text-muted-foreground">{list.length}</span>
              </h2>
              {list.slice(0, MAX).map((i) => (
                <button
                  key={i.key}
                  type="button"
                  onClick={() => onTask(i)}
                  className="flex flex-none flex-col gap-2 rounded-[14px] border border-border bg-card p-3 text-left hover:border-muted-foreground"
                >
                  <span className="flex items-start gap-2.5 text-[14px] font-medium">
                    <span className="mt-0.5">
                      <Mark i={i} />
                    </span>
                    <span className="line-clamp-3 min-w-0 text-pretty [overflow-wrap:anywhere]">{i.title}</span>
                  </span>
                  <span className="line-clamp-2 text-pretty text-[13px] text-muted-foreground">{i.line}</span>
                  <By i={i} />
                </button>
              ))}
              {list.length > MAX && <p className={`${small} px-1`}>{list.length - MAX} more. Filter to find one.</p>}
              {!list.length && <p className={`${small} px-1`}>Nothing here.</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
