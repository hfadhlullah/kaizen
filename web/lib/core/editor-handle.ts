// The code editor ships as its own script (dist/editor.js, web/editor/editor.ts), loaded the first time an Editor pane
// shows. It sets window.kzEditor: `open` mounts a CodeMirror view in `el`, `merge` mounts the side-by-side diff.
export type LspState = "starting" | "ready" | "closed";
// A file with a language server: the engine keeps one client per `key` (server and folder, per pane), shared by its files.
export type LspOpen = {
  key: string;
  url: string; // the board's /lsp socket for this server
  rootUri: string;
  uri: string; // this file
  languageId: string;
  openUri(uri: string): Promise<boolean | void>; // go to definition into another file: open it in the pane (false: it is outside the folder); the file's view then registers
  onState(s: LspState): void;
};
export type EditorOpen = {
  text: string;
  name: string; // the file name: picks the language
  crlf: boolean; // every line break of the file is CRLF; text() hands it back the same way
  onChange(): void; // the person typed (not setText)
  onSave(): void; // Ctrl/Cmd+S
  lsp?: LspOpen;
  vim?: boolean; // vim keys on from the start
  minimap?: boolean;
};
export type EditorHandle = {
  text(): string; // the file as it would be written
  setText(text: string): void; // a different version (a reload); not the person's edit, cursor kept
  focus(): void;
  setVim(on: boolean): void;
  setMinimap(on: boolean): void;
  find(): void; // the in-file find and replace bar
  goto(line: number, col?: number): void; // put the cursor there and scroll it into the middle
  lines(): number;
  format(): boolean; // ask the language server to format the file (false when there is none or it declined)
  move(dir: "left" | "right" | "up" | "down"): void; // one cursor step, as the arrow key would (the phone key row's Space slide)
  type(text: string): void; // insert at the cursor, as typing it would (the phone key row)
  key(name: "Tab" | "Escape"): void; // press the key in the view, so vim and the indent keymap see it
  destroy(): void;
};
export type MergeOpen = { mine: string; theirs: string; name: string; crlf: boolean };
export type MergeHandle = {
  mine(): string; // the right-hand side, edited or not
  destroy(): void;
};
export type KzEditor = {
  open(el: HTMLElement, o: EditorOpen): EditorHandle;
  merge(el: HTMLElement, o: MergeOpen): MergeHandle;
};
export const editorNow = () => (globalThis as { kzEditor?: KzEditor }).kzEditor;
