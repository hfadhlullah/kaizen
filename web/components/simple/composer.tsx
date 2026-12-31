// The one message box. It talks to kaizen; with a task picked (`to`, or the task's own page) the words go to that task.
import { useEffect, useRef, useState } from "react";
import { AttachButton, IconButton, MicButton } from "@components/shared";
import { cn, toast } from "@lib/core";
import { addFiles, removeFile, saveChatModel, send, setDraftModel, setHome, stop, useHome } from "@lib/home";
import { useModelChoices } from "@lib/settings";
import { askOf, readDetail, say, setSimple, useSimple, useView, type Item } from "@lib/simple";
import { Icon, Popover, PopoverContent, PopoverTrigger } from "@web/ui";
import { dropFiles, FileChips, onPasteFiles, useFiles } from "./files.tsx";
import { calm, Mark, useNarrow } from "./parts.tsx";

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
type ChatModel = { agent: "claude" | "codex" | null; fallback: string; model: string };

function ChatModelPicker({ project, busy }: { project: string; busy: boolean }) {
  const id = useHome((s) => s.cur?.id),
    draft = useHome((s) => s.draftModels[project]),
    query = new URLSearchParams(id ? { id } : { dir: project }).toString(),
    [loaded, setLoaded] = useState<{ query: string; data: ChatModel }>(),
    [saving, setSaving] = useState(false),
    [openQuery, setOpenQuery] = useState<string | null>(null),
    open = openQuery === query,
    data = loaded?.query === query ? loaded.data : undefined,
    agent = data?.agent,
    choices = useModelChoices(agent ?? "", !!agent);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/chat/model?" + query, { signal: controller.signal })
      .then((r) => (r.ok ? (r.json() as Promise<ChatModel>) : null))
      .then((data) => {
        if (data && !controller.signal.aborted) setLoaded({ query, data });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [query]);
  if (!data || !agent) return null;

  const model = id ? data.model : draft?.agent === agent ? draft.model : "";
  const name = (value: string) => choices.find((m) => m.id === value)?.name ?? (value || "Default");
  const label = agent === "claude" ? "Claude Code" : "Codex";
  const change = async (modelId: string) => {
    setOpenQuery(null);
    if (modelId === model) return;
    if (!id) return setDraftModel(project, modelId ? { agent, model: modelId } : undefined);
    setSaving(true);
    const error = await saveChatModel(id, modelId);
    setSaving(false);
    if (error) toast(error);
    else setLoaded((old) => (old?.query === query ? { query, data: { ...old.data, model: modelId } } : old));
  };
  const options = [
    { id: "", name: "Default", detail: data.fallback ? name(data.fallback) : label },
    ...(model && !choices.some((m) => m.id === model) ? [{ id: model, name: model }] : []),
    ...choices,
  ];
  return (
    <Popover open={open} onOpenChange={(show) => setOpenQuery(show ? query : null)}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={busy || saving}
          aria-label={`Change ${label} chat model`}
          title={`${label} · ${name(model || data.fallback)}`}
          className={cn(
            "press flex h-9 min-w-0 max-w-[35%] flex-none items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50 max-[640px]:h-11",
            open && "bg-muted text-foreground",
          )}
        >
          <span className="truncate">{name(model || data.fallback).replace(/ \(latest\)$/, "")}</span>
          <Icon
            name="chev"
            className={cn(
              "size-3 flex-none transition-transform duration-150 motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={8}
        aria-label={`${label} models`}
        onOpenAutoFocus={calm}
        className="bubble max-h-[min(60vh,var(--radix-popover-content-available-height))] w-60 overflow-y-auto rounded-[20px] p-2"
      >
        <h3 className="px-2.5 pb-1 pt-1.5 text-[12px] text-muted-foreground">{label}</h3>
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={model === option.id}
            onClick={() => void change(option.id)}
            className="flex min-h-9 w-full items-center gap-2 rounded-[12px] px-2.5 py-1.5 text-left text-[14px] hover:bg-muted focus-visible:bg-muted max-[640px]:min-h-11"
          >
            <span className="min-w-0 flex-1 truncate">
              {option.name}
              {"detail" in option && <span className="ml-1.5 text-[12px] text-muted-foreground">{option.detail}</span>}
            </span>
            {model === option.id && <Icon name="check" className="size-3.5 flex-none" />}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

export function Composer({
  project,
  item,
  className,
  chatReady = true,
}: {
  project: string;
  item?: Item;
  className?: string;
  chatReady?: boolean;
}) {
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
        {!about && chatReady && <ChatModelPicker project={project} busy={busy} />}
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
