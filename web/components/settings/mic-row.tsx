import { useEffect, useState } from "react";
import { listMics, saveMic, savedMic } from "@lib/dictation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@web/ui";
import { Field } from "@components/shared";

// Dictation's microphone, per browser. No choice means the system default (Radix needs a value, so "" is "default").
const DEFAULT = "default";
export function MicRow() {
  const [mics, setMics] = useState<{ id: string; label: string }[]>([]),
    [value, setValue] = useState(DEFAULT);
  useEffect(() => {
    void listMics().then((m) => {
      setMics(m);
      const saved = savedMic();
      setValue(m.some((d) => d.id === saved) ? saved : DEFAULT);
    });
  }, []);
  const [pc, setPc] = useState<{ engine: boolean; install: string } | null>(null);
  useEffect(
    () =>
      void fetch("/dictation")
        .then((r) => r.json())
        .then(setPc, () => {}),
    [],
  );
  return (
    <>
      <Field
        row
        id="v-mic"
        label="Microphone"
        help="Used by this browser. Names appear after you first allow the microphone. Ctrl+Alt+D dictates into the terminal or field you are in."
      >
        {({ id }, labelId) => (
          <Select
            value={value}
            onValueChange={(v) => {
              setValue(v);
              saveMic(v === DEFAULT ? "" : v);
            }}
          >
            <SelectTrigger id={id} aria-labelledby={labelId} className="w-60 @max-[520px]:w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={DEFAULT}>System default</SelectItem>
              {mics.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      {pc && (
        <p className="px-3.5 pb-2.5 text-sm text-muted-foreground">
          {pc.engine ? (
            "Speech is turned into text on this computer, also when you dictate from your phone."
          ) : (
            <>
              Speech is turned into text in this browser. To use this computer instead, and to dictate from a phone,
              install whisper.cpp
              {pc.install ? (
                <>
                  : <code>{pc.install}</code>
                </>
              ) : (
                " and put whisper-server on the PATH"
              )}
              .
            </>
          )}
        </p>
      )}
    </>
  );
}
