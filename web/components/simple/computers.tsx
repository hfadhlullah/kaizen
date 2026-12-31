// The bottom of the side menu: what Claude and Codex have used, and the computer this kaizen is on. Its popup goes to kaizen
// on another computer of the tailnet, and shows what this one has left and what runs on it.
import { useEffect } from "react";
import { Computer, DeviceRow, UsageChips } from "@components/phone";
import { ResourceTiles, useResourceReads } from "@components/resources";
import { WakeSign } from "@components/shared";
import { isPhone } from "@lib/core";
import { useFooter } from "@lib/footer";
import { loadBoards, usePhone } from "@lib/phone";
import { setResources, type Port } from "@lib/resources";
import { base, getView, goTab, openBrowser, openTerminal, showOpen } from "@lib/simple";
import { Icon } from "@web/ui";
import { Pop, small } from "./parts.tsx";

// The computer you are on and the others running kaizen, as tiles in a row like the ones under them; on a phone, a list.
const spot = "min-w-0 rounded-md min-[641px]:border min-[641px]:border-border/70 min-[641px]:bg-foreground/4";
// A port opens in a browser tab here, in the project it is served from.
const openPort = (p: Port) => {
  const at = getView().projects.find((x) => p.cwd === base(x.dir) || p.cwd?.startsWith(base(x.dir) + "/"));
  openBrowser({ dir: at?.dir ?? "", ws: at ? base(at.dir) : "" }, `http://localhost:${p.port}`);
};
function Resources({ name, close }: { name: string; close: () => void }) {
  useResourceReads(true);
  // On a computer Memory starts open, with its graph and what takes it; a phone starts with the short tiles.
  useEffect(() => {
    setResources({ memOpen: !isPhone(), diskOpen: false });
    return () => setResources({ confirm: "", confirmPort: 0, failed: "", memOpen: false, diskOpen: false });
  }, []);
  return (
    <div role="group" aria-label={`Resources on ${name}`} className="mt-2">
      <ResourceTiles
        wide
        onOpen={(t) => (close(), showOpen(t.key))}
        onPort={(p) => (close(), openPort(p))}
        cleanUp={() => (close(), void openTerminal({ dir: "", ws: "" }, "claude", "/disk-cleanup"))}
      />
    </div>
  );
}
export function Computers() {
  const { usage, net } = useFooter(),
    boards = usePhone((s) => s.boards),
    name = net.self?.name ?? "This computer";
  return (
    <div className="flex flex-none items-center gap-3 border-t border-border py-2.5 pl-4 pr-2.5 max-[640px]:px-4 max-[640px]:pb-[calc(18px+env(safe-area-inset-bottom))]">
      {!!usage?.length && <UsageChips list={usage} side="top" />}
      {/* the microphone is never open without a sign; a phone has it beside the title */}
      <WakeSign onOpen={() => goTab("settings")} />
      <Pop
        title="Kaizen on your tailnet"
        side="top"
        align="start"
        className="w-[660px] p-2.5"
        onOpen={() => void loadBoards()}
        trigger={
          <button
            type="button"
            aria-label={`Kaizen on ${name}. Switch to another computer`}
            title="Switch to kaizen on another computer"
            className="ml-auto flex h-9 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-[14px] hover:bg-muted max-[640px]:h-11 max-[640px]:text-[16px]"
          >
            <Icon
              sprite="r"
              name="desk"
              className="size-4 flex-none fill-none stroke-current stroke-[1.8] text-muted-foreground"
            />
            <span className="min-w-0 truncate">{name}</span>
            <Icon name="chev" className="size-3.5 flex-none text-muted-foreground" />
          </button>
        }
      >
        {(close) => (
          <>
            <div className="min-[641px]:grid min-[641px]:grid-cols-3 min-[641px]:gap-2">
              <DeviceRow name={name} online className={spot}>
                You are here
              </DeviceRow>
              {boards?.map((d) => (
                <Computer key={d.dns} d={d} className={`${spot} hover:bg-muted`} />
              ))}
            </div>
            {!boards?.length && (
              <p role="status" className={`${small} px-3 pt-2`}>
                {!net.tailscale
                  ? "Tailscale is off, so no other computer shows."
                  : boards
                    ? "No other computer runs kaizen right now."
                    : "Looking for your other computers…"}
              </p>
            )}
            <Resources name={name} close={close} />
          </>
        )}
      </Pop>
    </div>
  );
}
