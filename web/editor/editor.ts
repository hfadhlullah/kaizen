// The code editor: CodeMirror 6 for project files, bundled into web/dist/editor.js by `bun run build:web`. The board
// loads it (`editorLoad` in lib/run/editor-loader.ts) the first time an Editor pane shows and calls window.kzEditor.open
// (one file) or .merge (the side-by-side diff of a save that clashed with the disk). It only draws and edits: where the
// text comes from, saving and conflicts are the pane's business. Colours come from the board's tokens (--bg, --ink,
// --dim, --line, --accent), so light, dark and the other looks follow with no extra rule.
import {
  EditorView, crosshairCursor, drawSelection, dropCursor, highlightActiveLine, highlightActiveLineGutter,
  highlightSpecialChars, keymap, lineNumbers, rectangularSelection,
} from "@codemirror/view";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import { cursorCharLeft, cursorCharRight, cursorLineDown, cursorLineUp, defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { HighlightStyle, bracketMatching, foldGutter, foldKeymap, indentOnInput, syntaxHighlighting } from "@codemirror/language";
import { closeBrackets, closeBracketsKeymap, autocompletion, completeAnyWord, completionKeymap } from "@codemirror/autocomplete";
import { highlightSelectionMatches, openSearchPanel, search, searchKeymap } from "@codemirror/search";
import { MergeView } from "@codemirror/merge";
import { tags as t } from "@lezer/highlight";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import { yaml } from "@codemirror/lang-yaml";
import { isCrlf, langOf, type Lang } from "../lib/editor/editor-rules.ts";
import type { EditorHandle, EditorOpen, KzEditor, MergeHandle, MergeOpen } from "../lib/core/editor-handle.ts";
import { lspFor } from "./lsp.ts";
import { findPanel } from "./find-panel.ts";
import { Vim, getCM, vim } from "@replit/codemirror-vim";
import { showMinimap } from "@replit/codemirror-minimap";

const LANG: Record<Lang, () => Extension> = {
  js: () => javascript(),
  jsx: () => javascript({ jsx: true }),
  ts: () => javascript({ typescript: true }),
  tsx: () => javascript({ typescript: true, jsx: true }),
  json: () => json(),
  css: () => css(),
  html: () => html(),
  md: () => markdown(),
  py: () => python(),
  yaml: () => yaml(),
};
const language = (name: string): Extension => {
  const l = langOf(name);
  return l ? LANG[l]() : [];
};

// Syntax colours: a hue mixed with the board's ink, so each is readable on both the light and the dark page.
const hue = (c: string, share = 72) => `color-mix(in srgb, ${c} ${share}%, var(--ink))`;
const look = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.modifier, t.controlKeyword], color: hue("#8b5cf6") },
  { tag: [t.string, t.special(t.string), t.regexp], color: hue("#15803d") },
  { tag: [t.number, t.bool, t.null, t.atom], color: hue("#c2410c") },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: "var(--dim)", fontStyle: "italic" },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.labelName], color: hue("#2563eb") },
  { tag: [t.typeName, t.className, t.namespace], color: hue("#0e7490") },
  { tag: [t.propertyName, t.attributeName], color: hue("#b45309", 60) },
  { tag: [t.tagName, t.heading], color: hue("#dc2626", 65) },
  { tag: [t.definition(t.variableName), t.self], color: "var(--ink)" },
  { tag: [t.operator, t.punctuation, t.bracket, t.separator], color: "var(--dim)" },
  { tag: [t.link, t.url], color: "var(--accent)", textDecoration: "underline" },
  { tag: t.strong, fontWeight: "600" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.invalid, color: "var(--danger)" },
]);

