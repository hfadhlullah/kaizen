import { useEffect, useMemo, useRef, useState } from "react";
import { SettingsLoading, SettingsNav, Tile, UpdateBar, SettingsSection } from "@components/settings";
import { PageFrame } from "@components/layout";
import { panelBody } from "@lib/run";
import { useNarrow } from "@lib/shared";
import {
  pickPage,
  useSettings,
  filterSections,
  genericSections,
  notifyHelp,
  PAGES,
  pageHasMatch,
  pageSections,
  shownPage,
  visibleRows,
} from "@lib/settings";
import { Icon } from "@web/ui";

// Settings: a sidebar of pages and the page chosen. One page shows at a time (the first with a match while searching,
// the list of pages on a phone). What each page holds and which control draws it is decided in lib/settings/settings.ts.
export function SettingsPage() {
  const data = useSettings((s) => s.data),
    q = useSettings((s) => s.q),
    page = useSettings((s) => s.page),
    notifyOn = useSettings((s) => s.prefs.notify),
    skillTab = useSettings((s) => s.skillTab),
    skillAll = useSettings((s) => s.skillAll),
    skillQ = useSettings((s) => s.skillQ),
    narrow = useNarrow(),
    [typing, setTyping] = useState(false),
    main = useRef<HTMLDivElement>(null);
  const { pages, hits, current } = useMemo(() => {
    if (!data) return { pages: new Map(), hits: [] as string[], current: null };
    const permission = typeof Notification === "undefined" ? null : Notification.permission;
    const env = {
      notifyHelp: notifyHelp(permission, notifyOn),
      notifyOn,
      scoped: !!data.cfg && data.cfg.scope !== "all",
      agentCount: data.agents?.agents.filter((a) => a.installed).length ?? 0,
      skillTab,
      skillQ,
      searching: !!q.trim(),
      skillAll: skillAll || !!q.trim(),
    };
    const generic = genericSections(data, env);
    const pages = new Map(PAGES.map((p) => [p.id, filterSections(pageSections(p.id, data, env, generic), q)]));
    const hits = PAGES.filter((p) => pageHasMatch(pages.get(p.id)!)).map((p) => p.id);
    return { pages, hits, current: shownPage({ picked: page, hits, query: q, narrow, typing: typing && narrow }) };
  }, [data, q, page, narrow, typing, notifyOn, skillTab, skillAll, skillQ]);
  // A new page starts at the top.
  useEffect(() => {
    if (main.current) main.current.scrollTop = 0;
    if (panelBody.el) panelBody.el.scrollTop = 0;
  }, [current]);
  if (!data) return <SettingsLoading />;
  const p = PAGES.find((x) => x.id === current),
    scopeName =
      data.cfg && data.cfg.scope !== "all"
        ? (data.cfg.projects.find((x) => x.dir === data.cfg!.scope)?.label ?? "")
        : "";
  return (
    <PageFrame
      sidebar={<SettingsNav hits={hits} current={current} onSearchFocus={setTyping} />}
      title="Settings"
      phone={current === null ? "sidebar" : "content"}
      bodyRef={main}
    >
      <div className="px-[clamp(16px,5vw,56px)] pb-16 pt-9 max-[640px]:p-0 max-[640px]:pb-6">
        {p && (
          <div data-page={p.id} className="mx-auto max-w-[720px]">
            <button
              type="button"
              className="-ml-2 mb-1 hidden min-h-11 items-center gap-1.5 px-2 text-base text-muted-foreground hover:text-foreground max-[640px]:flex"
              onClick={() => pickPage("")}
            >
              <Icon name="chev" className="size-(--ico) rotate-90" />
              Settings
            </button>
            <header className="mb-6 flex items-center gap-3.5 max-[640px]:mb-5 max-[640px]:gap-3">
              <Tile
                name={p.ico}
                className="size-[52px] rounded-lg border border-border bg-background text-foreground max-[640px]:size-10 [&_svg]:size-[26px] max-[640px]:[&_svg]:size-5"
              />
              <div>
                <h2 className="mb-1.5 text-[22px] font-semibold leading-tight text-strong">{p.title}</h2>
                <p className="text-sm leading-normal text-muted-foreground">
                  {p.desc}
                  {scopeName ? ` Editing ${scopeName}.` : ""}
                </p>
              </div>
            </header>
            {p.id === "general" && <UpdateBar />}
            {pages.get(p.id)!.map((s: any, i: number) => (
              <SettingsSection key={s.title || "untitled-" + i} section={s} />
            ))}
          </div>
        )}
        {!data.cfg && (
          <p className="mt-5 text-muted-foreground">
            Settings could not be read. Run <code>kaizen settings</code>.
          </p>
        )}
        {!hits.length && (
          <p id="snone" className="mt-5 text-muted-foreground">
            No setting matches “{q.trim()}”.
          </p>
        )}
      </div>
    </PageFrame>
  );
}
