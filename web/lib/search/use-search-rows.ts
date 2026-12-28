// The palette's rows as a hook: built from the side menu's data (the server store) while the palette is open, so a change of the
// data is a new render.
import { useMemo } from "react";
import { useRailData } from "@lib/server";
import { buildRows } from "./search-rows.ts";
import type { Item } from "./search-match.ts";

export function useSearchRows(open: boolean): Item[] {
  const data = useRailData();
  return useMemo(() => (open ? buildRows(data) : []), [open, data]);
}
