// Which kaizen this device shows: Full (the board as it always was, the default) or Simple (one chat, the tasks beside it).
// Chosen once, before anything is drawn, so neither view ever changes under the person. `?ui=full` (a link from Simple to
// something only Full has) shows Full in this browser tab until the switch is pressed, and leaves the device's choice alone.
export type Ui = "simple" | "full";
const KEY = "kz-ui",
  VISIT = "kz-ui-visit";
export const pickUi = (stored: string | null, search: string, visiting = false): Ui =>
  stored === "simple" && !visiting && new URLSearchParams(search).get("ui") !== "full" ? "simple" : "full";
const stored = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
export const prefersSimple = () => stored() === "simple";
export function uiNow(): Ui {
  let visiting = false;
  try {
    const [nav] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    if (new URLSearchParams(location.search).get("ui") === "full") sessionStorage.setItem(VISIT, "1");
    // Back out of Full lands where the person came from: Simple.
    else if (nav?.type === "back_forward") sessionStorage.removeItem(VISIT);
    visiting = sessionStorage.getItem(VISIT) === "1";
  } catch {}
  return pickUi(stored(), location.search, visiting);
}
export function switchUi(to: Ui) {
  try {
    localStorage.setItem(KEY, to);
    sessionStorage.removeItem(VISIT);
  } catch {}
  location.assign("/");
}
// The address of one of Full's pages, from Simple.
export const fullHref = (query: Record<string, string>) => "/?" + new URLSearchParams({ ...query, ui: "full" });
