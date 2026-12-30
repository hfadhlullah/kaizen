import { toast as sonner } from "sonner";

// One at a time, as before: a new toast takes the place of the one showing. Each gets an id of its own (and the old
// one is dismissed), because sonner keeps the old timer when a toast is replaced under the same id, so a new message
// sent while an old one was nearly done would vanish with it.
let last: string | number | undefined;
function show(message: string, options: Parameters<typeof sonner>[1]) {
  if (last !== undefined) sonner.dismiss(last);
  const id = (last = sonner(message, options));
  return () => void sonner.dismiss(id);
}
// The board's one toast, for engines and components alike. With `report`, the toast carries
// a link to a prefilled GitHub bug form (/issue) and stays long enough to click it.
export function toast(message: string, report?: Record<string, string>) {
  show(message, {
    duration: report ? 8000 : 4000,
    action: report
      ? {
          label: "Report",
          onClick: () => void window.open("/issue?" + new URLSearchParams(report), "_blank", "noopener"),
        }
      : undefined,
  });
}
// A toast with one more thing to do ("Snoozed until Sat · Undo"): pressing it runs `onUndo` and closes the toast.
// Returns what closes it early: an Undo whose time is over must not stay on the screen.
export const toastUndo = (message: string, onUndo: () => void) => toastAction(message, "Undo", onUndo);
// The same with any label ("Opened localhost:5173 · Stop server").
export function toastAction(message: string, label: string, onClick: () => void) {
  return show(message, { duration: 8000, action: { label, onClick } });
}
// A notice that stays until acted on or dismissed, beside the board's one toast rather than in its place (its own id).
export function toastNotice(
  id: string,
  message: string,
  description: string,
  action: { label: string; onClick: () => void },
  onDismiss: () => void,
) {
  sonner(message, { id, description, duration: Infinity, action, cancel: { label: "Dismiss", onClick: onDismiss } });
}
