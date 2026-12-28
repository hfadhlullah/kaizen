import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { host } from "@lib/core";
import { openWsMenu } from "@lib/project";
import {
  addWorkspace,
  agentStatus,
  DOT,
  WORD,
  bumpRail,
  currentWs,
  foldProject,
  named,
  openFolder,
  openTask,
  openWs,
  orderProjects,
  railFolders,
  railGroups,
  saveOrder,
  settleIn,
  taskDot,
  useRail,
  useRankDrag,
  wsMenuItems,
  type RailGroup,
  type RailRow,
  type RailTask,
} from "@lib/rail";
import { useRoute } from "@lib/router";
import { closeAllHome, homeItems, homeTabs, openHomeItem, showHomeWs, useHomeWs } from "@lib/home";
import { useGuests } from "@lib/tabs";
import { numbered } from "@lib/shared";
import { useRailData, useServer } from "@lib/server";
import { taskTitle } from "@lib/task";
import { AgentChips } from "./agent-chips.tsx";

// The Projects list of the side menu. Rows keep the board's own markup and classes (.pgrp, .proj, .wsc, .row.ws ...):
// they sit in the legacy layer because the collapsed menu, the phone bar and the Home window's row share them.
// A plain click opens the row in place when the page can; Ctrl, Cmd, Shift or another button keep the browser's own link.
export const inPlace = (e: MouseEvent, open: () => boolean) => {
  if (!(e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) && open()) e.preventDefault();
};

// A project's mark: its own logo, else its initial (also when the logo cannot be drawn).
export function RailLogo({ dir, name, logo }: { dir: string; name: string; logo: boolean }) {
  const [bad, setBad] = useState(false);
  return logo && !bad ? (
    <img
      className="plogo"
      src={"/project-logo?dir=" + encodeURIComponent(dir)}
      alt=""
      loading="lazy"
      onError={() => setBad(true)}
    />
  ) : (
    <span className="plogo" aria-hidden="true">
      {(name || "?").charAt(0).toUpperCase()}
    </span>
  );
}

const Pin = () => (
  <svg
    viewBox="0 0 24 24"
    aria-label="Pinned"
    style={{ width: 12, height: 12, flex: "none", marginLeft: 4, color: "var(--accent)" }}
  >
    <path
      d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
);
const Worktree = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="6" cy="6" r="2" />
      <circle cx="6" cy="18" r="2" />
      <circle cx="18" cy="8" r="2" />
      <path d="M6 8v8M18 10c0 4-6 3-12 6" />
    </g>
  </svg>
);

function TaskLink({ t }: { t: RailTask }) {
  return (
    <a
      className="rtask"
      href={`/?view=task&task=${encodeURIComponent(t.id)}&dir=${encodeURIComponent(t.dir)}`}
      data-task-id={t.id}
      title={`${t.attention.reason} · ${t.attention.action}`}
      onClick={(e) => inPlace(e, () => openTask(t.id, t.dir))}
    >
      <span className={`si ${taskDot(t)}`} />
      <span>
        <b>{taskTitle(t)}</b>
        <small>{t.attention.reason}</small>
      </span>
    </a>
  );
}

