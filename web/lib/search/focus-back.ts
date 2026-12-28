// Where the person was typing when a dialog with no button of its own opened, and a way back: the field, and in a rich text
// box the caret too (a text field and a terminal keep their own). The answer does nothing when that place is gone or hidden.
export function focusKeeper(doc: Document = document): () => void {
  const el = doc.activeElement as HTMLElement | null;
  if (!el || el === doc.body) return () => {};
  const sel = el.isContentEditable ? doc.getSelection() : null,
    range = sel?.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
  return () => {
    if (!el.isConnected || !el.checkVisibility()) return;
    el.focus({ preventScroll: true });
    if (!range?.startContainer.isConnected) return;
    const s = doc.getSelection();
    s?.removeAllRanges();
    s?.addRange(range);
  };
}
