import { useState } from "react";
import { brainOp, openBrain, updateBrain, useSettings } from "@lib/settings";
import { Button, Input, Switch } from "@web/ui";
import { Field } from "@components/shared";
import { CommitInput } from "./commit-input.tsx";
import { EVERY, EveryPick } from "./every-pick.tsx";

const when = (t: string) =>
  new Date(t).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const MEETS: Record<string, { dot: string; text: string }> = {
  starts: { dot: "bg-success", text: "Starts every session with your brain" },
  update: { dot: "bg-warning", text: "Will start with your brain once kaizen is updated" },
  asks: { dot: "bg-muted-foreground", text: "Opens your brain when you ask" },
  no: { dot: "bg-danger", text: "Does not know your brain" },
};

// Settings → Brain. Reading and editing is the Notes page's job.
export function BrainRow({ which }: { which: string }) {
  const b = useSettings((s) => s.data?.brain);
  if (!b) return null;
  if (which === "auto") return <AutoRow b={b} />;
  if (which === "sync") return <SyncRow b={b} />;
  if (which === "agents") return <AgentsRow b={b} />;
  return (
    <Field
      row
      id="br-update"
      label={b.notes ? `${b.notes} notes` : "Empty so far"}
      help={
        b.claude
          ? "Update starts Claude in a terminal: it copies in its memory and refreshes your now page."
          : "Updating needs Claude Code, since only Claude can read its own memory."
      }
    >
      {(p) => (
        <span className="flex gap-2">
          <Button id="br-open" disabled={!b.dir} onClick={() => openBrain(b.dir)}>
            Open
          </Button>
          <Button {...p} disabled={!b.claude} onClick={updateBrain}>
            Update brain
          </Button>
        </span>
      )}
    </Field>
  );
}

function AutoRow({ b }: { b: any }) {
  const a = b.auto;
  const off = !a.canSchedule || !b.claude;
  return (
    <Field
      row
      id="br-auto"
      label={
        <span className="inline-flex items-center gap-1">
          Update by itself every
          <EveryPick
            id="br-every"
            value={a.every}
            disabled={off}
            onPick={(every) => void brainOp({ op: "auto", every })}
          />
        </span>
      }
      help={
        !b.claude ? (
          "Needs Claude Code."
        ) : !a.canSchedule ? (
          "The timer needs Linux with systemd. Elsewhere, schedule `kaizen brain update` yourself."
        ) : (
          <>
            {EVERY[a.every]?.when} Runs with kaizen closed. Claude only reads its memory; it uses a little of your plan.
            Your own edits stay.
            {a.enabled && !a.timer && (
              <span className="text-warning"> The timer is not running: turn this off and on.</span>
            )}
            {(a.running || a.last) && (
              <>
                <br />
                {a.running
                  ? "Updating now…"
                  : `${a.last.ok ? "Last update" : "Last update failed"}, ${when(a.last.at)}: ${a.last.note}`}
              </>
            )}
          </>
        )
      }
    >
      {(p) => (
        <span className="flex items-center gap-3">
          <CommitInput
            type="time"
            aria-label="Time"
            className="w-28"
            value={a.time}
            disabled={off}
            onCommit={(time: string) => brainOp({ op: "auto", time })}
          />
          <Switch
            {...p}
            aria-label="Update by itself"
            checked={a.enabled}
            disabled={off}
            onCheckedChange={(enabled) => void brainOp({ op: "auto", enabled })}
          />
        </span>
      )}
    </Field>
  );
}

function SyncRow({ b }: { b: any }) {
  const [to, setTo] = useState(""),
    [busy, setBusy] = useState(false);
  const go = (address?: string) => {
    setBusy(true);
    void brainOp({ op: "sync", to: address }).finally(() => setBusy(false));
  };
  if (b.url)
    return (
      <Field
        row
        id="br-sync"
        label="Git repository"
        help={
          <>
            <code className="[overflow-wrap:anywhere]">{b.url}</code>
            <br />
            <span className="text-strong">Automatic:</span> syncs after every change and when an AI loads your brain.
            <br />
            {b.sync?.ok
              ? `${b.sync.note || "In sync."} Last sync: ${when(b.sync.at)}.`
              : `Not synced: ${b.sync?.note || "not tried yet"}`}
          </>
        }
      >
        {(p) => (
          <Button {...p} disabled={busy} onClick={() => go()}>
            {busy ? "Syncing…" : "Sync now"}
          </Button>
        )}
      </Field>
    );
  return (
    <Field
      row
      id="br-sync"
      label="Git repository"
      help={
        <>
          <a
            className="underline"
            href="https://github.com/new?name=kaizen-brain&visibility=private"
            target="_blank"
            rel="noreferrer"
          >
            Make an empty private repository
          </a>
          , then paste its SSH address here. Use the same one on each computer, and they share one brain. A public one
          on GitHub is refused; anywhere else, make sure it is private.
        </>
      }
    >
      {(p) => (
        <form
          className="flex max-w-full gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (to.trim()) go(to.trim());
          }}
        >
          <Input
            {...p}
            className="w-64 min-w-0"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="git@github.com:you/brain.git"
            autoComplete="off"
            spellCheck={false}
          />
          <Button type="submit" disabled={busy || !to.trim()}>
            {busy ? "Connecting…" : "Connect"}
          </Button>
        </form>
      )}
    </Field>
  );
}

function AgentsRow({ b }: { b: any }) {
  const agents: { cmd: string; name: string; meets: string }[] = b.agents ?? [];
  return (
    <>
      <Field
        row
        id="br-agents"
        label="Start sessions with your brain"
        help="A new session gets a list of your notes, and opens where you stopped and the others when it needs them."
      >
        {(p) => (
          <Switch
            {...p}
            checked={!!b.connected}
            onCheckedChange={(on) => void brainOp({ op: on ? "connect" : "disconnect" })}
          />
        )}
      </Field>
      <ul className="px-3.5 py-2 text-sm">
        {agents.map((a) => (
          <li key={a.cmd} className="flex flex-wrap items-center gap-x-2.5 py-1">
            <span aria-hidden className={`size-2 flex-none rounded-full ${MEETS[a.meets]?.dot}`} />
            <span className="w-28 text-strong">{a.name}</span>
            <span className="text-xs text-muted-foreground">{MEETS[a.meets]?.text}</span>
          </li>
        ))}
        {!agents.length && <li className="py-1 text-xs text-muted-foreground">No AI agent is installed.</li>}
      </ul>
    </>
  );
}
