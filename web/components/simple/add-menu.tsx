// The +: an agent, a terminal, a browser or an editor, in a project's folder or in a worktree of it. The split buttons are the
// same menu, putting what opens beside the pane in use.
import { useState, type ReactNode } from "react";
import { IconButton } from "@components/shared";
import { AgentMark } from "@components/task";
import { cn, toast } from "@lib/core";
import { branchSlug, call } from "@lib/project";
import { load } from "@lib/server";
import {
  HOME,
  openBrowser,
  openEditor,
  openTerminal,
  placeOf,
  readAgents,
  runApp,
  showOpen,
  useAgents,
  useView,
  type Place,
} from "@lib/simple";
import { Icon, Skeleton } from "@web/ui";
import { Branch, Logo, OpenMark, Pop } from "./parts.tsx";

const NEW = "+new",
  logo = (dir: string, name: string) => <Logo dir={dir} name={name} size={20} />,
  nameOf = (t: { branch?: string | null; path: string }) => t.branch || t.path.split(/[\\/]/).pop()!,
  note = "text-[12px] text-muted-foreground max-[640px]:text-[14px]",
  line =
    "flex min-h-10 w-full items-center gap-3 rounded-md px-2.5 text-left text-[14px] hover:bg-muted disabled:opacity-40 max-[640px]:min-h-14 max-[640px]:px-3 max-[640px]:text-[17px]";
