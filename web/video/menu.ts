// The Video page's side menu, filled from the same data as the board's: how many tasks need you, how many Icebox requests are
// new, and the projects with their workspaces. Plain links, since this page carries no React; the board's own list adds the
// runs, agents and menus.
import { foldProject, railGroups, useRail, wsHref } from "@lib/rail";
import { iceNewCount, needYouCount, railDataNow, useServer } from "@lib/server";

function make(tag: string, cls: string, text = "") {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}
const use = (id: string) => {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"),
    u = document.createElementNS("http://www.w3.org/2000/svg", "use");
  u.setAttribute("href", id);
  s.append(u);
  return s;
};

function draw() {
  const { tasks, sources, every } = useServer.getState(),
    { filt, pins, folded, open } = useRail.getState();
  const need = needYouCount(tasks);
  for (const a of document.querySelectorAll<HTMLElement>('.rail a[data-view="tasks"]')) {
    if (need) a.dataset.n = String(need);
    else delete a.dataset.n;
    a.title = need ? `Tasks · ${need} need you` : "Tasks: every task and run, filtered";
  }
  const ice = document.getElementById("ice-n");
  if (ice) ice.textContent = String(iceNewCount(sources) || "");
  const box = document.getElementById("plist");
  if (!box || !every) return;
  const groups = railGroups(railDataNow(), { filt, pins, folded, open, now: Date.now() });
  box.replaceChildren(
    ...groups.flatMap((g) => {
      const head = make("div", "pgrp"),
        bar = make("button", "proj" + (g.shut ? " shut" : "")) as HTMLButtonElement;
      bar.type = "button";
      bar.title = g.dir;
      bar.setAttribute("aria-expanded", String(!g.shut));
      bar.onclick = () => foldProject(g.dir);
      let logo: Element = make("span", "plogo", (g.name || "?").charAt(0).toUpperCase());
      if (g.home) {
        logo = use("#i-home");
        logo.setAttribute("class", "plogo hwsico");
      }
      logo.setAttribute("aria-hidden", "true");
      bar.append(logo, make("span", "pname", g.name));
      head.append(bar);
      if (g.shut) return [head];
      const rows = make("div", "pws");
      rows.append(
        ...g.rows.map((r) => {
          const home = g.home && r.w.main,
            row = make("div", "wsr wsc"),
            a = make("a", "row ws") as HTMLAnchorElement,
            text = make("div", "wl"),
            l1 = make("span", "l1"),
            l2 = make("span", "l2");
          a.href = wsHref(g.dir, r.path);
          a.title = r.path;
          l1.append(make("b", "", home ? "No project" : r.label));
          l2.append(make("span", "", home ? "chats and terminals" : r.folder));
          text.append(l1, l2);
          a.append(make("span", `si ${r.st || "none"}`), text);
          row.append(a);
          return row;
        }),
      );
      return [head, rows];
    }),
  );
}
export function initMenu() {
  useServer.subscribe(draw);
  useRail.subscribe(draw);
  draw();
}
