// Settings in Simple: one page with the few choices people make every week. Everything else is today's Settings, in Full.
import { useState, type ReactNode } from "react";
import { cn } from "@lib/core";
import { Segmented } from "@components/shared";
import { Button, Icon, Switch } from "@web/ui";
import { Full, YoloSure } from "./run.tsx";
import { setPrefs, useKz, type Prefs } from "./data.ts";

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="flex-none"><h2 className="px-1 pb-2 text-[13px] font-medium text-muted-foreground max-[640px]:text-[15px]">{title}</h2><div className="divide-y divide-border overflow-hidden rounded-[14px] border border-border bg-card">{children}</div></section>
);
const Row = ({ label, sub, wide, children }: { label: string; sub?: string; wide?: boolean; children: ReactNode }) => (
  <div className={cn("flex min-h-[52px] items-center gap-4 px-4 py-2.5 max-[640px]:min-h-14", wide && "max-[640px]:flex-col max-[640px]:items-stretch max-[640px]:gap-2.5 max-[640px]:py-3.5")}><span className="min-w-0 flex-1"><span className="block">{label}</span>{sub && <span className="block text-pretty text-[13px] text-muted-foreground max-[640px]:text-[15px]">{sub}</span>}</span>{children}</div>
);
export function Settings() {
  const p = useKz((s) => s.prefs), [check, setCheck] = useState<"" | "going" | "ok">("");
  const pick = <K extends keyof Prefs>(k: K, label: string, options: [Prefs[K] & string, string][]) => <Segmented label={label} value={p[k] as string} options={options.map(([id, l]) => ({ id, label: l }))} onChange={(v) => setPrefs({ [k]: v })} className="flex-none max-[640px]:flex max-[640px]:[&>*]:min-h-11 max-[640px]:[&>*]:flex-auto max-[640px]:[&>*]:whitespace-nowrap max-[640px]:[&>*]:text-[15px]" />;
  const [sure, setSure] = useState(false), link = (label: string) => <div className="px-4"><Full to="settings">{label}</Full></div>;
  const flip = (k: "push" | "notify" | "hey" | "update", label: string) => <Switch aria-label={label} checked={p[k]} onCheckedChange={(v) => setPrefs({ [k]: v })} />;
  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-7 pb-8 pt-2 text-[15px] max-[640px]:text-[17px]">
      <Group title="Agent">
        <Row label="New work goes to" wide>{pick("agent", "New work goes to", [["claude", "Claude"], ["codex", "Codex"]])}</Row>
        <Row label="Show me a plan first" sub="Nothing changes until you approve it." wide>{pick("plan", "Show me a plan first", [["big", "Big changes"], ["always", "Always"], ["never", "Never"]])}</Row>
        <Row label="How tasks run" sub={p.run === "full" ? "Full: a second agent checks the work." : "Lite: one agent does it all, faster."} wide>{pick("run", "How tasks run", [["lite", "Lite"], ["full", "Full"]])}</Row>
        <Row label="Yolo" sub="Agents run every command without asking."><Switch aria-label="Yolo" checked={p.yolo} onCheckedChange={(v) => (v ? setSure(true) : setPrefs({ yolo: false }))} /></Row>
        {sure && <div className="p-3"><YoloSure onNo={() => setSure(false)} onYes={() => (setPrefs({ yolo: true }), setSure(false))} /></div>}
        <Row label="Push what I approve" sub="Off: you press Commit &amp; push yourself.">{flip("push", "Push what I approve")}</Row>
        {link("Accounts, models and permissions")}
        {link("Approvals and automatic fixes")}
      </Group>
      <Group title="This device">
        <Row label="Theme" wide>{pick("theme", "Theme", [["system", "System"], ["light", "Light"], ["dark", "Dark"]])}</Row>
        <Row label="Notify me when a task needs me">{flip("notify", "Notify me when a task needs me")}</Row>
        <Row label="Say “Hey Kaizen” to talk">{flip("hey", "Say Hey Kaizen to talk")}</Row>
        {link("Microphone, language and your voice")}
      </Group>
      <Group title="kaizen">
        <Row label="Version 1.94.8" sub={check === "ok" ? "You have the newest version." : undefined}><Button className="press max-[640px]:h-11" disabled={check === "going"} onClick={() => { setCheck("going"); setTimeout(() => setCheck("ok"), 900); }}>{check === "going" ? "Checking…" : "Check for updates"}</Button></Row>
        <Row label="Update by itself">{flip("update", "Update by itself")}</Row>
        <button type="button" onClick={() => useKz.setState({ full: "settings" })} className="flex min-h-[60px] w-full items-center gap-4 px-4 py-2.5 text-left hover:bg-muted"><span className="min-w-0 flex-1"><span className="block">All settings</span><span className="block text-[13px] text-muted-foreground max-[640px]:text-[15px]">Phone, skills, backup, shortcuts and more</span></span><Icon name="chev" className="size-4 flex-none -rotate-90 text-muted-foreground" /></button>
      </Group>
    </div>
  );
}
