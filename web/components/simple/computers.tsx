// The bottom of the side menu: what Claude and Codex have used, and the computer this kaizen is on. Its popup goes to kaizen
// on another computer of the tailnet, and shows what this one has left and what runs on it.
import { useEffect, useState } from "react";
import { Computer, DeviceRow, UsageChips } from "@components/phone";
import { WakeSign } from "@components/shared";
import { AgentMark } from "@components/task";
import { useFooter } from "@lib/footer";
import { loadBoards, usePhone } from "@lib/phone";
import {
  heaviest,
  killTerminal,
  loadDisk,
  loadPorts,
  loadResources,
  setResources,
  size,
  stopPortOf,
  useResources,
  wsName,
} from "@lib/resources";
import { goTab } from "@lib/simple";
import { Button, Icon, Skeleton } from "@web/ui";
import { Pop, small, tall, useNarrow } from "./parts.tsx";

const head = "px-3 pb-0.5 pt-2 text-[13px] font-medium text-muted-foreground max-[640px]:text-[15px]";
const Meter = ({ name, used, of }: { name: string; used: number; of: number }) => (
  <div className="px-3 py-1.5">
    <div className="flex justify-between gap-3">
      <span>{name}</span>
      <span className="tabular-nums text-muted-foreground">
        {size(used)} of {size(of)}
      </span>
    </div>
    <div
      role="meter"
      aria-label={name}
      aria-valuenow={Math.round((used / (of || 1)) * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"
    >
      <div
        className="h-full rounded-full bg-foreground"
        style={{ width: `${Math.min(100, (used / (of || 1)) * 100)}%` }}
      />
    </div>
  </div>
);
function Resources({ name }: { name: string }) {
  const { res, disk, ports, confirm, confirmPort, failed } = useResources(),
    [all, setAll] = useState(false);
  useEffect(() => {
    void Promise.all([loadResources(), loadDisk(), loadPorts()]);
    const t = setInterval(() => void loadResources(), 5000);
    return () => (clearInterval(t), setResources({ confirm: "", confirmPort: 0, failed: "" }));
  }, []);
  const terms = res ? heaviest(res.terminals) : [],
    used = disk?.rows.reduce((n, r) => n + r.bytes, 0) ?? 0,
    line = "flex min-h-11 items-center gap-2.5 pl-3 pr-1.5";
  return (
    <div
      role="group"
      aria-label={`Resources on ${name}`}
      className="mt-1.5 border-t border-border text-[14px] max-[640px]:text-[16px]"
    >
      <h3 className={head}>{name} now</h3>
      {res ? (
        <Meter name="Memory" used={res.system.used} of={res.system.total} />
      ) : (
        <Skeleton className="mx-3 my-2 h-7 rounded-md" />
      )}
      {!!disk && (
        <p className="flex justify-between gap-3 px-3 py-1.5">
          <span>kaizen's storage</span>
          <span className="tabular-nums text-muted-foreground">
            {disk.scanning && !used ? "Counting" : size(disk.total || used)}
          </span>
        </p>
      )}
      {!!ports?.length && <h3 className={head}>Ports</h3>}
      {ports?.map((p) => (
        <div key={p.port} className={line}>
          <span className="tabular-nums">{p.port}</span>
          <span className={`${small} min-w-0 flex-1 truncate`}>{p.project || p.name}</span>
          {confirmPort === p.port ? (
            <>
              <Button className={tall} onClick={() => setResources({ confirmPort: 0 })}>
                Keep
              </Button>
              <Button variant="danger" className={tall} onClick={() => void stopPortOf(p.port)}>
                Stop
              </Button>
            </>
          ) : (
            <Button
              variant="ghost"
              className={tall}
              aria-label={`Stop port ${p.port}`}
              onClick={() => setResources({ confirmPort: p.port })}
            >
              Stop
            </Button>
          )}
        </div>
      ))}
      <h3 className={head}>Running</h3>
      {(all ? terms : terms.slice(0, 6)).map((t) => (
        <div key={t.key} className={line}>
          {t.agent && t.agent !== "shell" ? (
            <AgentMark agent={t.agent} size="sm" />
          ) : (
            <Icon name="term" className="size-4 flex-none text-muted-foreground" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate">{t.title}</span>
            <span className={`${small} block truncate`}>
              {wsName(t)}
              {t.rss ? `, ${size(t.rss)}` : ""}
            </span>
          </span>
          {confirm === t.key ? (
            <>
              <Button className={tall} onClick={() => setResources({ confirm: "" })}>
                Keep
              </Button>
              <Button variant="danger" className={tall} onClick={() => void killTerminal(t.key)}>
                Kill
              </Button>
            </>
          ) : (
            <Button
              variant="ghost"
              className={tall}
              aria-label={`Kill ${t.title}`}
              onClick={() => setResources({ confirm: t.key })}
            >
              Kill
            </Button>
          )}
        </div>
      ))}
      {terms.length > 6 && !all && (
        <Button variant="ghost" className={`${tall} ml-1`} onClick={() => setAll(true)}>
          Show {terms.length - 6} more
        </Button>
      )}
      {res && !terms.length && <p className="px-3 py-1.5 text-muted-foreground">Nothing is running.</p>}
      {failed && (
        <p role="alert" className="px-3 py-1.5 text-danger">
          {failed}
        </p>
      )}
    </div>
  );
}
export function Computers() {
  const { usage, net } = useFooter(),
    boards = usePhone((s) => s.boards),
    phone = useNarrow(),
    name = net.self?.name ?? "This computer";
  return (
    <div className="flex flex-none items-center gap-3 border-t border-border py-2.5 pl-4 pr-2.5 max-[640px]:px-4 max-[640px]:pb-[calc(18px+env(safe-area-inset-bottom))]">
      {!!usage?.length && <UsageChips list={usage} side="top" />}
      {/* the microphone is never open without a sign; a phone has it beside the title */}
      <WakeSign onOpen={() => goTab("settings")} />
      <Pop
        title="Kaizen on your tailnet"
        side="top"
        align="end"
        className="w-[320px]"
        onOpen={() => void loadBoards()}
        trigger={
          <button
            type="button"
            aria-label={`Kaizen on ${name}. Switch to another computer`}
            title="Switch to kaizen on another computer"
            className="ml-auto flex h-9 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-[14px] hover:bg-muted max-[640px]:h-11 max-[640px]:text-[16px]"
          >
            <Icon
              sprite="r"
              name="desk"
              className="size-4 flex-none fill-none stroke-current stroke-[1.8] text-muted-foreground"
            />
            <span className="min-w-0 truncate">{name}</span>
            <Icon name="chev" className="size-3.5 flex-none text-muted-foreground" />
          </button>
        }
      >
        {() => (
          <>
            {!phone && <h3 className={head}>Kaizen on your tailnet</h3>}
            <DeviceRow name={name} online>
              You are here
            </DeviceRow>
            {boards?.map((d) => (
              <Computer key={d.dns} d={d} className="rounded-md hover:bg-muted" />
            ))}
            {!boards?.length && (
              <p role="status" className={`${small} px-3 pb-1`}>
                {!net.tailscale
                  ? "Tailscale is off, so no other computer shows."
                  : boards
                    ? "No other computer runs kaizen right now."
                    : "Looking for your other computers…"}
              </p>
            )}
            <Resources name={name} />
          </>
        )}
      </Pop>
    </div>
  );
}
