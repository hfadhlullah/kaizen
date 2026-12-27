import { useMemo } from "react";
import { host } from "@lib/core";
import { currentWs, dockItems, openWs, railActions, railGroups, useRail, type DockItem } from "@lib/rail";
import { useRoute } from "@lib/router";
import { useRailData } from "@lib/server";
import { Tooltip, TooltipContent, TooltipTrigger } from "@web/ui";
import { inPlace, RailLogo } from "./rail-list.tsx";

// The collapsed side menu's Projects: one square button per project, like a desktop app's dock. Its logo or initial, a
// filled tile and an edge bar for the project you are in, a badge when something waits on you (a count) or works (a dot),
// the name and status on hover; a click opens its main workspace. CSS shows it only while the menu is folded.
const label = (i: DockItem) => `Open ${i.name}` + (i.status === "Nothing running" ? "" : `, ${i.status}`);

function Tile({ i, logo }: { i: DockItem; logo: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <a
          className="dk"
          href={host.wsHref(i.dir, i.mainWs)}
          data-dir={i.dir}
          aria-label={label(i)}
          aria-current={i.current ? "true" : undefined}
          onClick={(e) => inPlace(e, () => openWs(i.dir, i.mainWs))}
        >
          {i.home ? (
            <svg className="plogo hwsico" aria-hidden="true">
              <use href="#i-home" />
            </svg>
          ) : (
            <RailLogo dir={i.dir} name={i.name} logo={logo} />
          )}
          {i.wait ? (
            <span className="dkb wait" aria-hidden="true">
              {i.wait > 9 ? "9+" : i.wait}
            </span>
          ) : i.stalled ? (
            <span className="dkb stalled" aria-hidden="true" />
          ) : i.busy ? (
            <span className="dkb busy" aria-hidden="true" />
          ) : null}
        </a>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={10} className="dktip">
        <b>{i.name}</b>
        <small>{i.status}</small>
      </TooltipContent>
    </Tooltip>
  );
}

export function RailDock() {
  const data = useRailData(),
    filt = useRail((s) => s.filt),
    pins = useRail((s) => s.pins),
    loc = useRoute((s) => s.search),
    tick = useRail((s) => s.tick);
  // Every project shows, folded or not: `folded` and `open` only shape the expanded list.
  const items = useMemo(
    () =>
      dockItems(
        railGroups(data, { filt, pins, folded: [], open: {}, now: Date.now() }),
        currentWs(loc, data.cards, data.projects),
      ),
    [data, filt, pins, loc, tick],
  );
  const logos = new Set(data.projects.filter((p) => p.logo).map((p) => p.dir));
  return (
    <div className="pdock" role="group" aria-label="Projects">
      {items.map((i) => (
        <Tile key={i.dir} i={i} logo={logos.has(i.dir)} />
      ))}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="dk dkadd"
            aria-label="Add project or workspace"
            onClick={() => railActions.add()}
          >
            <svg aria-hidden="true">
              <use href="#r-plus" />
            </svg>
          </button>
        </TooltipTrigger>
        <TooltipContent side="right" sideOffset={10}>
          Add project or workspace
        </TooltipContent>
      </Tooltip>
    </div>
  );
}
