// A project's notes, the same markdown files the Notebook shows: find one, read and change it, add or delete one. What you
// type is saved when you pause; a note someone else changed meanwhile is never overwritten.
import { useEffect, useRef, useState } from "react";
import { IconButton } from "@components/shared";
import { cn, toast } from "@lib/core";
import { goneLater, useSimple, useView } from "@lib/simple";
import { Button, Icon, Input, NativeSelect, Skeleton } from "@web/ui";
import { small, tall, useNarrow } from "./parts.tsx";

type Note = { name: string; mtime: number; text: string };
const ask = async (body: object) => {
  try {
    const r = await fetch("/vault", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: r.status, ...(await r.json()) };
  } catch {
    return { status: 0, error: "The board did not answer" };
  }
};
const MAX = 200;
export function Vault() {
  const projects = useView((s) => s.projects),
    pending = useSimple((s) => s.pending),
    here = useSimple((s) => s.project),
    phone = useNarrow(),
    [picked, setPicked] = useState(here),
    dir = picked || projects[0]?.dir || "",
    [notes, setNotes] = useState<Note[] | null>(null),
    [at, setAt] = useState<string | null>(null),
    [q, setQ] = useState(""),
    gone = (n: string) => `note\n${dir}\n${n}`;
  const read = async (d = dir) => {
    const r = await fetch("/vault?dir=" + encodeURIComponent(d))
      .then((x) => x.json())
      .catch(() => null);
    if (r?.notes) setNotes([...r.notes].sort((a: Note, b: Note) => a.name.localeCompare(b.name)));
    else setNotes([]);
  };
  useEffect(() => {
    setNotes(null);
    setAt(null);
    if (dir) void read(dir);
  }, [dir]);
  const words = q.trim().toLowerCase(),
    list = (notes ?? []).filter((n) => !pending[gone(n.name)] && (n.name + n.text).toLowerCase().includes(words)),
    shown = list.find((n) => n.name === at) ?? (phone ? undefined : list[0]);
  const add = async () => {
    let name = "New note",
      n = 2;
    while (notes?.some((x) => x.name.toLowerCase() === name.toLowerCase())) name = `New note ${n++}`;
    const r = await ask({ op: "save", dir, name, text: `# ${name}\n\n`, base: 0 });
    if (r.error || r.status !== 200) return toast(r.error || "Could not make a note");
    setQ("");
    await read();
    setAt(name);
  };
  const drop = (n: Note) => {
    setAt(null);
    goneLater(gone(n.name), "Note deleted", async () => {
      const r = await ask({ op: "delete", dir, name: n.name });
      if (r.error) toast(r.error);
      void read();
    });
  };
  return (
    <div className="flex min-h-0 flex-1">
      {!(phone && shown) && (
        <div className="flex w-[240px] flex-none flex-col gap-1 overflow-y-auto border-r border-border p-3 text-[14px] max-[640px]:w-full max-[640px]:border-0 max-[640px]:px-4 max-[640px]:text-[17px]">
          <div className="flex items-center gap-1 pb-1">
            <NativeSelect
              aria-label="Project"
              value={dir}
              onChange={(e) => setPicked(e.target.value)}
              className="min-w-0 flex-1 min-[641px]:[&>select]:h-9 min-[641px]:[&>select]:text-[14px]"
            >
              {projects.map((p) => (
                <option key={p.dir} value={p.dir}>
                  {p.name}
                </option>
              ))}
            </NativeSelect>
            <IconButton icon="plus" label="New note" className="max-[640px]:size-11" onClick={() => void add()} />
          </div>
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Find a note"
            placeholder="Find a note"
            className="mb-1 h-9 flex-none text-[14px] max-[640px]:h-11 max-[640px]:text-[16px]"
          />
          {!notes && [0, 1, 2].map((n) => <Skeleton key={n} className="h-9 flex-none rounded-md" />)}
          {list.slice(0, MAX).map((n) => (
            <button
              key={n.name}
              type="button"
              aria-current={n === shown ? "page" : undefined}
              onClick={() => setAt(n.name)}
              className={cn(
                "flex h-9 w-full flex-none items-center gap-2.5 rounded-md px-2.5 text-left hover:bg-muted max-[640px]:h-12",
                n === shown && "bg-muted",
              )}
            >
              <Icon name="note" className="size-4 flex-none text-muted-foreground" />
              <span className="truncate" title={n.name}>
                {n.name}
              </span>
            </button>
          ))}
          {notes && !list.length && (
            <p className="px-2.5 py-2 text-muted-foreground">No notes{q ? ` with “${q}”` : " yet"}.</p>
          )}
        </div>
      )}
      {shown && (
        <Page
          key={dir + "\n" + shown.name}
          dir={dir}
          note={shown}
          onBack={phone ? () => setAt(null) : undefined}
          onDrop={() => drop(shown)}
          onSaved={(n) => setNotes((l) => l && l.map((x) => (x.name === n.name ? n : x)))}
        />
      )}
    </div>
  );
}
function Page({
  dir,
  note,
  onBack,
  onDrop,
  onSaved,
}: {
  dir: string;
  note: Note;
  onBack?: () => void;
  onDrop: () => void;
  onSaved: (n: Note) => void;
}) {
  const [text, setText] = useState(note.text),
    [say, setSay] = useState(""),
    [clash, setClash] = useState<Note | null>(null),
    now = useRef({ text: note.text, base: note.mtime, saved: note.text, busy: false, gone: false }),
    wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  const save = async () => {
    const s = now.current;
    clearTimeout(wait.current);
    if (s.busy || s.gone || s.text === s.saved) return;
    s.busy = true;
    const sent = s.text,
      r = await ask({ op: "save", dir, name: note.name, text: sent, base: s.base });
    s.busy = false;
    if (r.status === 409) return setClash({ name: note.name, mtime: r.mtime, text: r.text ?? "" });
    if (r.error || r.status !== 200) return setSay(r.error || "Could not save");
    s.base = r.mtime ?? s.base;
    s.saved = sent;
    setSay("Saved");
    onSaved({ name: note.name, mtime: s.base, text: sent });
    if (s.text !== sent) void save();
  };
  // Leaving the note saves what is still waiting.
  useEffect(() => () => void save(), []);
  const change = (v: string) => {
    now.current.text = v;
    setText(v);
    setSay("");
    clearTimeout(wait.current);
    if (!clash) wait.current = setTimeout(() => void save(), 800);
  };
  const settle = (mine: boolean) => {
    const s = now.current;
    s.base = clash!.mtime;
    if (!mine) {
      s.text = s.saved = clash!.text;
      setText(clash!.text);
      onSaved(clash!);
    }
    setClash(null);
    if (mine) void save();
  };
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex h-12 flex-none items-center gap-1 px-4">
        {onBack && <IconButton icon="chev" label="All notes" className="size-11 [&_svg]:rotate-90" onClick={onBack} />}
        <span className={cn(small, "min-w-0 flex-1 truncate")}>{note.name}</span>
        <span role="status" className={cn(small, "flex-none pr-1")}>
          {say}
        </span>
        <a
          href={"/notebook?" + new URLSearchParams({ dir, note: note.name })}
          className={cn(
            small,
            "flex h-9 flex-none items-center px-2 no-underline hover:text-foreground max-[640px]:h-11",
          )}
        >
          Notebook
        </a>
        <IconButton
          icon="trash"
          label="Delete note"
          className="max-[640px]:size-11"
          onClick={() => ((now.current.gone = true), onDrop())}
        />
      </div>
      {clash && (
        <div role="alert" className="mx-4 mb-2 flex flex-wrap items-center gap-2 rounded-md border border-border p-3">
          <span className="min-w-0 flex-1">This note was changed somewhere else.</span>
          <Button className={tall} onClick={() => settle(false)}>
            Use theirs
          </Button>
          <Button variant="primary" className={tall} onClick={() => settle(true)}>
            Keep mine
          </Button>
        </div>
      )}
      <textarea
        aria-label={note.name}
        value={text}
        onChange={(e) => change(e.target.value)}
        onBlur={() => void save()}
        className="min-h-0 w-full max-w-[752px] flex-1 resize-none bg-transparent px-4 pb-5 text-[15px] leading-relaxed outline-none max-[640px]:text-[17px]"
      />
    </div>
  );
}