/** One thing to pick: the row the menu is made of, ticked when it is the one in use. */
const Row = ({
  on,
  mark,
  name,
  hint,
  deep,
  onClick,
}: {
  on: boolean;
  mark: ReactNode;
  name: string;
  hint?: string;
  deep?: boolean;
  onClick: () => void;
}) => (
  <button type="button" aria-pressed={on} onClick={onClick} className={cn(line, deep && "pl-9 max-[640px]:pl-11")}>
    {mark}
    <span className="min-w-0 flex-1 truncate">{name}</span>
    {hint && <span className={note}>{hint}</span>}
    {on && <Icon name="check" className="size-4 flex-none" />}
  </button>
);
export function AddMenu({
  project,
  icon = "plus",
  label = "New agent, terminal, browser or editor",
  end,
  after,
  asked,
  onLeave,
}: {
  project?: string;
  icon?: string;
  label?: string;
  end?: boolean;
  after?: (id: string) => void; // what opened: the split buttons put it in place
  asked?: number; // see Pop
  onLeave?: () => void;
}) {
  const projects = useView((s) => s.projects),
    first = project === HOME ? "" : project || projects[0]?.dir || "",
    [picked, setPicked] = useState<string | null>(null),
    [tree, setTree] = useState(""),
    [name, setName] = useState(""),
    [picking, setPicking] = useState(false),
    [going, setGoing] = useState(false),
    dir = picked ?? first,
    p = projects.find((x) => x.dir === dir),
    agents = useAgents((s) => s[dir]),
    at = p?.trees.find((t) => t.path === tree),
    git = !!p?.trees.some((t) => t.branch),
    branch = branchSlug(name);
  // Where it opens: the project's folder, a worktree it has, or a new one made now.
  const where = async (): Promise<Place | null> => {
    if (tree !== NEW) return placeOf(dir, tree || undefined);
    const r = await call("/worktree", { dir, branch });
    if (!r.ok) return (toast(r.d.error), null);
    await load(true);
    setTree("");
    setName("");
    return placeOf(dir, r.d.path);
  };
  return (
    <Pop
      title={after ? label : "New session"}
      align={end ? "end" : "start"}
      className="w-[288px]"
      asked={asked}
      onLeave={onLeave}
      onOpen={() => (setPicked(null), setTree(""), setPicking(false), void readAgents(first))}
      trigger={<IconButton size="sm" icon={icon} label={label} className="max-[640px]:size-11" />}
    >
      {(close) => {
        const go = (open: (w: Place) => string | null | Promise<string | null>) => async () => {
          // Only a new worktree takes time to make, and may be refused: the menu stays for that one.
          const wait = tree === NEW;
          if (wait) setGoing(true);
          else close();
          const w = await where();
          setGoing(false);
          if (!w) return;
          if (wait) close();
          const id = await open(w);
          if (id) (after?.(id), showOpen(id));
        };
        const off = going || (tree === NEW && !branch);
        const put = (d: string, t = "") => {
          if (d !== dir) void readAgents(d);
          setPicked(d);
          setTree(t);
          setPicking(false);
        };
        if (picking)
          return (
            <div className="in-right">
              <button type="button" onClick={() => setPicking(false)} className={cn(line, "text-muted-foreground")}>
                <Icon name="chev" className="mx-0.5 size-4 flex-none rotate-90" />
                Back
              </button>
              {projects.map((x) => (
                <div key={x.dir}>
                  <Row
                    on={x.dir === dir && !tree}
                    mark={logo(x.dir, x.name)}
                    name={x.name}
                    onClick={() => put(x.dir)}
                  />
                  {x.trees
                    .filter((t) => !t.main)
                    .map((t) => (
                      <Row
                        key={t.path}
                        deep
                        on={x.dir === dir && tree === t.path}
                        mark={<Branch />}
                        name={nameOf(t)}
                        hint="worktree"
                        onClick={() => put(x.dir, t.path)}
                      />
                    ))}
                  {x.dir === dir && git && (
                    <Row deep on={tree === NEW} mark={<Branch />} name="New worktree" onClick={() => put(x.dir, NEW)} />
                  )}
                </div>
              ))}
              <Row
                on={!dir}
                mark={<Icon name="home" className="mx-0.5 size-4 flex-none" />}
                name="Home"
                onClick={() => put("")}
              />
            </div>
          );
        return (
          <>
            {/* where it opens: a row like the others, with its own page of choices behind it */}
            <button type="button" aria-label="Where it opens" onClick={() => setPicking(true)} className={line}>
              {dir ? logo(dir, p?.name ?? "") : <Icon name="home" className="mx-0.5 size-4 flex-none" />}
              <span className="min-w-0 flex-1 truncate font-medium">{p?.name ?? "Home"}</span>
              {dir && git && (
                <span className={cn(note, "min-w-0 max-w-[50%] truncate")}>
                  {tree === NEW ? "New worktree" : at ? nameOf(at) : "Project folder"}
                </span>
              )}
              <Icon name="chev" className="size-3.5 flex-none -rotate-90 text-muted-foreground" />
            </button>
            {tree === NEW && (
              <div className="flex flex-col gap-2 px-2.5 pb-2.5 pt-1 max-[640px]:px-3">
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  aria-label="Branch name"
                  placeholder="Branch name"
                  className="h-9 rounded-md bg-muted px-2.5 text-[14px] outline-none max-[640px]:h-11 max-[640px]:text-[16px]"
                />
                <p className={note}>A separate copy on its own branch.</p>
              </div>
            )}
            <div className="mt-1.5 border-t border-border pt-1.5">
              {!agents && <Skeleton className="m-1 h-9 rounded-md" />}
              {agents?.agents.map((a) => (
                <button
                  key={a.cmd}
                  type="button"
                  disabled={off}
                  onClick={go((w) => openTerminal(w, a.cmd))}
                  className={line}
                >
                  <AgentMark agent={a.cmd} size="sm" />
                  <span className="flex-1">{a.name}</span>
                  <span className={note}>agent, no task</span>
                </button>
              ))}
              <button type="button" disabled={off} onClick={go((w) => openTerminal(w))} className={line}>
                <OpenMark o={{ kind: "shell", agent: "" }} />
                <span className="flex-1">Terminal</span>
                <span className={note}>{dir ? "in the project's folder" : "in your home folder"}</span>
              </button>
              <button type="button" disabled={off} onClick={go((w) => openBrowser(w))} className={line}>
                <OpenMark o={{ kind: "browser", agent: "" }} />
                <span className="flex-1">Browser</span>
                <span className={note}>the app on this computer</span>
              </button>
              {dir && (
                <button type="button" disabled={off} onClick={go((w) => openEditor(w))} className={line}>
                  <OpenMark o={{ kind: "editor", agent: "" }} />
                  <span className="flex-1">Editor</span>
                  <span className={note}>the project's files</span>
                </button>
              )}
              {dir && (
                <button
                  type="button"
                  disabled={off}
                  onClick={go((w) => (void runApp(w, null, undefined, after), null))}
                  className={line}
                >
                  <Icon name="play" className="mx-0.5 size-4 flex-none text-muted-foreground" />
                  <span className="flex-1">Run app</span>
                  <span className={note}>start it and open it</span>
                </button>
              )}
            </div>
          </>
        );
      }}
    </Pop>
  );
}
