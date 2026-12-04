// The code editor: CodeMirror 6 for project files, bundled into web/dist/editor.js by `bun run build:web`. The board
// loads it (`editorLoad` in lib/run/editor-loader.ts) the first time an Editor pane shows and calls window.kzEditor.open
// (one file) or .merge (the side-by-side diff of a save that clashed with the disk). It only draws and edits: where the
// text comes from, saving and conflicts are the pane's business. Colours come from the board's tokens (--bg, --ink,
// --dim, --line, --accent), so light, dark and the other looks follow with no extra rule.
import {
  EditorView, crosshairCursor, drawSelection, dropCursor, highlightActiveLine, highlightActiveLineGutter,
  highlightSpecialChars, keymap, lineNumbers, rectangularSelection,
} from "@codemirror/view";
import { EditorState, type Extension } from "@codemirror/state";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { HighlightStyle, bracketMatching, foldGutter, foldKeymap, indentOnInput, syntaxHighlighting } from "@codemirror/language";
import { closeBrackets, closeBracketsKeymap, autocompletion, completeAnyWord, completionKeymap } from "@codemirror/autocomplete";
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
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
  ".cm-panels input, .cm-panels button": { fontFamily: "inherit", fontSize: "12px" },
  ".cm-panels input": { background: "var(--bg)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: "var(--r-xs)", padding: "2px 6px" },
  ".cm-panels button": { background: "var(--hover)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: "var(--r-xs)", backgroundImage: "none" },
  ".cm-tooltip": { background: "var(--bg)", color: "var(--ink)", border: "1px solid var(--line)", borderRadius: "var(--r-s)" },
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
  search({ top: true }),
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

const open = (el: HTMLElement, o: EditorOpen): EditorHandle => {
  let loading = false; // setText is not the person's edit
  const view = new EditorView({
    parent: el,
    state: EditorState.create({
      doc: o.text,
      extensions: [
        history(),
        keys(o.onSave),
        ...base(o.name, o.crlf),
        EditorView.contentAttributes.of({ spellcheck: "false", autocorrect: "off", autocapitalize: "off" }),
        EditorView.updateListener.of((u) => { if (u.docChanged && !loading) o.onChange(); }),
      ],
    }),
  });
  return {
    text: () => view.state.sliceDoc(),
    setText(next) {
      loading = true;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next }, selection: { anchor: Math.min(view.state.selection.main.head, next.length) } });
      loading = false;
    },
    focus: () => view.focus(),
    destroy: () => view.destroy(),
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
