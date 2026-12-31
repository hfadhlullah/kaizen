// How a task runs: agent, account, Lite or Full, Explore, Yolo. It starts from your defaults, and can become them.
import { useEffect } from "react";
import { Segmented } from "@components/shared";
import { cn } from "@lib/core";
import { accountSend, loadSettings, saveSetting, setDefaultAgent, setPermissions, useSettings } from "@lib/settings";
import { readAgents, useAgents, type Choice } from "@lib/simple";
import { Button, NativeSelect, Skeleton, Switch } from "@web/ui";
import { small, tall } from "./parts.tsx";

const settingOf = (cfg: any, key: string) => cfg?.rows?.find((r: any) => r.key === key)?.value;
/** Your defaults for a project; undefined until they are read. */
export function useDefaults(dir: string): Choice | undefined {
  const a = useAgents((s) => s[dir]),
    cfg = useSettings((s) => s.data?.cfg);
  useEffect(() => {
    if (!a) void readAgents(dir);
    if (!cfg) void loadSettings();
  }, [dir]);
  if (!a || !cfg) return undefined;
  const agent = a.agents.find((x) => x.cmd === a.default) ?? a.agents[0];
  return {
    kind: settingOf(cfg, "runner") === "lite" ? "lite" : "full",
    agent: agent?.cmd,
    account: agent?.defaultAccount ?? "",
    yolo: !!agent?.bypassDefault,
    explore: !!a.explore,
  };
}
const KEYS = ["kind", "agent", "account", "yolo", "explore"] as const;
export function Options({
  dir,
  value,
  begun,
  onChange,
}: {
  dir: string;
  value?: Choice;
  begun?: boolean; // where it starts is picked beside it
  onChange: (o: Choice) => void;
}) {
  const mine = useDefaults(dir),
    list = useAgents((s) => s[dir]?.agents) ?? [];
  if (!mine) return <Skeleton className="h-56 rounded-[14px]" />;
  const v = value ?? mine,
    agent = list.find((a) => a.cmd === v.agent),
    differs = KEYS.some((k) => (v[k] ?? "") !== (mine[k] ?? "")),
    put = (o: Partial<Choice>) => onChange({ ...v, ...o }),
    row = "flex min-h-11 items-center justify-between gap-3",
    high = "max-[640px]:[&>*]:min-h-11",
    pick = (cmd: string) => {
      const a = list.find((x) => x.cmd === cmd);
      put({ agent: cmd, account: a?.defaultAccount ?? "", yolo: v.yolo && !!a?.yolo });
    };
  const save = async () => {
    if (v.agent !== mine.agent) await setDefaultAgent(v.agent!);
    if (v.kind !== mine.kind) await saveSetting("runner", v.kind);
    if (v.explore !== mine.explore) await saveSetting("explore.enabled", String(!!v.explore));
    if (v.account !== mine.account && agent?.accounts?.length)
      await accountSend({ op: "default", tool: v.agent, id: v.account });
    if (v.yolo !== mine.yolo) await setPermissions(v.yolo ? "bypass" : "own");
    await readAgents(dir);
  };
  return (
    <div
      role="group"
      aria-label="How this task runs"
      className="flex flex-col gap-1 rounded-[14px] border border-border p-3 text-[14px] max-[640px]:text-[16px]"
    >
      <div className={row}>
        <span>Agent</span>
        {list.length > 3 ? (
          <NativeSelect
            aria-label="Agent"
            value={v.agent}
            onChange={(e) => pick(e.target.value)}
            className="w-[150px] min-[641px]:[&>select]:h-9 min-[641px]:[&>select]:text-[14px]"
          >
            {list.map((a) => (
              <option key={a.cmd} value={a.cmd}>
                {a.name}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <Segmented
            label="Agent"
            value={v.agent ?? ""}
            options={list.map((a) => ({ id: a.cmd, label: a.name.replace(/ Code$/, "") }))}
            onChange={pick}
            className={high}
          />
        )}
      </div>
      {!!agent?.accounts?.length && (
        <div className={row}>
          <span>Account</span>
          <NativeSelect
            aria-label="Account"
            value={v.account ?? ""}
            onChange={(e) => put({ account: e.target.value })}
            className="w-[150px] min-[641px]:[&>select]:h-9 min-[641px]:[&>select]:text-[14px]"
          >
            <option value="">Your login</option>
            {agent.accounts.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name || x.label || x.id}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      <div className={row}>
        <span className="min-w-0">
          Run
          <span className={cn(small, "block text-pretty")}>
            {v.kind === "full" ? "A second agent checks the work" : "One agent does it all, faster"}
          </span>
        </span>
        <Segmented
          label="Run"
          value={v.kind}
          options={[
            { id: "lite", label: "Lite" },
            { id: "full", label: "Full" },
          ]}
          onChange={(k) => put({ kind: k as Choice["kind"] })}
          className={cn("flex-none", high)}
        />
      </div>
      {!begun && (
        <label className={row}>
          <span>Explore first</span>
          <Switch checked={!!v.explore} onCheckedChange={(x) => put({ explore: x })} aria-label="Explore first" />
        </label>
      )}
      {agent?.yolo !== false && (
        <label className={row}>
          <span className="min-w-0">
            Yolo<span className={cn(small, "block")}>Runs every command without asking</span>
          </span>
          <Switch checked={v.yolo} onCheckedChange={(x) => put({ yolo: x })} aria-label="Yolo" />
        </label>
      )}
      <div className="flex min-h-9 items-center justify-between gap-3 border-t border-border pt-2">
        <span role="status" className={small}>
          {differs ? "Only for this task" : "Your defaults"}
        </span>
        {differs && (
          <Button className={tall} onClick={() => void save()}>
            Make default
          </Button>
        )}
      </div>
    </div>
  );
}
