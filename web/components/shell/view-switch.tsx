import { Segmented } from "@components/shared";
import { switchUi } from "@lib/simple";

/** Full's way to the Simple view: at the foot of the side menu, and beside the title of a phone's Home. */
export const ViewSwitch = ({ className }: { className?: string }) => (
  <Segmented
    label="View"
    value="full"
    options={[
      { id: "simple", label: "Simple" },
      { id: "full", label: "Full" },
    ]}
    onChange={(v) => v === "simple" && switchUi("simple")}
    className={className}
  />
);
