// The chat's last word: what still waits for you, each one a link to it. It goes away when nothing does.
import { Bubble } from "@base/chat.tsx";
import { needs, useKz } from "@base/data.ts";
export function Waiting({ project, onOpen }: { project: string | null; onOpen: (id: string) => void }) {
  const list = useKz((s) => s.tasks).filter((t) => needs(t) && !t.pending && (!project || t.project === project));
  if (list.length < 2) return null;
  return <Bubble from="kaizen">{list.length} things wait for you:{list.map((t) => <button key={t.id} type="button" onClick={() => onOpen(t.id)} className="block min-h-7 text-left font-medium underline decoration-muted-foreground/60 underline-offset-4 hover:decoration-foreground max-[640px]:min-h-11">{t.title}</button>)}</Bubble>;
}
