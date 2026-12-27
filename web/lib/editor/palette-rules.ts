// The Editor's box (Ctrl/Cmd+P, Ctrl/Cmd+Shift+P, Ctrl+G): what the typed text means, and the order of what it lists.
export type Mode = { kind: "files" | "commands" | "line" | "newfile" | "newfolder" | "rename"; text: string };
/** `>` commands, `:` a line number, `+` a new file, `++` a new folder, `=` a new name for the shown file; anything else a file name. */
export function parseQuery(q: string): Mode {
  if (q.startsWith("++")) return { kind: "newfolder", text: q.slice(2).trim() };
  if (q.startsWith("+")) return { kind: "newfile", text: q.slice(1).trim() };
  if (q.startsWith("=")) return { kind: "rename", text: q.slice(1).trim() };
  if (q.startsWith(">")) return { kind: "commands", text: q.slice(1).trim() };
  if (q.startsWith(":")) return { kind: "line", text: q.slice(1).trim() };
  return { kind: "files", text: q.trim() };
}
export type Cmd = { id: string; title: string; hint?: string; when?: boolean; run: () => void };
/** The commands whose title holds every typed word (case blind), those that cannot run now left out. */
export function filterCommands(all: Cmd[], text: string): Cmd[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return all.filter((c) => c.when !== false && words.every((w) => c.title.toLowerCase().includes(w)));
}
/** The line a ":42" asks for, clamped to the file; null when it is not a number. */
export function lineOf(text: string, lines: number): number | null {
  if (!/^\d+$/.test(text)) return null;
  return Math.min(Math.max(Number(text), 1), Math.max(lines, 1));
}
/** With nothing typed: the files open now, the shown one last (it is where you already are), the others as they were used. */
export const recentPaths = (open: string[], active: string | null) => [
  ...open.filter((p) => p !== active).reverse(),
  ...(active ? [active] : []),
];
