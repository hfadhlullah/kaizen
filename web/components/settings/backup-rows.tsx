import { useEffect, useState } from "react";
import { backupOp, moveBackup, refreshBackup, askRecovery, useSettings } from "@lib/settings";
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from "@web/ui";
import { Field } from "@components/shared";
import { CommitInput } from "./commit-input.tsx";
import { BackupSetup, SaveRecovery } from "./backup-setup.tsx";
import { EVERY, EveryPick } from "./every-pick.tsx";

const when = (t: string) =>
  new Date(t).toLocaleString([], {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
const DOT: Record<string, string> = {
  ok: "bg-success",
  warn: "bg-warning",
  bad: "bg-danger",
  off: "bg-muted-foreground",
};
const POLL_MS = 4000;

// Settings → Backup, one row per kind. The password is shown once, at setup, and goes into the recovery file: both only
// on the computer itself (`here`), so a board open on a phone or shared over the network never has it.
export function BackupRow({ which }: { which: string }) {
  const b = useSettings((s) => s.data?.backup);
  const running = !!b?.running;
  useEffect(() => {
    if (which !== "state" || !running) return;
    const t = setInterval(() => void refreshBackup(), POLL_MS);
    return () => clearInterval(t);
  }, [which, running]);
  if (!b) return null;
  if (which === "state")
    return (
      <div id="bk-state" role="status" className="px-3.5 py-3">
        <p className="flex items-start gap-2.5 text-sm text-strong">
          <span
            aria-hidden
            className={`mt-1.5 size-2 flex-none rounded-full ${DOT[running ? "off" : b.health.level]}`}
          />
          <span className="min-w-0 [overflow-wrap:anywhere]">{running ? "Backing up now…" : b.health.text}</span>
        </p>
        <p className="mt-1 pl-[18px] text-xs leading-normal text-muted-foreground">
          {b.setUp ? (
            <>
              Last good backup: {b.lastSuccess ? when(b.lastSuccess) : "none yet"} · Last restore test:{" "}
              {b.test ? `${b.test.ok ? "passed" : "failed"}, ${when(b.test.at)}` : "none yet"}
            </>
          ) : b.restic ? (
            <>
              Pick where it goes, and save the password you are shown somewhere other than this computer: without it
              nobody can open the backup.
            </>
          ) : (
            <>Install restic with your package manager, then open this page again.</>
          )}
        </p>
        {!b.setUp && b.restic && <BackupSetup b={b} />}
      </div>
    );
  if (which === "recovery")
    return (
      <Field
        row
        id="bk-recovery"
        label="Recovery file"
        help={
          b.here
            ? "Your password, where the backup is, and how to restore it. Keep it off this computer."
            : "Open this page on the computer that is backed up to save it."
        }
      >
        {(p) => (
          <SaveRecovery
            id={p.id}
            aria-describedby={p["aria-describedby"]}
            disabled={!b.setUp || !b.here}
            get={askRecovery}
          />
        )}
      </Field>
    );
  if (which === "daily")
    return (
      <Field
        row
        id="bk-daily"
        label={
          <span className="inline-flex items-center gap-1">
            Back up every
            <EveryPick
              id="bk-every"
              value={b.every}
              disabled={!b.enabled || !b.canSchedule}
              onPick={(every) => void backupOp({ op: "every", every })}
            />
          </span>
        }
        help={
          b.canSchedule
            ? `${EVERY[b.every]?.when ?? ""} Runs with kaizen closed, and catches up when this computer was off.`
            : "The timer needs Linux with systemd. Elsewhere, schedule `kaizen backup now` yourself."
        }
      >
        {(p) => (
          <Switch
            {...p}
            aria-label="Scheduled backup"
            checked={b.enabled}
            disabled={!b.setUp || !b.canSchedule}
            onCheckedChange={(on) => void backupOp({ op: on ? "on" : "off" })}
          />
        )}
      </Field>
    );
  if (which === "time")
    return (
      <Field row id="bk-time" label="Time" dim={!b.enabled} help="24-hour, this computer's clock">
        {(p) => (
          <CommitInput
            {...p}
            type="time"
            className="w-28"
            value={b.time}
            disabled={!b.canSchedule}
            onCommit={(v: string) => void backupOp({ op: "time", time: v })}
          />
        )}
      </Field>
    );
  if (which === "where") return <WhereRow b={b} />;
  if (which === "run")
    return (
      <Field row id="bk-now" label="Back up now" help="Keeps 7 daily, 4 weekly and 12 monthly copies.">
        {(p) => (
          <span className="flex gap-2">
            <Button id="bk-test" disabled={!b.lastSuccess || running} onClick={() => void backupOp({ op: "test" })}>
              Test a restore
            </Button>
            <Button {...p} disabled={!b.setUp || running} onClick={() => void backupOp({ op: "now" })}>
              Back up now
            </Button>
          </span>
        )}
      </Field>
    );
  const paths: string[] = b.sources ?? [];
  return (
    <div className="px-3.5 py-2.5 text-xs leading-normal text-muted-foreground">
      <p className="text-sm text-strong">What goes in</p>
      <p className="mt-0.5">
        Your brain and kaizen settings, Claude Code's chats, every project's kaizen runs, and projects no git remote
        holds.
      </p>
      {paths.length > 0 && (
        <details className="mt-1.5">
          <summary className="cursor-pointer">{paths.length} folders</summary>
          <ul className="mt-1 list-disc pl-5">
            {paths.map((p) => (
              <li key={p} className="[overflow-wrap:anywhere]">
                {p}
              </li>
            ))}
          </ul>
        </details>
      )}
      {(b.skipped ?? []).map((p: string) => (
        <p key={p} className="mt-1.5 [overflow-wrap:anywhere]">
          Left out, over 1 GB and in no git remote: <code>{p}</code>. Add it with <code>kaizen backup include {p}</code>
        </p>
      ))}
    </div>
  );
}

const FOLDER = "folder";
// The cloud drives rclone is connected to, and a folder of this computer. Any other address is a terminal job.
function WhereRow({ b }: { b: any }) {
  const [busy, setBusy] = useState(false);
  const remotes: { repo: string; label: string }[] = b.remotes ?? [];
  const known = remotes.some((r) => r.repo === b.repo);
  return (
    <Field
      row
      id="bk-where"
      label="Goes to"
      help={
        b.setUp ? (
          <>
            Encrypted before it leaves this computer. Now: <code className="[overflow-wrap:anywhere]">{b.repo}</code>
          </>
        ) : (
          "Set it up above first. After that you can change it here."
        )
      }
    >
      {(p) => (
        <Select
          value={b.setUp ? b.repo : ""}
          disabled={!b.setUp || !!b.running || busy}
          onValueChange={(v) => {
            if (v === b.repo) return;
            setBusy(true);
            void moveBackup(v === FOLDER ? undefined : v).finally(() => setBusy(false));
          }}
        >
          <SelectTrigger {...p} className="w-56">
            <SelectValue placeholder="Not set up" />
          </SelectTrigger>
          <SelectContent>
            {b.setUp && !known && <SelectItem value={b.repo}>{b.repo}</SelectItem>}
            {remotes.map((r) => (
              <SelectItem key={r.repo} value={r.repo}>
                {r.label}
              </SelectItem>
            ))}
            <SelectItem value={FOLDER}>A folder on this computer…</SelectItem>
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}
