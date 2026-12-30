// What fills a tab: a terminal, the browser with its comments, or the editor. The same panes Full uses, on Simple's own tabs.
// On a phone a page opened from a task or the chat comes over it instead (`Look`), with the task's answers under it.
import type { ReactNode } from "react";
import { BrowserPane, EditorPane, TerminalPane } from "@components/panes";
import { IconButton } from "@components/shared";
import { cn, toast } from "@lib/core";
import { send, useHome } from "@lib/home";
import { keepUrl } from "@lib/run";
import { load, readShells } from "@lib/server";
import {
  EDITOR,
  askOf,
  getSimple,
  itemOf,
  say,
  setSimple,
  useDetail,
  useOnScreen,
  useSimple,
  useView,
  type Open,
} from "@lib/simple";
import { Button } from "@web/ui";
import { Answers } from "./decide.tsx";
import { Panes } from "./panes.tsx";
import { Push } from "./frame.tsx";
import { small, useNarrow } from "./parts.tsx";

// Comments on a page go to the task it belongs to, and with no task to the chat.
const deliverTo = (item?: string) => async (text: string) => {
  const i = itemOf(item);
  if (i?.task) return say(i, text);
  const h = useHome.getState();
  if (h.sending || h.remoteBusy) return (toast("kaizen is still answering. Send them when it is done."), false);
  void send(text);
  setSimple({ tab: "chat", look: null });
  return true;
};
const ended = () => void Promise.all([readShells(), load(true)]);
function Fill({ o, live }: { o: Open; live: boolean }) {
  const phone = useNarrow();
  if (o.kind === "browser") return <BrowserPane wsk={o.wsk} live={live} shown={live} deliver={deliverTo(o.item)} />;
  if (o.kind === "editor")
    return <EditorPane id={EDITOR} wsk={o.wsk} ws={{ dir: o.dir, ws: o.ws }} live={live} shown={live} />;
  return <TerminalPane sessionKey={o.key} label={o.title} onEnd={ended} focus={live && !phone} />;
}
export const Terminals = ({ project, start, end }: { project: string; start?: ReactNode; end?: ReactNode }) => (
  <Panes project={project} start={start} end={end} body={(o, live) => <Fill o={o} live={live} />} />
);
/** What the page is called: a browser is not a terminal. */
export const useOpenName = () => {
  const kind = useOnScreen(useNarrow())?.kind;
  return kind === "browser" ? "Browser" : kind === "editor" ? "Editor" : "Terminal";
};

let shownUrl = "";
export function Look() {
  const look = useSimple((s) => s.look),
    i = useView((s) => (look?.item ? s.items.find((x) => x.key === look.item) : undefined)),
    d = useDetail(look && i ? i : null),
    close = () => setSimple({ look: null });
  if (!look) return <Push onBack={close} edge />; // closed: it slides out with what it showed
  // Its own address, set before the pane reads it.
  const k = "simple:look:" + (look.item ?? look.dir);
  if (shownUrl !== k + look.url) (keepUrl(k, look.url), (shownUrl = k + look.url));
  return (
    <Push onBack={close} edge>
      <div className="chrome flex h-14 flex-none items-center gap-1 px-2">
        <IconButton icon="chev" label="Back" className="[&_svg]:rotate-90" onClick={close} />
        <h2 className="min-w-0 flex-1 truncate text-[17px] font-semibold">{i?.title ?? "Browser"}</h2>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <BrowserPane key={k} wsk={k} deliver={deliverTo(look.item)} />
      </div>
      {i && (
        <div className="flex-none border-t border-border px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 text-[16px]">
          {askOf(i) || getSimple().pending[i.key] ? (
            <Answers i={i} d={d} wide onRevise={close} />
          ) : (
            <p role="status" className={cn(small, "flex min-h-11 items-center gap-2")}>
              <span className="min-w-0 flex-1 truncate">{i.line}</span>
              <Button className="h-11" onClick={close}>
                Close
              </Button>
            </p>
          )}
        </div>
      )}
    </Push>
  );
}
