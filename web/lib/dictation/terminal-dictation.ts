// Ctrl+Alt+D in a focused terminal or text field, and the terminal's own mic button. xterm's hidden textarea takes pastes, not typed values, so a stand-in field hands each
// chunk to that one terminal as a paste; the session runs as for any field. It works only while the page has focus.
import { toast, type TermMic } from "@lib/core";
import { IDLE, useMic } from "./dictation-store.ts";
import { hasMic, listeningFor, stopDictation, toggleMic, type Field } from "./engine.ts";

const HOT = "terminal";
function termField(box: HTMLTextAreaElement): Field {
  let first = true;
  return {
    value: "",
    selectionStart: 0,
    selectionEnd: 0,
    get isConnected() {
      return box.isConnected;
    },
    focus() {},
    onStart() {
      toast("Listening. Ctrl+Alt+D to stop");
    },
    dispatchEvent() {
      const data = new DataTransfer();
      data.setData("text/plain", (first ? "" : " ") + this.value);
      first = false;
      this.value = "";
      box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
      return true;
    },
  };
}
// What term.js draws its mic button from. `into` is the phone's message box; without it the words are pasted into the terminal.
export const termMic: TermMic = {
  ok: hasMic,
  press(id, el, box, into) {
    const f = into ?? termField(box);
    void toggleMic({ id, el, target: () => f });
  },
  watch(id, cb) {
    const say = () => cb(useMic.getState().st[id] ?? IDLE);
    say();
    return useMic.subscribe(say);
  },
  leave: (id) => listeningFor(id) && stopDictation(true),
};
// A field that takes sentences: not a password, a number or a tick box.
const typed = (el: Element | null): el is HTMLTextAreaElement | HTMLInputElement =>
  (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && /^(text|search)$/.test(el.type))) &&
  !el.readOnly &&
  !el.disabled;
let started = false;
export function startTerminalDictation() {
  if (started) return;
  started = true;
  addEventListener(
    "keydown",
    (e) => {
      if (!e.ctrlKey || !e.altKey || e.key.toLowerCase() !== "d") return;
      e.preventDefault();
      e.stopPropagation();
      // Pressed again while it listens: stop. A session that ended another way (mic refused, terminal closed) leaves nothing to stop.
      if (listeningFor(HOT)) return stopDictation(true);
      const box = document.activeElement as HTMLTextAreaElement | null;
      if (!typed(box)) return toast("Click into a terminal or a text field first");
      if (!hasMic()) return toast("Dictation isn't available in this browser");
      const f = box.classList.contains("xterm-helper-textarea") ? termField(box) : box;
      void toggleMic({ id: HOT, target: () => f });
    },
    true,
  );
}
