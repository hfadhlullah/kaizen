// The one message box. It talks to kaizen; with a task picked (`to`, or the task's own page) the words go to that task.
import { useEffect, useRef, useState } from "react";
import { AttachButton, IconButton, MicButton } from "@components/shared";
import { cn } from "@lib/core";
import { addFiles, removeFile, send, setHome, stop, useHome } from "@lib/home";
import { askOf, readDetail, say, setSimple, useSimple, useView, type Item } from "@lib/simple";
import { Icon } from "@web/ui";
import { dropFiles, FileChips, onPasteFiles, useFiles } from "./files.tsx";
import { Mark, useNarrow } from "./parts.tsx";

const KEY = "kz-d:simple:";
const saved = (k: string) => {
  try {
    return sessionStorage.getItem(KEY + k) ?? "";
  } catch {
    return "";
  }
};
const keep = (k: string, v: string) => {
  try {
    v ? sessionStorage.setItem(KEY + k, v) : sessionStorage.removeItem(KEY + k);
  } catch {}
};
export function Composer({ project, item, className }: { project: string; item?: Item; className?: string }) {
  const phone = useNarrow(),
    picked = useSimple((s) => s.to),
    // `to` names a task by its key; the box of a task's own page always talks to that task.
    to = useView((s) => (item ? undefined : s.items.find((i) => i.key === picked))),
    about = item ?? to,
    { files, sending, remoteBusy, back } = useHome(),
    busy = !about && (sending || remoteBusy),
    key = about?.key ?? project,
    [text, setText] = useState(() => saved(key)),
    [going, setGoing] = useState(false),
    // The chat keeps its own files (lib/home); a task's go with the message to its agent.
    mineFiles = useFiles(`to:${key}`),
    held = about ? mineFiles.files : files,
    add = about ? mineFiles.add : addFiles,
    box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setText(saved(key)), [key]);
  useEffect(() => {
    if (to) box.current?.focus();
  }, [to?.key]);
  // Revise pressed on a task's own page: its box is right here, so it takes the caret.
  useEffect(() => {
    if (!item || picked !== item.key) return;
    box.current?.scrollIntoView({ block: "nearest" });
    box.current?.focus();
    setSimple({ to: null });
  }, [picked, item?.key]);
  // A waiting message taken back to edit goes in front of what is typed. The chat's own box takes it, never a task's.
  useEffect(() => {
    if (!back || about) return;
    setHome({ back: null });
    change([back.text, text].filter(Boolean).join("\n"));
    box.current?.focus();
  }, [back, !about]);
  const change = (v: string) => (setText(v), keep(key, v)),
    leave = () => setSimple({ to: null });
  const go = async () => {
    const v = text.trim();
    if (going || (!v && !held.length)) return;
    change("");
    if (!about) return void send(v);
    setGoing(true);
    const pics = held;
    mineFiles.set([]);
    const ok = await say(about, v, pics);
    setGoing(false);
    if (!ok) mineFiles.set(pics);
    // A message that did not go comes back to the box, unless something new is typed there.
    if (!ok) return setText((now) => (now ? now : (keep(key, v), v)));
    if (to) leave();
    void readDetail(about);
  };
  const ask = about && askOf(about),
    change0 = ask === "plan" || ask === "result",
    hint = about
      ? change0
        ? "What should change?"
        : ask === "question"
          ? "Your answer"
          : "Message about this task"
      : "Message kaizen",
    empty = !text.trim() && (!!about || !files.length);
  return (
    <form
      onSubmit={(e) => (e.preventDefault(), void go())}
      {...dropFiles(add)}
      className={cn(
        "flex flex-col rounded-[14px] border border-border bg-card p-1.5 focus-within:border-muted-foreground max-[640px]:rounded-[26px] max-[640px]:shadow-md",
        className,
      )}
    >
      {to && (
        <div className="flex items-center gap-2 px-2.5 pb-1 pt-0.5 text-sm text-muted-foreground">
          {change0 ? <Icon name="pen" className="size-3.5 flex-none" /> : <Mark i={to} className="size-3.5" />}
          <span className="min-w-0 flex-1 truncate">
            {change0 ? "Change " : "To "}
            <b className="font-medium text-foreground">{to.title}</b>
          </span>
          <IconButton size="sm" icon="x" label="Back to kaizen" onClick={leave} />
        </div>
      )}
      <FileChips files={held} remove={about ? mineFiles.remove : removeFile} />
      <div className="flex items-end gap-1">
        <AttachButton onFiles={add} className="size-9 rounded-md max-[640px]:size-11 max-[640px]:rounded-full" />
        <textarea
          ref={box}
          rows={1}
          value={text}
          aria-label={about ? `${hint}: ${about.title}` : hint}
          placeholder={hint}
          onChange={(e) => change(e.target.value)}
          onPaste={onPasteFiles(add)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !phone)
              (e.preventDefault(), void go());
            if (e.key === "Escape" && to) (e.stopPropagation(), leave());
          }}
          className={cn(
            "max-h-40 min-h-9 min-w-0 flex-1 resize-none bg-transparent px-1 py-1.5 text-[15px] leading-6 outline-none [field-sizing:content] max-[640px]:min-h-10 max-[640px]:py-2 max-[640px]:text-[16px]",
          )}
        />
        <MicButton
          field={box}
          send={() => setTimeout(() => box.current?.form?.requestSubmit())}
          className="flex-none"
          buttonClass="size-9 rounded-full max-[640px]:size-11"
        />
        {busy && (
          <button
            type="button"
            aria-label="Stop"
            onClick={stop}
            className="press grid size-9 flex-none place-items-center rounded-md bg-foreground text-background max-[640px]:size-11 max-[640px]:rounded-full"
          >
            <Icon name="x" className="size-4" />
          </button>
        )}
        {/* While it answers, Send stands beside Stop once there is something to send: that message waits its turn. */}
        {(!busy || !empty) && (
          <button
            type="submit"
            aria-label="Send"
            disabled={going || empty}
            className="press grid size-9 flex-none place-items-center rounded-md bg-primary text-primary-foreground disabled:opacity-35 max-[640px]:size-11 max-[640px]:rounded-full"
          >
            <Icon name="send" className="size-4" />
          </button>
        )}
      </div>
    </form>
  );
}
