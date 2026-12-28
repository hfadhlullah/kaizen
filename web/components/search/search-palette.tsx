import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@lib/core";
import { SCOPES, scopeOptions, searchSize, shownRows, useSearch, useSearchRows } from "@lib/search";
import type { Item, Scope, SearchSize } from "@lib/search";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Dialog,
  DialogContent,
  DialogTitle,
} from "@web/ui";
import { ProjectMark, StateDot } from "@components/shared";

const ICO: Record<string, ReactNode> = {
  ws: (
    <>
      <circle cx="6" cy="6" r="2" />
      <circle cx="6" cy="18" r="2" />
      <circle cx="18" cy="8" r="2" />
      <path d="M6 8v8M18 10c0 4-6 3-12 6" />
    </>
  ),
  idea: <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z" />,
  proj: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-4-4" />
    </>
  ),
};
const Glyph = ({ name, className }: { name: string; className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
    <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {ICO[name] ?? <use href={`#i-${name}`} />}
    </g>
  </svg>
);

// The title with the typed words in bold, so it is clear why a row matched.
function Marked({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return <>{text}</>;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return (
    <>
      {text.split(re).map((part, i) =>
        i % 2 ? (
          <b key={i} className="font-semibold text-strong">
            {part}
          </b>
        ) : (
          part
        ),
      )}
    </>
  );
}

// The three sizes of Settings, Appearance: the box, its field and its rows grow together. A phone's is always as wide as it can.
const SIZE: Record<SearchSize, { box: string; list: string; field: string; row: string; sub: string; mark: number }> = {
  small: {
    box: "top-[14vh] w-[min(560px,calc(100vw-32px))]",
    list: "max-h-[min(480px,72vh)]",
    field: "h-10 text-lg",
    row: "h-(--btn-s) text-base",
    sub: "text-sm",
    mark: 16,
  },
  medium: {
    box: "top-[12vh] w-[min(760px,calc(100vw-32px))]",
    list: "max-h-[min(620px,76vh)]",
    field: "h-14 text-[18px]",
    row: "h-11 text-[15px]",
    sub: "text-[13px]",
    mark: 20,
  },
  large: {
    box: "top-[8vh] w-[min(1000px,calc(100vw-32px))]",
    list: "max-h-[min(800px,84vh)]",
    field: "h-[68px] text-[22px]",
    row: "h-[52px] text-[17px]",
    sub: "text-[15px]",
    mark: 24,
  },
};

// Search over what the side menu and the Tasks page hold. Empty it shows no results, only its options: one list to look
// through (Needs you, Workspaces, Tasks). Typing filters workspaces and tasks; Enter or a click opens one. Rows come from
// `useSearchRows` (lib/search).
export function SearchPalette() {
  const open = useSearch((s) => s.open),
    newTask = useSearch((s) => s.newTask),
    items = useSearchRows(open),
    size = SIZE[useMemo(searchSize, [open])];
  const [q, setQ] = useState(""),
    [sel, setSel] = useState("0"),
    [scope, setScope] = useState<Scope | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const rows = useMemo(() => shownRows(items, q, newTask, scope), [items, q, newTask, scope]),
    options = useMemo(() => (q.trim() || scope ? [] : scopeOptions(items)), [items, q, scope]);
  useEffect(() => {
    if (open) (setQ(""), setScope(null));
  }, [open]);
  const picked = useRef(false);
  const close = () => useSearch.setState({ open: false });
  // Rows are numbered by position, so the selection is a number as text; a new query or list starts on the first row.
  useEffect(() => setSel("0"), [q, scope]);
  const choose = (s: Scope | null) => (setScope(s), field.current?.focus());
  const pick = (row: Item) => {
    if (row.scope) return choose(row.scope);
    picked.current = true;
    close();
    // After the palette has gone: what a row opens takes the focus. One that opens nothing (Toggle theme) leaves it nowhere,
    // so it goes back to where the person was typing.
    setTimeout(() => {
      row.act();
      setTimeout(() => document.activeElement === document.body && useSearch.getState().back(), 150);
    }, 0);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (q) return;
    if (scope && e.key === "Backspace") return (e.preventDefault(), setScope(null));
    // The options stand side by side, so the arrows that point along them move too.
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step || !options.length) return;
    e.preventDefault();
    setSel((n) => String((+n + step + options.length) % options.length));
  };
  const groups: [string, { row: Item; n: number }[]][] = [];
  rows.forEach((row, n) => {
    const g = groups.find((x) => x[0] === row.group);
    g ? g[1].push({ row, n }) : groups.push([row.group, [{ row, n }]]);
  });
  const found = rows.filter((r) => r.group !== "Create" && !r.scope).length,
    none = (!!q.trim() || !!scope) && !found;
  const words = useMemo(() => q.toLowerCase().split(/\s+/).filter(Boolean), [q]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent
        aria-label="Search"
        aria-describedby={undefined}
        // Closed with nothing chosen: focus goes back to where it was, caret and all. A chosen row takes the focus itself.
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (!picked.current) useSearch.getState().back();
          picked.current = false;
        }}
        className={cn("translate-y-0 gap-0 overflow-hidden rounded-md p-0 shadow-md", size.box)}
      >
        <DialogTitle className="sr-only">Search</DialogTitle>
        <Command
          shouldFilter={false}
          value={sel}
          onValueChange={setSel}
          onKeyDown={onKeyDown}
          loop
          className={size.list}
        >
          <div className="flex flex-none items-center gap-2.5 border-b border-border px-4">
            <Glyph name="search" className="size-[18px] flex-none text-muted-foreground" />
            {scope && (
              <button
                type="button"
                aria-label={`Search everything, not only ${SCOPES.find((s) => s.id === scope)!.label}`}
                onClick={() => choose(null)}
                className="flex min-h-7 flex-none items-center gap-1.5 rounded-sm bg-muted px-2 text-base text-foreground hover:text-strong max-[640px]:min-h-10"
              >
                {SCOPES.find((s) => s.id === scope)!.label}
                <Glyph name="x" className="size-3.5 text-muted-foreground" />
              </button>
            )}
            <CommandInput
              ref={field}
              value={q}
              onValueChange={setQ}
              placeholder={scope ? "Type to narrow" : "Search workspaces and tasks"}
              aria-label="Search"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              className={cn(
                "mb-0 min-w-0 flex-1 border-0 bg-transparent px-0 focus-visible:border-0 max-[640px]:h-12",
                size.field,
              )}
            />
          </div>
          <CommandList className="max-h-none flex-1 overflow-auto p-1.5">
            {options.length > 0 && (
              <CommandGroup
                aria-label="Look through"
                className="[&_[cmdk-group-items]]:flex [&_[cmdk-group-items]]:flex-wrap [&_[cmdk-group-items]]:gap-2 p-2.5"
              >
                {options.map((o, n) => (
                  <CommandItem
                    key={o.id}
                    value={String(n)}
                    onSelect={() => choose(o.id)}
                    className={cn(
                      "gap-2 rounded-full border border-border px-3.5 py-1 text-foreground data-[selected=true]:border-muted-foreground",
                      size.sub,
                    )}
                  >
                    {o.id === "need" && <StateDot state="wait" />}
                    {o.label}
                    <span className="tabular-nums text-muted-foreground">{o.n}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {none && (
              <div className={cn("px-2 py-4 text-center text-muted-foreground", size.sub)}>
                {q.trim() ? "No workspace or task found" : "Nothing here"}
              </div>
            )}
            {groups.map(([g, list]) => (
              <CommandGroup
                key={g}
                heading={g === "Create" || scope ? undefined : g}
                className={cn(g === "Create" && "mt-1.5 border-t border-border pt-1.5")}
              >
                {list.map(({ row, n }) => (
                  <CommandItem
                    key={n}
                    value={String(n)}
                    className={cn(
                      "gap-2.5 px-2.5 text-foreground",
                      size.row,
                      (row.scope || g === "Create") && "text-muted-foreground",
                    )}
                    onSelect={() => pick(row)}
                  >
                    {row.logo ? (
                      <ProjectMark
                        dir={row.logo.dir}
                        label={row.name ?? row.title}
                        logo={row.logo.has}
                        size={size.mark}
                      />
                    ) : row.dot ? (
                      <span className="grid flex-none place-items-center" style={{ width: size.mark }}>
                        <StateDot state={row.dot} />
                      </span>
                    ) : row.scope ? (
                      <span className="flex-none" style={{ width: size.mark }} />
                    ) : (
                      <span className="grid flex-none place-items-center" style={{ width: size.mark }}>
                        <Glyph name={row.ico} className="size-4 text-muted-foreground" />
                      </span>
                    )}
                    <span className="min-w-0 truncate">
                      <Marked text={row.title} words={row.scope || g === "Create" ? [] : words} />
                    </span>
                    {row.sub && (
                      <span className={cn("min-w-0 flex-[0_2_auto] truncate text-muted-foreground", size.sub)}>
                        <Marked text={row.sub} words={words} />
                      </span>
                    )}
                    {row.when && (
                      <span className="ml-auto flex-none pl-2 text-sm text-muted-foreground">{row.when}</span>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
          <span role="status" aria-live="polite" className="sr-only">
            {options.length ? "" : `${found} result${found === 1 ? "" : "s"} found`}
          </span>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
