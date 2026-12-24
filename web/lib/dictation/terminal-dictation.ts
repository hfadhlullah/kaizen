// Ctrl+Alt+D in a focused terminal or text field, and the terminal's own mic button. xterm's hidden textarea takes pastes,
// not typed values, so a stand-in field hands what was said to that one terminal as a paste, once the live panel over it is
// done; Send then asks term.ts for Enter (kz-enter). It works only while the page has focus.
import { toast, type TermMic } from "@lib/core";
import { IDLE, useMic } from "./dictation-store.ts";
import { endDictation, hasMic, listeningFor, stopDictation, toggleMic, type Field } from "./engine.ts";

const HOT = "terminal";
const enter = (box: HTMLTextAreaElement) => () => void box.dispatchEvent(new Event("kz-enter"));
function termField(box: HTMLTextAreaElement): Field {
  return {
    hold: box.closest<HTMLElement>(".term"),
    value: "",
    selectionStart: 0,
    selectionEnd: 0,
    get isConnected() {
      return box.isConnected;
    },
    focus() {},
    dispatchEvent() {
      const data = new DataTransfer();
      data.setData("text/plain", this.value);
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
    void toggleMic({ id, el, target: () => f, send: into ? () => into.form?.requestSubmit() : enter(box) });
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
      const live = useMic.getState().live;
      // Enter in the terminal being dictated into sends what was said; with nothing said yet it is the terminal's own.
      if (e.key === "Enter" && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey && !e.isComposing) {
        if (!live?.at?.contains(document.activeElement) || !document.activeElement?.matches(".xterm-helper-textarea"))
          return;
        if (!live.text && !live.now) return;
        e.preventDefault();
        e.stopPropagation();
        return endDictation("send");
      }
      if (!e.ctrlKey || !e.altKey || e.key.toLowerCase() !== "d") return;
      e.preventDefault();
      e.stopPropagation();
      // Pressed again while it listens: stop. A session that ended another way (mic refused, terminal closed) leaves nothing to stop.
      if (listeningFor(HOT) || live?.at) return stopDictation(true);
      const box = document.activeElement as HTMLTextAreaElement | null;
      if (!typed(box)) return toast("Click into a terminal or a text field first");
      if (!hasMic()) return toast("Dictation isn't available in this browser");
      const term = box.classList.contains("xterm-helper-textarea"),
        f = term ? termField(box) : box;
      void toggleMic({ id: HOT, target: () => f, send: term ? enter(box) : undefined });
    },
    true,
  );
}
