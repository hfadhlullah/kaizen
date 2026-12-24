// xterm.js ships as its own script (dist/term.js, web/term/term.ts), which sets window.kzTerm once it loads: mount a terminal
// on /pty in `el` and get back the function that unmounts it, plus two calls to every terminal mounted now (before term.js
// loads there are none, so asking is harmless). The board calls these when the look or the font size changes.
// Dictation, handed in by the page (lib/dictation termMic): term.js is its own bundle and must share the page's one session.
export type TermMic = {
  ok(): boolean;
  press(id: string, el: HTMLElement, box: HTMLTextAreaElement, into?: HTMLInputElement): void;
  watch(id: string, cb: (s: { loading: boolean; pct: number | null; on: boolean; busy: boolean }) => void): () => void;
  leave(id: string): void;
};
export type KzTerm = ((el: HTMLElement, key: string, onEnd?: () => void, mic?: TermMic) => () => void) & {
  retheme(): void; // the board's light/dark or colour changed
  font(n: number): void; // the font size was set
};
export const termNow = () => (globalThis as { kzTerm?: KzTerm }).kzTerm;
