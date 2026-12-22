import { useState } from "react";
import { setRailFind, useRail } from "@lib/rail";

// The Projects heading of the side menu, which is also its search: at rest it reads "Projects"; under the pointer, or with the
// cursor in it, it is a field that narrows the list by name. Always the same input, so Tab and a screen reader reach it.
export function RailSearch() {
  const find = useRail((s) => s.find),
    [hot, setHot] = useState(false); // pointed at, or the cursor is in it
  return (
    <input
      type="text"
      className={`lbl pfind${hot || find ? " on" : ""}`}
      aria-label="Search projects by name"
      placeholder={hot ? "Search projects…" : "Projects"}
      autoComplete="off"
      spellCheck={false}
      value={find}
      onChange={(e) => setRailFind(e.target.value)}
      onMouseEnter={() => setHot(true)}
      onMouseLeave={(e) => setHot(document.activeElement === e.currentTarget)}
      onFocus={() => setHot(true)}
      onBlur={() => setHot(false)}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        setRailFind("");
        e.currentTarget.blur();
      }}
    />
  );
}
