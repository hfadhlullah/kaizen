// The editor's find and replace bar, drawn by us instead of CodeMirror's stock form: one row to find (the text, three
// toggles, previous and next, close), one to replace. It floats in the file's top right (styles in editor.ts) and keeps
// CodeMirror's own search state, so Ctrl+F, F3 and Shift+F3 and the highlighting all still work.
import {
  SearchQuery, closeSearchPanel, findNext, findPrevious, getSearchQuery, replaceAll, replaceNext, setSearchQuery,
} from "@codemirror/search";
import type { EditorView, Panel } from "@codemirror/view";

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = "", title = "") => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  if (title) { e.title = title; e.setAttribute("aria-label", title); }
  return e;
};

export function findPanel(view: EditorView): Panel {
  const q = getSearchQuery(view.state);
  let caseSensitive = q.caseSensitive, regexp = q.regexp, wholeWord = q.wholeWord;
  const dom = el("div", "kz-find");
  dom.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); closeSearchPanel(view); view.focus(); }
    else if (e.key === "Enter" && e.target === find) { e.preventDefault(); (e.shiftKey ? findPrevious : findNext)(view); }
    else if (e.key === "Enter" && e.target === rep) { e.preventDefault(); replaceNext(view); }
  });
  const find = el("input", "kz-find-in");
  find.value = q.search; find.placeholder = "Find"; find.setAttribute("main-field", "true"); find.setAttribute("aria-label", "Find"); find.spellcheck = false;
  const rep = el("input", "kz-find-in");
  rep.value = q.replace; rep.placeholder = "Replace"; rep.setAttribute("aria-label", "Replace with"); rep.spellcheck = false;

  const push = () => {
    const next = new SearchQuery({ search: find.value, replace: rep.value, caseSensitive, regexp, wholeWord });
    if (!next.eq(getSearchQuery(view.state))) view.dispatch({ effects: setSearchQuery.of(next) });
  };
  const toggle = (label: string, title: string, get: () => boolean, set: (v: boolean) => void, cls = "") => {
    const b = el("button", "kz-find-btn " + cls, label, title);
    b.type = "button";
    const draw = () => { b.setAttribute("aria-pressed", String(get())); b.classList.toggle("on", get()); };
    b.onclick = () => { set(!get()); draw(); push(); find.focus(); };
    draw();
    return b;
  };
  const press = (label: string, title: string, run: () => void, cls = "") => {
    const b = el("button", "kz-find-btn " + cls, label, title);
    b.type = "button";
    b.onclick = () => { push(); run(); };
    return b;
  };

  // How many matches, and which one the cursor is on: "3 of 12", "No results", "1000+" past the cap.
  const count = el("span", "kz-find-count");
  const refresh = () => {
    const query = getSearchQuery(view.state);
    if (!query.search || !query.valid) { count.textContent = ""; return; }
    const sel = view.state.selection.main, cur = query.getCursor(view.state);
    let n = 0, at = 0;
    for (let m = cur.next(); !m.done; m = cur.next()) {
      n++;
      if (!at && m.value.from >= sel.from) at = n;
      if (n >= 1000) break;
    }
    count.textContent = n === 0 ? "No results" : n >= 1000 ? "1000+" : `${at || 1} of ${n}`;
    count.classList.toggle("none", n === 0);
  };
  const row1 = el("div", "kz-find-row"), row2 = el("div", "kz-find-row");
  row1.append(
    find,
    toggle("Aa", "Match case", () => caseSensitive, (v) => (caseSensitive = v)),
    toggle(".*", "Regular expression", () => regexp, (v) => (regexp = v)),
    toggle("ab", "Whole word", () => wholeWord, (v) => (wholeWord = v), "word"),
    count,
    press("↑", "Previous (Shift+Enter)", () => findPrevious(view)),
    press("↓", "Next (Enter)", () => findNext(view)),
    press("✕", "Close (Esc)", () => (closeSearchPanel(view), view.focus())),
  );
  row2.append(rep, press("Replace", "Replace this one (Enter)", () => replaceNext(view), "text"), press("All", "Replace every match", () => replaceAll(view), "text"));
  find.oninput = push; rep.oninput = push;
  dom.append(row1, row2);
  return {
    dom,
    top: true,
    mount() { find.focus(); find.select(); refresh(); },
    update(u) {
      if (u.docChanged || u.selectionSet || u.transactions.some((t) => t.effects.some((e) => e.is(setSearchQuery)))) refresh();
      for (const t of u.transactions) for (const e of t.effects) if (e.is(setSearchQuery) && !e.value.eq(new SearchQuery({ search: find.value, replace: rep.value, caseSensitive, regexp, wholeWord }))) {
        find.value = e.value.search; rep.value = e.value.replace;
        caseSensitive = e.value.caseSensitive; regexp = e.value.regexp; wholeWord = e.value.wholeWord;
        for (const b of dom.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")) b.classList.toggle("on", (b.title === "Match case" ? caseSensitive : b.title === "Regular expression" ? regexp : wholeWord));
      }
    },
  };
}
