// Pictures and files waiting in a message box: pasted, dropped or picked, shown as chips until they are sent.
import { useState, type ClipboardEvent, type DragEvent } from "react";
import { IconButton } from "@components/shared";
import { pastedFiles } from "@lib/shared";

// Kept per box while the page is open, so going to another task and back does not lose them.
const kept = new Map<string, File[]>();
const NONE: File[] = [];
export function useFiles(key: string) {
  const [, draw] = useState(0),
    files = kept.get(key) ?? NONE,
    set = (next: File[], k = key) => (next.length ? kept.set(k, next) : kept.delete(k), draw((n) => n + 1));
  return {
    files,
    set,
    add: (more: File[]) => void (more.length && set([...(kept.get(key) ?? NONE), ...more])),
    remove: (n: number) => set(files.filter((_, i) => i !== n)),
  };
}
export const onPasteFiles = (add: (f: File[]) => void) => (e: ClipboardEvent) => {
  // Excel and Word put a picture beside copied text: the text is what was meant, as in a terminal.
  if (!e.clipboardData.getData("text/plain")) add(pastedFiles(e));
};
export const dropFiles = (add: (f: File[]) => void) => ({
  onDragOver: (e: DragEvent) => {
    if ([...e.dataTransfer.types].includes("Files")) e.preventDefault();
  },
  onDrop: (e: DragEvent) => {
    if (e.dataTransfer.files.length) (e.preventDefault(), add([...e.dataTransfer.files]));
  },
});
export function FileChips({ files, remove }: { files: File[]; remove: (n: number) => void }) {
  if (!files.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5 px-2 pb-1">
      {files.map((f, n) => (
        <span
          key={n}
          className="in-up flex h-8 items-center gap-1 rounded-md bg-muted pl-2.5 text-[13px] max-[640px]:h-11 max-[640px]:text-[15px]"
        >
          <span className="max-w-[180px] truncate">{f.name}</span>
          <IconButton
            size="sm"
            icon="x"
            label={`Remove ${f.name}`}
            className="max-[640px]:size-11"
            onClick={() => remove(n)}
          />
        </span>
      ))}
    </div>
  );
}
