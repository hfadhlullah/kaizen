// Two quiet pages: the Icebox (ideas and requests kept for later) and Older chats.
import { useEffect, useState } from "react";
import { cn, getSources, post, toast } from "@lib/core";
import { deleteChat, useHome } from "@lib/home";
import { isLive, type IceItem } from "@lib/icebox";
import { freshChat, goneLater, goProject, openOld, projectName, useSimple, useView } from "@lib/simple";
import { Button, Icon, NativeSelect, Skeleton } from "@web/ui";
import { Logo, small, tall } from "./parts.tsx";
import { InFull } from "./run.tsx";

const page =
  "mx-auto flex min-h-0 w-full max-w-[760px] flex-1 flex-col gap-1 overflow-y-auto px-4 py-3 text-[15px] max-[640px]:text-[17px]";
const PAGE = 40;
export function Icebox() {
  const { project, pending } = useSimple(),
    projects = useView((s) => s.projects),
    [where, setWhere] = useState(""),
    dir = project || where || projects[0]?.dir || "",
    [items, setItems] = useState<IceItem[] | null>(null),
    [n, setN] = useState(PAGE),
    [v, setV] = useState(""),
    [going, setGoing] = useState(false),
    key = (x: IceItem) => `ice\n${x.dir}\n${x.id}`;
  const read = async () => {
    const r = await getSources(project);
    setItems((r?.icebox ?? []).filter((x) => isLive(x) && !x.asleep));
  };
  useEffect(() => {
    void read();
  }, [project]);
  const act = (op: "promote" | "dismiss", x: IceItem) =>
    goneLater(key(x), op === "promote" ? "Added to To do" : "Dismissed", async () => {
      const r = await post("/icebox", { op, dir: x.dir, ids: [x.id] });
      if (!r.ok) toast(r.error || "That did not work");
      void read();
    });
  const add = async () => {
    const text = v.trim();
    if (!text || !dir || going) return;
    setGoing(true);
    const r = await post("/icebox", { op: "add", dir, text });
    setGoing(false);
    if (!r.ok) return toast(r.error || "Could not save it");
    setV("");
    void read();
  };
  const list = (items ?? []).filter((x) => !pending[key(x)]).sort((a, b) => (a.at < b.at ? 1 : -1));
  return (
    <div className={page}>
      <form
        onSubmit={(e) => (e.preventDefault(), void add())}
        className="mb-3 flex min-h-12 flex-none items-center gap-2 rounded-[14px] border border-border bg-card pl-4 pr-2 focus-within:border-muted-foreground"
      >
        <input
          value={v}
          onChange={(e) => setV(e.target.value)}
          aria-label="Save for later"
          placeholder="An idea or a link for later"
          className="min-w-0 flex-1 bg-transparent outline-none"
        />
        {!project && !!v.trim() && (
          <NativeSelect
            aria-label="Project"
            value={dir}
            onChange={(e) => setWhere(e.target.value)}
            className="w-[140px] [&>select]:h-9 [&>select]:text-[14px]"
          >
            {projects.map((p) => (
              <option key={p.dir} value={p.dir}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        )}
        {!!v.trim() && (
          <Button type="submit" variant="primary" className={tall} disabled={going}>
            Save
          </Button>
        )}
      </form>
      <InFull to={{ view: "icebox", ...(project ? { dir: project } : {}) }}>
        Sources, collections, snooze and replies
      </InFull>
      {!items && [0, 1, 2].map((x) => <Skeleton key={x} className="my-1 h-12 flex-none rounded-md" />)}
      {list.slice(0, n).map((x) => (
        <div
          key={key(x)}
          className="flex min-h-14 flex-none items-center gap-2 border-b border-border/60 py-2 max-[640px]:flex-wrap"
        >
          <span className="min-w-0 flex-1 max-[640px]:basis-full">
            <span className="line-clamp-2 [overflow-wrap:anywhere]">{x.link?.title || x.text.split("\n")[0]}</span>
            <span className={cn(small, "flex items-center gap-2")}>
              <Logo dir={x.dir} name={projectName(x.dir)} size={14} />
              <span className="truncate">{projectName(x.dir)}</span>
              {x.link?.url && (
                <a href={x.link.url} target="_blank" rel="noopener" className="truncate underline underline-offset-4">
                  Open link
                </a>
              )}
            </span>
          </span>
          <Button className={tall} onClick={() => act("promote", x)}>
            Make task
          </Button>
          <Button variant="ghost" className={tall} onClick={() => act("dismiss", x)}>
            Dismiss
          </Button>
        </div>
      ))}
      {list.length > n && (
        <Button variant="ghost" className={cn(tall, "flex-none self-start")} onClick={() => setN(n + PAGE)}>
          Show {Math.min(PAGE, list.length - n)} more
        </Button>
      )}
      {items && !list.length && <p className="text-muted-foreground">Nothing saved.</p>}
    </div>
  );
}
const day = (at: string) => {
  const d = new Date(at);
  return isNaN(+d) ? "" : d.toLocaleDateString([], { day: "numeric", month: "short" });
};
export function Older() {
  const chats = useHome((s) => s.chats),
    now = useHome((s) => s.cur?.id),
    busy = useHome((s) => s.sending),
    project = useSimple((s) => s.project),
    [n, setN] = useState(PAGE),
    list = chats;
  return (
    <div className={page}>
      <Button
        className={cn(tall, "mb-2 flex-none self-start")}
        disabled={busy}
        onClick={() => (goProject(project), freshChat(project))}
      >
        New chat
      </Button>
      {list.slice(0, n).map((c) => (
        <div key={c.id} className="flex flex-none items-center gap-1 border-b border-border/60">
          <button
            type="button"
            onClick={() => (goProject(c.project ?? ""), void openOld(c.id, c.project ?? ""))}
            className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-1 text-left"
          >
            <Icon name="ask" className="size-4 flex-none text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{c.title}</span>
            <span className={cn(small, "flex-none")}>
              {[c.project && projectName(c.project), c.id === now ? "Open now" : day(c.updated)]
                .filter(Boolean)
                .join(", ")}
            </span>
          </button>
          <Button
            variant="ghost"
            className={tall}
            aria-label={`Delete ${c.title}`}
            onClick={() => void deleteChat(c.id, c.title)}
          >
            Delete
          </Button>
        </div>
      ))}
      {list.length > n && (
        <Button variant="ghost" className={cn(tall, "flex-none self-start")} onClick={() => setN(n + PAGE)}>
          Show {Math.min(PAGE, list.length - n)} more
        </Button>
      )}
      {!list.length && <p className="text-muted-foreground">No older chats.</p>}
    </div>
  );
}