// Home is your own space outside any project, so its one row says that instead of the folder's name.
export const HOME_TIP = "Your own space: chats and agent terminals that are not in a project. Add a project with +.";
// What is open in Home, one line each under its row: a click shows it in the Home window.
const HOME_ICON: Record<string, string> = { editor: "pen", local: "link", note: "note" };
function useHomeOpen() {
  const shells = useServer((s) => s.shells),
    ending = useHomeWs((s) => s.ending),
    hosted = useGuests((s) => s.list);
  return homeItems(shells, ending, hosted);
}
function HomeOpen({ now }: { now: number }) {
  const items = useHomeOpen(),
    names = numbered(items.map((x) => x.title)),
    { agents } = useRailData();
  if (!items.length) return null;
  return (
    <div className="alist">
      {items.map((x, i) => {
        const a = agents.find((y) => y.key === x.key),
          st = a && agentStatus(a, now);
        return (
          <button
            key={x.key}
            type="button"
            className="arow"
            title={st ? `${names[i]}: ${WORD[st]}` : names[i]}
            onClick={() => openHomeItem(x)}
          >
            <i className={`si ${st ? DOT[st] : "none"}`} />
            <svg aria-hidden="true">
              <use
                href={`#i-${x.guest ? HOME_ICON[x.guest.kind] : !x.agent ? "term" : ["claude", "codex", "gemini"].includes(x.agent) ? x.agent : "ai"}`}
              />
            </svg>
            <span className="atx">{names[i]}</span>
          </button>
        );
      })}
    </div>
  );
}
const HomeCount = () => {
  const n = useHomeOpen().length;
  return <>{n ? `${n} open` : "chats and terminals"}</>;
};
function WsRow({
  dir,
  r,
  now,
  current,
  home,
}: {
  dir: string;
  r: RailRow;
  now: number;
  current: boolean;
  home?: boolean;
}) {
  return (
    <>
      <div className="wsr wsc">
        <a
          className="row ws"
          href={host.wsHref(dir, r.path)}
          data-dir={dir}
          data-ws={r.path}
          title={home ? HOME_TIP : r.path}
          aria-current={current ? "true" : undefined}
          onClick={(e) => inPlace(e, () => openWs(dir, r.path))}
          onContextMenu={(e) => {
            const items = wsMenuItems(dir, r.path);
            if (!items.length) return;
            e.preventDefault();
            openWsMenu(
              Math.min(e.clientX, innerWidth - 190),
              Math.min(e.clientY, innerHeight - items.length * 34 - 16),
              items,
            );
          }}
        >
          <span className={`si ${r.st || "none"}`} />
          <div className="wl">
            <span className="l1">
              <b>{home ? "No project" : r.label}</b>
              {r.pinned && <Pin />}
            </span>
            <span className="l2">
              <span>{home ? <HomeCount /> : r.folder}</span>
              {!r.w.main && <Worktree />}
            </span>
          </div>
        </a>
        {home ? <HomeOpen now={now} /> : <AgentChips rows={r.agents} now={now} open={r.open} dir={dir} ws={r.path} />}
      </div>
      {r.tasks.map((t) => (
        <TaskLink key={t.id} t={t} />
      ))}
    </>
  );
}

// Home's own terminals (the Home window) while it is minimized: how many are open, a click brings the window back,
// × closes them all. Open or closed, the window speaks for itself; it opens with Ctrl+Alt+A or a Home row's +.
function HomeTerms() {
  const h = useHomeWs(),
    n = homeTabs(
      useServer((x) => x.shells),
      h.ending,
    ).length;
  if (!n || h.st !== "min") return null;
  return (
    <span className="hterm">
      <button
        type="button"
        title={`Home terminals: ${n} open (Ctrl+Alt+A)`}
        aria-label={`Open the Home window, ${n} terminals`}
        onClick={() => showHomeWs("open")}
      >
        <svg aria-hidden="true">
          <use href="#i-term" />
        </svg>
        {n}
      </button>
      <button
        type="button"
        className="hx"
        title="Close the Home terminals"
        aria-label="Close the Home terminals"
        onClick={() => void closeAllHome()}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
    </span>
  );
}

