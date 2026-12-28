// The code editor ships as its own script (dist/editor.js), loaded the first time an Editor pane shows. It sets
// window.kzEditor (lib/core/editor-handle.ts). Same pattern as lib/run/card-terminal.ts; a failed load can be tried again.
import type { KzEditor } from "@lib/core";
let lib: Promise<KzEditor> | null = null;
export const editorLoad = () =>
  (lib ||= new Promise<KzEditor>((ok, no) => {
    const sc = document.createElement("script");
    sc.src = "/editor.js";
    sc.onload = () => ok((window as any).kzEditor);
    sc.onerror = () => {
      lib = null;
      no(new Error("the editor could not load"));
    };
    document.head.append(sc);
  }));
