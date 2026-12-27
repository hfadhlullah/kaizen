// What a pasted or dropped image becomes in a terminal: the saved file's path, typed in, which
// is how Claude Code and Codex take an image. Kept apart from term.ts so it is testable.
export const imageFiles = <F extends { type: string }>(files: ArrayLike<F> | null | undefined): F[] =>
  [...(files ?? [])].filter((f) => f.type.startsWith("image/"));

// OSC 52, "put this on the clipboard": how a program on another computer (over ssh) copies. The text,
// or null for anything else. A "?" asks to read the clipboard, which no program here may do.
export function osc52Text(data: string): string | null {
  const b64 = data.slice(data.indexOf(";") + 1);
  if (!data.includes(";") || !b64 || b64 === "?") return null;
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))) || null;
  } catch {
    return null;
  }
}

// Paths with spaces (C:\Users\Jane Doe\...) are quoted; empty ones, from a refused upload, dropped.
export function pathsText(paths: string[]): string {
  const ok = paths.filter(Boolean).map((p) => (/\s/.test(p) ? `"${p}"` : p));
  return ok.length ? ok.join(" ") + " " : "";
}
