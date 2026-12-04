// The code editor ships as its own script (dist/editor.js, web/editor/editor.ts), loaded the first time an Editor pane
// shows. It sets window.kzEditor: `open` mounts a CodeMirror view in `el`, `merge` mounts the side-by-side diff.
export type EditorOpen = {
  text: string;
  name: string; // the file name: picks the language
  crlf: boolean; // every line break of the file is CRLF; text() hands it back the same way
  onChange(): void; // the person typed (not setText)
  onSave(): void; // Ctrl/Cmd+S
};
export type EditorHandle = {
  text(): string; // the file as it would be written
  setText(text: string): void; // a different version (a reload); not the person's edit, cursor kept
  focus(): void;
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