const theme = EditorView.theme({
  "&": { height: "100%", color: "var(--ink)", background: "var(--bg)", fontSize: "13px" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "var(--mono)", lineHeight: "1.6", overflow: "auto" },
  ".cm-content": { caretColor: "var(--accent)", padding: "6px 0" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--accent)", borderLeftWidth: "2px" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": { background: "color-mix(in srgb, var(--accent) 26%, transparent)" },
  ".cm-gutters": { background: "var(--bg)", color: "var(--dim)", border: "none", borderRight: "1px solid var(--line)" },
  ".cm-activeLine": { background: "color-mix(in srgb, var(--ink) 5%, transparent)" },
  ".cm-activeLineGutter": { background: "color-mix(in srgb, var(--ink) 7%, transparent)", color: "var(--ink)" },
  ".cm-foldPlaceholder": { background: "var(--hover)", border: "1px solid var(--line)", color: "var(--dim)" },
  ".cm-matchingBracket": { background: "color-mix(in srgb, var(--accent) 22%, transparent)", outline: "none" },
  ".cm-selectionMatch": { background: "color-mix(in srgb, var(--accent) 16%, transparent)" },
  ".cm-searchMatch": { background: "color-mix(in srgb, var(--warn) 30%, transparent)", outline: "none" },
  ".cm-searchMatch.cm-searchMatch-selected": { background: "color-mix(in srgb, var(--warn) 55%, transparent)" },
  ".cm-panels": { background: "var(--bg)", color: "var(--ink)", borderColor: "var(--line)" },
  // Find and replace (find-panel.ts) floats in the top right of the file instead of pushing the text down.
  ".cm-panels.cm-panels-top": { position: "absolute", top: "6px", right: "18px", left: "auto", width: "min(400px, calc(100% - 36px))", border: "1px solid var(--line)", borderRadius: "var(--r-s)", boxShadow: "0 6px 20px rgba(0,0,0,.28)", zIndex: "20" },
  ".kz-find": { display: "flex", flexDirection: "column", gap: "6px", padding: "8px" },
  ".kz-find-row": { display: "flex", alignItems: "center", gap: "4px" },
  ".kz-find-in": { flex: "1 1 auto", minWidth: "0", height: "26px", boxSizing: "border-box", padding: "0 8px", background: "var(--bg)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: "var(--r-xs)", fontSize: "12px" },
  ".kz-find-in:focus": { outline: "none", borderColor: "var(--accent)" },
  ".kz-find-btn": { flex: "none", minWidth: "26px", height: "26px", padding: "0 6px", display: "grid", placeItems: "center", background: "transparent", color: "var(--dim)", border: "1px solid transparent", borderRadius: "var(--r-xs)", fontSize: "12px", fontFamily: "var(--mono)", cursor: "pointer", backgroundImage: "none" },
  ".kz-find-btn:hover": { background: "var(--hover)", color: "var(--ink)" },
  ".kz-find-btn.on": { color: "var(--ink)", borderColor: "var(--accent)", background: "color-mix(in srgb, var(--accent) 18%, transparent)" },
  ".kz-find-count": { flex: "none", fontSize: "11px", color: "var(--dim)", padding: "0 4px", whiteSpace: "nowrap" },
  ".kz-find-count.none": { color: "var(--danger)" },
  ".kz-find-btn.word": { textDecoration: "underline" },
  ".kz-find-btn.text": { fontFamily: "inherit", border: "1px solid var(--line)" },
  ".cm-panels input, .cm-panels button": { fontFamily: "inherit", fontSize: "12px" },
  ".cm-panels input": { background: "var(--bg)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: "var(--r-xs)", padding: "2px 6px" },
  ".cm-panels button": { background: "var(--hover)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: "var(--r-xs)", backgroundImage: "none" },
  ".cm-tooltip": { background: "var(--bg)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: "var(--r-s)" },
  // Hover and signature docs can be long (a big type): they stay inside a box that scrolls, never spill over the code.
  ".cm-tooltip-hover, .cm-lsp-signature-tooltip": { maxWidth: "min(560px, 90vw)", maxHeight: "min(300px, 42vh)", overflow: "auto", padding: "6px 10px", fontSize: "12px", lineHeight: "1.5", boxSizing: "border-box" },
  ".cm-tooltip-hover pre, .cm-lsp-signature-tooltip pre": { margin: "0", whiteSpace: "pre-wrap", wordBreak: "break-word", fontFamily: "var(--mono)", fontSize: "12px" },
  ".cm-tooltip-hover p, .cm-lsp-signature-tooltip p": { margin: "4px 0" },
  ".cm-tooltip-autocomplete ul li[aria-selected]": { background: "color-mix(in srgb, var(--accent) 22%, transparent)", color: "var(--ink)" },
  // The merge view: a changed line takes the board's colours, a fold says how many lines it hides.
  ".cm-changedLine": { background: "color-mix(in srgb, var(--ok) 11%, transparent)" },
  ".cm-deletedChunk": { background: "color-mix(in srgb, var(--danger) 10%, transparent)" },
  ".cm-collapsedLines": { background: "var(--hover)", color: "var(--dim)", cursor: "pointer", padding: "2px 10px", fontSize: "12px" },
});

// What every view has, a file's or a merge side's: the look, line numbers, the usual keys, brackets, search, multiple cursors.
const base = (name: string, crlf: boolean): Extension[] => [
  theme,
  syntaxHighlighting(look),
  language(name),
  lineNumbers(),
  highlightActiveLineGutter(),
  highlightSpecialChars(),
  foldGutter(),
  drawSelection(),
  dropCursor(),
  indentOnInput(),
  bracketMatching(),
  closeBrackets(),
  highlightActiveLine(),
  highlightSelectionMatches(),
  // Alt-click (Cmd on a Mac) adds a cursor, Alt-drag a rectangular one, Mod-d the next match of the selection.
  EditorState.allowMultipleSelections.of(true),
  rectangularSelection(),
  crosshairCursor(),
  EditorState.languageData.of(() => [{ autocomplete: completeAnyWord }]),
  autocompletion({ icons: false }),
  search({ top: true, createPanel: findPanel }),
  EditorState.tabSize.of(2),
  crlf ? EditorState.lineSeparator.of("\r\n") : [],
];
const keys = (save?: () => void) =>
  keymap.of([
    ...(save ? [{ key: "Mod-s", preventDefault: true, run: () => (save(), true) }] : []),
    ...closeBracketsKeymap,
    ...completionKeymap,
    ...searchKeymap,
    ...foldKeymap,
    ...historyKeymap,
    indentWithTab,
    ...defaultKeymap,
  ]);

// Vim's `:w` saves the file of the view it was typed in.
const savers = new WeakMap<EditorView, () => void>();
Vim.defineEx("write", "w", (cm: unknown) => { const v = (cm as { cm6?: EditorView } | null)?.cm6 ?? (cm ? getCM(cm as never)?.cm6 : undefined); if (v) savers.get(v)?.(); });
const minimap = (): Extension => showMinimap.compute(["doc"], () => ({ create: () => ({ dom: document.createElement("div") }), displayText: "blocks", showOverlay: "mouse-over" }));

const open = (el: HTMLElement, o: EditorOpen): EditorHandle => {
  const vimC = new Compartment(), miniC = new Compartment();
  let loading = false; // setText is not the person's edit
  const server = o.lsp ? lspFor(o.lsp) : null;
  const view = new EditorView({
    parent: el,
    state: EditorState.create({
      doc: o.text,
      extensions: [
        vimC.of(o.vim ? vim() : []), // first, so its keys win over the usual ones
        miniC.of(o.minimap ? minimap() : []),
        history(),
        keys(o.onSave),
        ...base(o.name, o.crlf),
        server?.ext ?? [],
        EditorView.contentAttributes.of({ spellcheck: "false", autocorrect: "off", autocapitalize: "off" }),
        EditorView.updateListener.of((u) => { if (u.docChanged && !loading) o.onChange(); }),
      ],
    }),
  });
  savers.set(view, o.onSave);
  return {
    text: () => view.state.sliceDoc(),
    setText(next) {
      loading = true;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next }, selection: { anchor: Math.min(view.state.selection.main.head, next.length) } });
      loading = false;
    },
    focus: () => view.focus(),
    format: () => !!server && server.format(view),
    find() { openSearchPanel(view); }, // the bar focuses its own Find box
    setVim: (on) => view.dispatch({ effects: vimC.reconfigure(on ? vim() : []) }),
    setMinimap: (on) => view.dispatch({ effects: miniC.reconfigure(on ? minimap() : []) }),
    goto(line, col = 1) {
      const ln = view.state.doc.line(Math.min(Math.max(line, 1), view.state.doc.lines)),
        at = ln.from + Math.min(Math.max(col - 1, 0), ln.length);
      view.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: "center" }) });
      view.focus();
    },
    destroy() { view.destroy(); server?.release(); },
    lines: () => view.state.doc.lines,
    move: (d) => void { left: cursorCharLeft, right: cursorCharRight, up: cursorLineUp, down: cursorLineDown }[d](view),
    type(text) {
      // through the input handlers first, so closeBrackets pairs a typed ( as a keyboard would
      const { from, to } = view.state.selection.main,
        plain = () => view.state.update({ changes: { from, to, insert: text }, selection: { anchor: from + text.length }, userEvent: "input.type", scrollIntoView: true });
      if (!view.state.facet(EditorView.inputHandler).some((h) => h(view, from, to, text, plain))) view.dispatch(plain());
    },
    key: (name) => void view.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: name, code: name, bubbles: true, cancelable: true })),
  };
};

// "On disk" on the left, read only; "Yours" on the right, editable. Unchanged runs fold: a click on a fold opens it.
const merge = (el: HTMLElement, o: MergeOpen): MergeHandle => {
  const mv = new MergeView({
    parent: el,
    a: { doc: o.theirs, extensions: [...base(o.name, isCrlf(o.theirs)), EditorState.readOnly.of(true), EditorView.editable.of(false)] },
    b: { doc: o.mine, extensions: [history(), keys(), ...base(o.name, o.crlf)] },
    highlightChanges: true,
    gutter: true,
    collapseUnchanged: { margin: 3, minSize: 6 },
  });
  return { mine: () => mv.b.state.sliceDoc(), destroy: () => mv.destroy() };
};

const api: KzEditor = { open, merge };
(window as unknown as { kzEditor: KzEditor }).kzEditor = api;
