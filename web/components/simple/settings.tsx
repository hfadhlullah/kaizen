// Settings in Simple: one page with the few choices people make every week. Everything else is in Full's Settings.
import { useEffect, useState, type ReactNode } from "react";
import { Segmented } from "@components/shared";
import { cn } from "@lib/core";
import { setWake, useWake } from "@lib/dictation";
import {
  available,
  getVer,
  gotVer,
  loadSettings,
  saveSetting,
  setBrowserPref,
  setDefaultAgent,
  setNotify,
  setPermissions,
  upgrade,
  upToDate,
  useSettings,
  useUpdate,
} from "@lib/settings";
import { fullHref } from "@lib/simple";
import { Button, Icon, NativeSelect, Skeleton, Switch } from "@web/ui";
import { small, tall } from "./parts.tsx";

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <div role="group" aria-label={title} className="flex-none">
    <h2 className="px-1 pb-2 text-[13px] font-medium text-muted-foreground max-[640px]:text-[15px]">{title}</h2>
    <div className="divide-y divide-border overflow-hidden rounded-[14px] border border-border bg-card">{children}</div>
  </div>
);
const Row = ({ label, sub, wide, children }: { label: string; sub?: string; wide?: boolean; children: ReactNode }) => (
  <div
    className={cn(
      "flex min-h-[52px] items-center gap-4 px-4 py-2.5 max-[640px]:min-h-14",
      wide && "max-[640px]:flex-col max-[640px]:items-stretch max-[640px]:gap-2.5 max-[640px]:py-3.5",
    )}
  >
    <span className="min-w-0 flex-1">
      <span className="block">{label}</span>
      {sub && <span className={cn(small, "block text-pretty")}>{sub}</span>}
    </span>
    {children}
  </div>
);
const Link = ({ page, sub, children }: { page?: string; sub?: string; children: ReactNode }) => (
  <a
    href={fullHref({ view: "settings", ...(page ? { page } : {}) })}
    className="flex min-h-[52px] w-full items-center gap-4 px-4 py-2.5 no-underline hover:bg-muted max-[640px]:min-h-14"
  >
    <span className="min-w-0 flex-1">
      <span className="block">{children}</span>
      {sub && <span className={cn(small, "block")}>{sub}</span>}
    </span>
    <span className={cn(small, "flex-none")}>Open in Full</span>
  </a>
);
export function Settings() {
  const { data, prefs, local } = useSettings(),
    wake = useWake(),
    ver = useUpdate((s) => s.ver),
    [check, setCheck] = useState("");
  useEffect(() => {
    void loadSettings();
  }, []);
  if (!data)
    return (
      <div className="mx-auto flex w-full max-w-[640px] flex-col gap-4 p-4">
        <Skeleton className="h-72 rounded-[14px]" />
        <Skeleton className="h-40 rounded-[14px]" />
      </div>
    );
  const value = (key: string) => String(local[key] ?? data.cfg?.rows.find((r) => r.key === key)?.value ?? ""),
    wide =
      "flex-none max-[640px]:flex max-[640px]:[&>*]:min-h-11 max-[640px]:[&>*]:flex-auto max-[640px]:[&>*]:text-[15px]",
    flip = (key: string, label: string) => (
      <Switch
        aria-label={label}
        checked={value(key) === "true"}
        onCheckedChange={(v) => void saveSetting(key, String(v))}
      />
    ),
    agents = (data.agents?.agents ?? []).filter((a: any) => a.enabled !== false && a.installed !== false),
    agent = value("agent.default"),
    yolo = data.agents?.permissions === "bypass",
    look = async () => {
      setCheck("Checking…");
      const v = await getVer(true).catch(() => null);
      if (v) gotVer(v);
      setCheck(!v ? "Could not check. Are you online?" : available(v) ? "" : upToDate(v));
    };
  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-7 px-4 pb-8 pt-2 text-[15px] max-[640px]:text-[17px]">
      <Group title="Agent">
        <Row label="New work goes to" sub="It answers the chat too." wide>
          <NativeSelect
            aria-label="New work goes to"
            value={agents.some((a: any) => a.cmd === agent) ? agent : "auto"}
            onChange={(e) => void setDefaultAgent(e.target.value)}
            className="w-[180px] max-[640px]:w-full min-[641px]:[&>select]:h-9"
          >
            <option value="auto">Automatic</option>
            {agents.map((a: any) => (
              <option key={a.cmd} value={a.cmd}>
                {a.name}
              </option>
            ))}
          </NativeSelect>
        </Row>
        <Row label="Show me the plan first" sub="A run waits for your OK before it changes anything.">
          {flip("approvals.plan", "Show me the plan first")}
        </Row>
        <Row
          label="How tasks run"
          sub={
            value("runner") === "lite"
              ? "Lite: one agent does it all, faster."
              : "Full: a second agent checks the work."
          }
          wide
        >
          <Segmented
            label="How tasks run"
            value={value("runner") === "lite" ? "lite" : "full"}
            options={[
              { id: "lite", label: "Lite" },
              { id: "full", label: "Full" },
            ]}
            onChange={(v) => void saveSetting("runner", v)}
            className={wide}
          />
        </Row>
        <Row label="Yolo" sub="Agents run every command without asking.">
          <Switch aria-label="Yolo" checked={yolo} onCheckedChange={(v) => void setPermissions(v ? "bypass" : "own")} />
        </Row>
        <Row label="Commit when a task is done" sub="It never pushes by itself.">
          {flip("git.auto_commit", "Commit when a task is done")}
        </Row>
        <Link page="agents">Accounts, models and permissions</Link>
        <Link page="approvals">Approvals and automatic fixes</Link>
      </Group>
      <Group title="This device">
        <Row label="Theme" wide>
          <Segmented
            label="Theme"
            value={prefs.theme || "system"}
            options={[
              { id: "system", label: "System" },
              { id: "light", label: "Light" },
              { id: "dark", label: "Dark" },
            ]}
            onChange={(v) => setBrowserPref("theme", v)}
            className={wide}
          />
        </Row>
        <Row label="Notify me when a task needs me">
          <Switch aria-label="Notify me when a task needs me" checked={!!prefs.notify} onCheckedChange={setNotify} />
        </Row>
        <Row label="Say “Hey Kaizen” to talk" sub={wake.on && wake.why ? wake.why : undefined}>
          <Switch aria-label="Say Hey Kaizen to talk" checked={wake.on} onCheckedChange={setWake} />
        </Row>
        <Link page="keyboard">Microphone, language and your voice</Link>
      </Group>
      <Group title="kaizen">
        <Row label={ver ? `Version ${ver.version}` : "Version"} sub={check || undefined}>
          {available(ver) ? (
            <Button variant="primary" className={tall} onClick={() => void upgrade(ver)}>
              Update to {ver.latest}
            </Button>
          ) : (
            <Button className={tall} disabled={check === "Checking…"} onClick={() => void look()}>
              Check for updates
            </Button>
          )}
        </Row>
        <Row label="Update by itself">{flip("board.auto_update", "Update by itself")}</Row>
        <Link sub="Phone, skills, backup, shortcuts and more">All settings</Link>
      </Group>
    </div>
  );
}
