// An answer in the chat, taken apart for the page: what the agent said on the way, the answer itself, and the questions it ends
// with, which become buttons. Only what is surely a question is taken as one; everything else stays text.
import type { PlanQuestion } from "@lib/decision";
import { plain } from "./detail.ts";

export type Answer = {
  notes: string[]; // said between two things it did: shown under "What it did"
  text: string;
  tail: string; // the question a long answer ends with: it stays in sight when the rest is folded
  long: boolean;
  questions: PlanQuestion[];
};
const NOTE = 240; // longer than this is an answer, wherever it was said
const LONG = 520,
  LINES = 11;
const note = (s: string) => s.length <= NOTE && !/[?？]|```|^\s*(?:[-*#>|]|\d+[.)])\s/m.test(s);
const REPLY = /\b(?:reply|pick|choose|answer|tell me|let me know|balas|pilih|jawab)\b/i;

/** The questions at the end: each a line that ends with "?" over choices numbered from 1. Bullets count too, when one
 *  of the choices is marked as recommended: other lists under a question are often no choices. */
function questions(text: string): { rest: string; list: PlanQuestion[] } {
  const lines = text.split("\n"),
    list: PlanQuestion[] = [];
  let end = lines.length,
    dots = false;
  const back = (n: number) => {
    while (n > 0 && !lines[n - 1]!.trim()) n--;
    return n;
  };
  for (;;) {
    let n = back(end);
    // "Reply with 1 or 2" says what the buttons do.
    if (!list.length && n && REPLY.test(lines[n - 1]!) && !/^\s*\d+[.)]\s/.test(lines[n - 1]!)) n = back(n - 1);
    const found: { n: number; text: string }[] = [];
    for (let x; n > 0 && (x = /^\s{0,3}(?:(\d+)[.)]|[-*•])\s+(.+)$/.exec(lines[n - 1]!)); n = back(n - 1))
      found.unshift({ n: Number(x[1] ?? 0), text: x[2]!.trim() });
    const bullets = found.every((o) => !o.n);
    const q = plain(lines[n - 1] ?? "").replace(/^(?:[-*#]+|Q?\d+[.:)])\s*/, "");
    if (
      found.length < 2 ||
      found.length > 8 ||
      found.some((o, k) => (!bullets && o.n !== k + 1) || o.text.length > 160 || /[?:]\W*$/.test(o.text)) ||
      !/\?(?:\s*\([^)]*\))?$/.test(q)
    )
      break;
    list.unshift({
      q,
      multi: /multi-?select/i.test(q),
      options: found.map((o) => {
        const t = plain(o.text);
        return {
          text: t,
          rec: /\(recommended\)/i.test(t),
          label: t
            .replace(/\s*\(recommended\)/i, "")
            .split(/\s+[—–-]\s+|:\s/)[0]!
            .trim(),
        };
      }),
    });
    end = n - 1;
    dots ||= bullets;
  }
  if (dots && !list.some((q) => q.options.some((o) => o.rec))) return { rest: text.trim(), list: [] };
  return { rest: lines.slice(0, end).join("\n").trim(), list };
}

/** Some agents ask it all once more in a sentence under the choices: that sentence stays, and the choices are still buttons. */
function asked(text: string) {
  const all = questions(text),
    at = text.trimEnd().lastIndexOf("\n\n"),
    end = text.slice(at).trim();
  if (all.list.length || at < 0 || !/\?$/.test(end) || /\n/.test(end)) return all;
  const over = questions(text.slice(0, at));
  return over.list.some((q) => q.options.some((o) => o.rec))
    ? { rest: [over.rest, end].filter(Boolean).join("\n\n"), list: over.list }
    : all;
}

export function readAnswer(text: string, cuts: number[] = []): Answer {
  const at = [0, ...cuts, text.length],
    parts = at
      .slice(1)
      .map((e, k) => text.slice(at[k], e).trim())
      .filter(Boolean),
    notes = parts.filter((p, k) => k < parts.length - 1 && note(p)),
    kept = parts.filter((p, k) => k === parts.length - 1 || !note(p)).join("\n\n"),
    { rest, list } = asked(kept),
    long = rest.length > LONG || rest.split("\n").filter((l) => l.trim()).length > LINES,
    last = rest
      .split(/\n\s*\n/)
      .at(-1)!
      .trim(),
    tail = long && last !== rest && last.length <= NOTE && /\?\W*$/.test(last) ? last : "";
  return { notes, text: tail ? rest.slice(0, -last.length).trim() : rest, tail, long, questions: list };
}
/** One question whose choices say it all: a press is the answer. Others are a small form. */
export const quick = (q: PlanQuestion[]) =>
  q.length === 1 &&
  !q[0]!.multi &&
  q[0]!.options.every((o) => o.text.replace(/\s*\(recommended\)/i, "").trim() === o.label && o.label.length <= 60);

/** The answers of that form, as they were sent: each question with what was picked. Null for words of your own. */
export function picks(text: string): { q: string; a: string }[] | null {
  const all = text
    .split("\n")
    .map((l) => /^(.+\?.*?) — ("[^"]*"(?:, "[^"]*")*|none of the options)(?:; (.+))?$/.exec(l));
  return all.length && all.every(Boolean)
    ? all.map((x) => ({ q: x![1]!, a: x![2]!.replace(/"/g, "") + (x![3] ? `. ${x![3]}` : "") }))
    : null;
}

/** What the review came to, in a few words. */
export function reviewNote(findings: { done?: boolean }[], state: string): string {
  const all = findings.length,
    open = findings.filter((f) => !f.done).length;
  if (!all) return "Nothing to fix";
  if (!open) return `${all} found, ${all} fixed`;
  return state === "working" ? `${all} found, fixing` : state === "done" ? `${open} to fix` : `${open} still open`;
}
/** A finding without its file and its grade, for someone who does not read code. */
export const inWords = (text: string, max = 120) => {
  const t = plain(text)
    .replace(/^\S+:\d+[-\d,:]*\s*/, "")
    .replace(/^\[?(?:critical|high|medium|low)\]?\s*[:—-]\s*/i, "");
  return t.length > max ? t.slice(0, max).replace(/\s+\S*$/, "") + "…" : t;
};
