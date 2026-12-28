// One open task: fetch and poll it, and every action the page can take. Both hold the exact request logic of
// the old task page (revision and operationId on every /task call, stale-answer guards, the draft's stable
// operation id), so another page showing the same decision calls the same code.
import { useEffect } from "react";
import { getTask, taskRequest, host, getStore, setStore, toastUndo } from "@lib/core";
import { getRoute } from "@lib/router";
import { getServer, onState, setTasks } from "@lib/server";
import { taskHref, type TaskView } from "./tasks.ts";
import { refreshTasks } from "./use-tasks.ts";

const operationId = () => crypto.randomUUID();
export const readDraft = (key: string) => {
  try {
    return sessionStorage.getItem("kz-task:" + key) || "";
  } catch {
    return "";
  }
};
export const saveDraft = (key: string, text: string) => {
  try {
    sessionStorage.setItem("kz-task:" + key, text);
  } catch {}
};
export function navigateTask(t: Pick<TaskView, "id" | "dir">, replace = false) {
  (replace ? history.replaceState : history.pushState).call(history, null, "", taskHref(t));
  host.go("task");
}
// A saved line of the inbox becomes a task of its own; the server finds it by its words, not its place.
const keep = async (t: TaskView): Promise<TaskView | undefined> => {
  if (!t.legacy) return t;
  const r = await taskRequest({ op: "adopt", dir: t.dir, legacy: t.legacy, operationId: operationId() });
  return r.ok ? r.task : undefined;
};
export async function openTaskRecord(t: TaskView) {
  // A run from before Tasks opens as the run it is. Making a task of it would reopen finished work.
  if (t.legacy?.kind === "run") {
    const at = { dir: t.dir, id: t.legacy.id, text: t.title };
    if (!host.open.card(at))
      location.href = `/?view=run&dir=${encodeURIComponent(t.dir)}&id=${encodeURIComponent(t.legacy.id ?? "")}`;
    return;
  }
  const task = await keep(t);
  if (task) navigateTask(task);
}
// Work that was finished some other way: done without a run. The list's rows call this; Undo opens it again.
export const canMarkDone = (t: TaskView) => t.legacy?.kind === "inbox" || !!t.actions?.done;
const setDone = async (t: TaskView, op: "done" | "reopen") => {
  const r = await taskRequest({ op, id: t.id, dir: t.dir, revision: t.revision, operationId: operationId() });
  await refreshTasks();
  return r.ok ? r.task : undefined;
};
export async function markDone(t: TaskView) {
  const task = await keep(t),
    done = task && (await setDone(task, "done"));
  if (done) toastUndo("Marked done", () => void setDone(done, "reopen"));
}
export const reopenTask = (t: TaskView) => setDone(t, "reopen");
// The page the address names. A different task starts empty; the same one keeps what it shows while it reloads.
export function showTask() {
  const p = new URLSearchParams(location.search),
    id = p.get("task") || "",
    dir = p.get("dir") || "";
  const s = getStore();
  if (id !== s.taskId || dir !== s.taskDir)
    setStore({
      taskId: id,
      taskDir: dir,
      page: null,
      pageError: "",
      pending: false,
      receipt: "",
      draft: readDraft(id),
    });
}

let generation = 0;
export async function refreshTask() {
  const { taskId: id, taskDir: dir } = getStore();
  if (!id) return;
  const gen = ++generation;
  try {
    const { ok, body: next } = await getTask(id, dir);
    const now = getStore();
    if (gen !== generation || id !== now.taskId || getRoute().page !== "task") return;
    if (!ok || !next.task) {
      if (!now.page) setStore({ pageError: next.why || next.error || "Refresh or return to Tasks." });
      return;
    }
    if (now.page && next.task.revision < now.page.task.revision) return;
    setStore({ page: next, pageError: "" });
    const rest = (getServer().tasks ?? []) as TaskView[];
    setTasks([...rest.filter((t) => t.id !== next.task.id || t.dir !== next.task.dir), next.task]);
  } catch {
    if (!getStore().page) setStore({ pageError: "offline" });
  }
}
// Mounted while the task page shows: load now, then every 4 seconds and on every board state tick.
export function useTask() {
  useEffect(() => {
    void refreshTask();
    let timer: ReturnType<typeof setTimeout>;
    const poll = () => {
      void refreshTask();
      timer = setTimeout(poll, 4000);
    };
    timer = setTimeout(poll, 4000);
    const tick = () => void refreshTask();
    const off = onState(tick);
    return () => {
      generation++;
      clearTimeout(timer);
      off();
    };
  }, []);
}

const RECEIPTS: Record<string, string> = {
  stop: "Cancellation requested. Waiting for confirmation; saved files are not rolled back.",
  accept: "Result accepted. It has not been published by this action.",
  confirm: "Plan approved.",
  done: "Marked done.",
  reopen: "Opened again.",
};
// One /task operation. Never two at once; a task that changed identity under it is followed.
export async function runAction(op: string, extra: Record<string, unknown> = {}) {
  const { page, pending } = getStore();
  if (pending || !page) return;
  setStore({ pending: true });
  const request = {
    op,
    id: page.task.id,
    dir: page.task.dir,
    operationId: operationId(),
    revision: page.task.revision,
    ...extra,
  };
  const r = await taskRequest(request);
  setStore({ pending: false });
  const { taskId, taskDir, page: cur } = getStore();
  if (r.task && r.ok) {
    if (r.task.dir !== taskDir || r.task.id !== taskId) return navigateTask(r.task, true);
    if (cur) setStore({ page: { ...cur, task: r.task } });
  }
  if (r.ok) setStore({ receipt: RECEIPTS[op] ?? "Saved." });
  await refreshTask();
  if (r.conflict)
    setStore({
      receipt:
        "This task changed. Your message is still saved. Review the current result and send it again when ready.",
    });
  return r;
}
export const setDraft = (text: string) => {
  setStore({ draft: text });
  saveDraft(getStore().taskId, text);
};
// Send the composer's text. The same text for the same result and decision reuses one operation id, so a retry
// after a lost answer cannot send it twice. `selected` is the result the page shows.
export async function sendMessage(selected: string) {
  const { draft, page, pending, taskId } = getStore();
  const text = draft.trim();
  if (!text || pending || !page) return false;
  const baseResultId = selected || page.task.currentResultId || null;
  const identity = JSON.stringify([text, baseResultId, page.task.decision?.id, "auto"]);
  let saved;
  try {
    saved = JSON.parse(readDraft(taskId + ":operation"));
  } catch {}
  const messageOperation = saved?.identity === identity ? saved.id : operationId();
  saveDraft(taskId + ":operation", JSON.stringify({ identity, id: messageOperation }));
  const r = await runAction("message", {
    operationId: messageOperation,
    text,
    intent: "auto",
    baseResultId,
    decisionId: page.task.decision?.id,
  });
  // Typing while it was sending keeps what was typed.
  if (r?.ok && getStore().draft === draft) {
    setDraft("");
    saveDraft(taskId + ":operation", "");
    setStore({ receipt: "Message received. Follow its receipt in the conversation." });
    return true;
  }
  return false;
}