function Group({
  g,
  logo,
  now,
  cur,
  lift,
  before,
}: {
  g: RailGroup;
  logo: boolean;
  now: number;
  cur: { dir: string | null; ws: string | null };
  lift: boolean;
  before: boolean;
}) {
  const fold = (e: MouseEvent) => {
    e.preventDefault();
    // One that lists nothing has no rows to click, so it opens its main workspace instead.
    if (g.empty && openWs(g.dir, g.mainWs)) return;
    foldProject(g.dir);
  };
  return (
    <>
      <div className={`pgrp${before ? " rank-before" : ""}`}>
        <button
          type="button"
          className={`proj${g.shut ? " shut" : ""}${lift ? " rank-lift" : ""}`}
          data-proj={g.dir}
          data-ws={g.mainWs}
          data-empty={g.empty ? "" : undefined}
          title={g.home ? HOME_TIP : g.dir}
          aria-expanded={!g.shut}
          onClick={fold}
        >
          {g.home ? (
            <svg className="plogo hwsico" aria-hidden="true">
              <use href="#i-home" />
            </svg>
          ) : (
            <RailLogo dir={g.dir} name={g.name} logo={logo} />
          )}
          <span className="pname">{g.name}</span>
          <svg className="fchev" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M9 6l6 6-6 6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        {g.home && <HomeTerms />}
        {g.git && (
          <button
            type="button"
            className="wadd"
            title={`New workspace in ${g.name}`}
            aria-label={`New workspace in ${g.name}`}
            onClick={(e) => (e.preventDefault(), addWorkspace(g.dir))}
          >
            <svg aria-hidden="true">
              <use href="#r-plus" />
            </svg>
          </button>
        )}
      </div>
      {!g.shut && (
        <div className="pws">
          {g.rows.map((r) => (
            <WsRow
              key={r.path}
              dir={g.dir}
              r={r}
              now={now}
              current={cur.dir === g.dir && cur.ws === r.path}
              home={g.home && r.w.main}
            />
          ))}
        </div>
      )}
    </>
  );
}

export function RailList() {
  const data = useRailData(),
    read = useServer((s) => s.every !== null), // the first answer has come: before it the list is not "empty", just not here yet
    filt = useRail((s) => s.filt),
    folded = useRail((s) => s.folded),
    pins = useRail((s) => s.pins),
    open = useRail((s) => s.open),
    find = useRail((s) => s.find),
    loc = useRoute((s) => s.search),
    tick = useRail((s) => s.tick);
  const box = useRef<HTMLDivElement>(null);
  const rank = useRankDrag(box, (order) => {
    if (find.trim()) return; // a searched list is only part of the order
    orderProjects(order);
    saveOrder(order);
  });
  const { groups, now, wait } = useMemo(() => {
    const now = Date.now(),
      groups = named(railGroups(data, { filt, pins, folded, open, now }), find);
    // Agents are read from this tick's payload; one held at "working" through the 3 s settle redraws when it ends.
    return { groups, now, wait: settleIn(data.agents, now) };
  }, [data, filt, pins, folded, open, find, tick]);
  useEffect(() => {
    if (wait === Infinity) return;
    const t = setTimeout(bumpRail, wait + 20);
    return () => clearTimeout(t);
  }, [wait, groups]);
  const cur = currentWs(loc, data.cards, data.projects);
  const folders = named(railFolders(data, filt), find);
  const logos = new Set(data.projects.filter((p) => p.logo).map((p) => p.dir));
  return (
    <>
      <div
        ref={box}
        className={`rlist${rank.view.to === groups.length ? " rank-end" : ""}`}
        onClickCapture={(e) => rank.swallow() && (e.preventDefault(), e.stopPropagation())}
      >
        {groups.map((g, i) => (
          <Group
            key={g.dir}
            g={g}
            logo={logos.has(g.dir)}
            now={now}
            cur={cur}
            lift={rank.view.lift === g.dir}
            before={rank.view.to === i}
          />
        ))}
        {read && !groups.length && !folders.length && (
          <div className="none">{find.trim() ? "No project by that name" : "No projects"}</div>
        )}
      </div>
      {/* Outside .rlist: they are not in the registry yet, so there is no order to drag them in. */}
      {folders.map((f) => (
        <div key={f.dir} className="pgrp">
          <button
            type="button"
            className="proj pfolder"
            title={`${f.path}\nNot used with kaizen yet. Click to open it.`}
            onClick={() => void openFolder(f.dir, f.path)}
          >
            <RailLogo dir={f.dir} name={f.name} logo={false} />
            <span className="pname">{f.name}</span>
          </button>
        </div>
      ))}
    </>
  );
}
