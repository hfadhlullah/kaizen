import { useEffect, useState } from "react";
import {
  SEND_AFTER,
  askMic,
  hasMic,
  listMics,
  onMics,
  reopenWake,
  saveMic,
  savedMic,
  saveSendAfter,
  sendAfter,
  setWake,
  setWakeMeter,
  useWake,
} from "@lib/dictation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from "@web/ui";
import { VoiceRow } from "@components/dictation";
import { Field } from "@components/shared";

// Dictation's microphone, per browser. No choice means the system default (Radix needs a value, so "" is "default").
const DEFAULT = "default";
// Sending by itself after a pause, and "Hey Kaizen". Both are this browser's own.
export function HandsFreeRows() {
  const [after, setAfter] = useState(sendAfter),
    wake = useWake();
  return (
    <>
      <Field
        row
        id="v-send"
        label="Send by itself"
        help="After you stop talking, in a terminal or the chat. A count shows first; keep talking to go on."
      >
        {({ id }, labelId) => (
          <Select
            value={String(after)}
            onValueChange={(v) => {
              setAfter(+v);
              saveSendAfter(+v);
            }}
          >
            <SelectTrigger id={id} aria-labelledby={labelId} className="w-60 @max-[520px]:w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SEND_AFTER.map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n ? `After ${n} seconds` : "Off"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field
        row
        id="v-wake"
        label="Hey Kaizen"
        help={
          wake.on && wake.why
            ? `Not listening: ${wake.why}`
            : "Say it to start dictating, hands-free. The microphone stays open while kaizen is on screen in this browser, and the sound goes no further than your computer."
        }
      >
        {(a) => <Switch {...a} checked={wake.on} disabled={!hasMic()} onCheckedChange={setWake} />}
      </Field>
      <VoiceRow />
    </>
  );
}
export function MicRow() {
  const [mics, setMics] = useState<{ id: string; label: string }[]>([]),
    [value, setValue] = useState(DEFAULT);
  const listening = useWake((s) => s.st === "listening");
  const list = () =>
    void listMics().then((m) => {
      setMics(m);
      const saved = savedMic();
      setValue(m.some((d) => d.id === saved) ? saved : DEFAULT);
    });
  // Again once the microphone is allowed: before that a browser gives no names, or no list at all.
  useEffect(list, [listening]);
  useEffect(() => onMics(list), []);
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
        help="Used by this browser. Open the list to allow the microphone and see yours. Ctrl+Alt+D dictates into the terminal or field you are in."
      >
        {({ id }, labelId) => (
          <div className="flex flex-col gap-2">
            {" "}
            <Select
              value={value}
              onOpenChange={(o) => o && !mics.length && hasMic() && void askMic().then(list, () => {})}
              onValueChange={(v) => {
                setValue(v);
                saveMic(v === DEFAULT ? "" : v);
                reopenWake();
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
            {listening && (
              <div
                ref={setWakeMeter}
                title="What this microphone hears"
                className="h-1 overflow-hidden rounded-full bg-muted"
              >
                <div className="h-full origin-left bg-success [transform:scaleX(var(--lvl,0))] transition-transform duration-75" />
              </div>
            )}
          </div>
        )}
      </Field>
      {pc && (
        <Field
          row
          id="v-stt"
          label="Speech to text"
          help={
            pc.engine ? (
              "Your computer turns your voice into text, also when you dictate from your phone. No sound is sent anywhere else."
            ) : (
              <>
                This browser turns your voice into text. To let your computer do it, which is faster and works from your
                phone too, install whisper.cpp
                {pc.install ? (
                  <>
                    : <code>{pc.install}</code>
                  </>
                ) : (
                  " and put whisper-server on the PATH."
                )}
              </>
            )
          }
        >
          {({ id }) => (
            <output id={id} className="text-sm text-muted-foreground">
              {pc.engine ? "On your computer" : "In this browser"}
            </output>
          )}
        </Field>
      )}
    </>
  );
}
