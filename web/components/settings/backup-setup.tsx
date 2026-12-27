import { useRef, useState, type FormEvent } from "react";
import { toast } from "@lib/core";
import { beginBackup, finishBackup, pickPlace } from "@lib/settings";
import { Button, Input } from "@web/ui";
import { Field } from "@components/shared";

// A button that saves the backup's recovery file. `get` answers its content, or null when the user said no.
export function SaveRecovery({
  get,
  ...props
}: {
  get: () => unknown;
  id?: string;
  disabled?: boolean;
  "aria-describedby"?: string;
}) {
  const link = useRef<HTMLAnchorElement>(null);
  const save = async () => {
    const content = await get();
    if (!content || !link.current) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2) + "\n"], { type: "application/json" }));
    link.current.href = url;
    link.current.click();
    link.current.removeAttribute("href");
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    toast("Saved to your downloads. Now move it off this computer.");
  };
  return (
    <>
      <Button {...props} onClick={() => void save()}>
        Save recovery file
      </Button>
      <a ref={link} download="kaizen-backup-recovery.json" hidden aria-hidden tabIndex={-1} />
    </>
  );
}

type Step = { repo: string; exists: boolean; password?: string; file?: unknown; to: string };

// First setup: a place, then either the new password, proven saved by typing its end, or the one an earlier backup has.
export function BackupSetup({ b }: { b: any }) {
  const [step, setStep] = useState<Step | null>(null),
    [typed, setTyped] = useState(""),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState("");
  const begin = async (pick: () => string | Promise<string>) => {
    setBusy(true);
    setErr("");
    const to = await pick();
    if (to) {
      const j = await beginBackup(to);
      if (j.error || !j.repo) setErr(j.error || "That did not work. Try again.");
      else setStep({ ...(j as Omit<Step, "to">), to });
    }
    setBusy(false);
  };
  const finish = async (e: FormEvent) => {
    e.preventDefault();
    if (!step || !typed.trim()) return;
    setBusy(true);
    setErr(await finishBackup(step.exists ? { to: step.to, password: typed } : { last5: typed }));
    setBusy(false);
  };
  if (!b.here)
    return (
      <p className="mt-2 pl-[18px] text-xs text-muted-foreground">
        Open this page on the computer itself to set it up: it shows a password.
      </p>
    );
  const error = err ? (
    <p role="alert" className="mt-2 text-xs text-danger">
      {err}
    </p>
  ) : null;
  if (!step)
    return (
      <div className="mt-3 pl-[18px]">
        <div className="flex flex-wrap gap-2">
          {(b.remotes ?? []).map((r: { repo: string; label: string }) => (
            <Button key={r.repo} disabled={busy} onClick={() => void begin(() => r.repo)}>
              {r.label}
            </Button>
          ))}
          <Button id="bk-folder" disabled={busy} onClick={() => void begin(pickPlace)}>
            A folder on this computer…
          </Button>
        </div>
        {!b.remotes?.length && (
          <p className="mt-2 text-xs text-muted-foreground">
            For Google Drive and other clouds, connect one with <code>rclone config</code> in a terminal first.
          </p>
        )}
        {busy && <p className="mt-2 text-xs text-muted-foreground">Looking at the place…</p>}
        {error}
      </div>
    );
  return (
    <form className="mt-3 flex max-w-md flex-col gap-3 pl-[18px]" onSubmit={(e) => void finish(e)}>
      <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
        Goes to <code>{step.repo}</code>
      </p>
      {!step.exists && (
        <>
          <div>
            <p className="text-xs text-muted-foreground">Your backup password:</p>
            <code id="bk-password" className="mt-1 block select-all text-base text-strong [overflow-wrap:anywhere]">
              {step.password}
            </code>
          </div>
          <div>
            <SaveRecovery id="bk-save" get={() => step.file} />
          </div>
          <p className="text-xs text-warning">
            Keep the file or the password off this computer: a password manager, paper or a USB stick. Without it nobody
            can open the backup, not even kaizen.
          </p>
        </>
      )}
      <Field
        label={
          step.exists
            ? "There is a backup here already. Its password:"
            : "Type the last 5 characters from the copy you saved"
        }
      >
        {(p) => (
          <Input
            {...p}
            type={step.exists ? "password" : "text"}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        )}
      </Field>
      <div className="flex gap-2">
        <Button
          variant="ghost"
          onClick={() => {
            setStep(null);
            setTyped("");
            setErr("");
          }}
        >
          Back
        </Button>
        <Button id="bk-finish" variant="primary" type="submit" disabled={busy || !typed.trim()}>
          {busy ? "Setting up…" : "Finish setup"}
        </Button>
      </div>
      {error}
    </form>
  );
}
