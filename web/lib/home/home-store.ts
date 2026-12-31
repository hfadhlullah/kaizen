// Home's state and requests: the chats, the open one, a reply on its way, the files waiting to go. Same routes as the old
// board/home.ts: /chats, /chat (GET one, POST streams newline-delimited JSON), /chat/delete, /chat/stop, /popup/open,
// /popup/handoff. The page (pages/home-page.tsx) only reads and calls these.
import { create } from "zustand";
import { flushSync } from "react-dom";
import { ask, host, isPhone, toast } from "@lib/core";
import {
  applyEvent,
  fits,
  lines,
  nextTurn,
  readLine,
  waiting,
  type Chat,
  type ListedChat,
  type Msg,
  type Queued,
} from "./home.ts";

type DraftModel = { agent: string; model: string };
type Home = {
  draftModels: Record<string, DraftModel | undefined>;
  chats: ListedChat[];
  cur: Chat | null; // the open chat, as /chat returns it; null is a new one
  sending: boolean; // the open chat's reply is streaming to this page (another chat's never counts)
  remoteBusy: boolean; // a turn started elsewhere (another tab, before a reload) is still running
  side: boolean; // the chat list beside the conversation
  files: File[];
  here: string | null; // the project a new chat starts in: the board's, unless it shows every project or none
  tick: number; // bumped to draw the open chat again after a change made in place
  focusAsk: number; // bumped to ask the message box for focus (a new chat)
  suggest: { text: string } | null; // a suggestion pressed: the box takes it (composer clears it)
  back: { text: string } | null; // a waiting message taken back to edit: the box puts it before what is typed
  simple: boolean; // the Simple view's chat: a normal change is done at once instead of asking which way
};
// The chat list: open or closed, kept per browser. A phone opens it as a drawer, closed at first.
const sideAtStart = () => {
  try {
    return !isPhone() && localStorage.getItem("kz-hist") !== "0";
  } catch {
    return !isPhone();
  }
};
export const useHome = create<Home>()(() => ({
  draftModels: {},
  chats: [],
  cur: null,
  sending: false,
  remoteBusy: false,
  side: false, // set when Home first opens (sideAtStart): tests load this module with no window
  files: [],
  here: null,
  tick: 0,
  focusAsk: 0,
  suggest: null,
  back: null,
  simple: false,
}));
export const getHome = useHome.getState;
export const setHome = useHome.setState;
const touch = () => setHome((s) => ({ tick: s.tick + 1 }));
const DK = "kz-d:";
let poll: ReturnType<typeof setTimeout> | undefined;
// The chats whose reply streams to this page. Each goes on while another one is open, and is the same object when you return.
const streams = new Set<Chat>();
export const anySending = () => streams.size > 0;
const sync = () => {
  const { cur, sending } = getHome(),
    now = !!cur && streams.has(cur);
  if (sending !== now) setHome({ sending: now });
};
useHome.subscribe((s, p) => s.cur !== p.cur && sync());

const remember = (id: string | null) => {
  try {
    id ? sessionStorage.setItem("kz-chat", id) : sessionStorage.removeItem("kz-chat");
  } catch {}
};
const json = (u: string, b: object) =>
  fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
// Sending while a model choice is saving waits for that write before starting the turn.
const modelWrites = new Map<string, Promise<string | null>>();
export function saveChatModel(id: string, model: string) {
  const write = json("/chat/model", { id, model })
    .then(async (r) => (r.ok ? null : (await r.json()).error || "Could not change the chat model"))
    .catch(() => "Could not change the chat model");
  modelWrites.set(id, write);
  void write.then(() => {
    if (modelWrites.get(id) === write) modelWrites.delete(id);
  });
  return write;
}
export const setDraftModel = (project: string, choice?: DraftModel) =>
  setHome((s) => ({ draftModels: { ...s.draftModels, [project]: choice } }));

// The project a new chat starts in: the board's, unless it shows every project or none.
export const hereNow = () => {
  const d = host.scopeDir();
  return d && host.projects().some((p) => p.dir === d) ? d : null;
};
export const syncHere = () => {
  const here = hereNow();
  if (here !== getHome().here) setHome({ here });
};
// The board follows the chat into its project.
const follow = (d: string | null | undefined) => d && d !== host.currentDir() && void host.pickProject(d);

export function setSide(on: boolean) {
  setHome({ side: on });
  if (!isPhone())
    try {
      localStorage.setItem("kz-hist", on ? "1" : "0");
    } catch {}
}
export async function refreshChats() {
  try {
    setHome({ chats: (await (await fetch("/chats")).json()).chats || [] });
  } catch {
    setHome({ chats: [] });
  }
}
// fn as a view transition where the browser has them and motion is on; resolves once the DOM is updated.
const vt = (fn: () => void): Promise<void> =>
  host.motion() && document.startViewTransition
    ? document.startViewTransition(() => flushSync(fn)).updateCallbackDone
    : (fn(), Promise.resolve());

export function newChat() {
  const s = getHome();
  clearTimeout(poll);
  dropShow();
  remember(null);
  void vt(() =>
    setHome({ cur: null, files: [], remoteBusy: false, side: isPhone() ? false : s.side, here: hereNow() }),
  ).then(() => setHome((s) => ({ focusAsk: s.focusAsk + 1 })));
}
let asked = 0; // the newest chat asked for: a slower read of another one must not take its place
/** Another place is being opened: a chat still loading must not appear in it. */
export const dropShow = () => void asked++;
export async function show(id: string) {
  const again = getHome().cur?.id === id, // the open chat read again, not another one opened
    n = again ? asked : ++asked;
  const mine = [...streams].find((x) => x.id === id);
  if (mine) {
    clearTimeout(poll);
    remember(id);
    setHome((s) => ({ cur: mine, remoteBusy: false, files: s.cur === mine ? s.files : [], tick: s.tick + 1 }));
    return follow(mine.project);
  }
  const c: Chat & { error?: string } = await (await fetch("/chat?id=" + encodeURIComponent(id))).json();
  if (again ? getHome().cur?.id !== id : n !== asked) return;
  if (c.error) return toast(c.error);
  const was = getHome();
  // The list's busy dot is from the last /chats: a turn that ended since redraws it.
  const chats = was.chats.map((x) => (x.id === c.id ? { ...x, busy: !!c.busy } : x));
  if (was.cur?.id === c.id) c.queue = waiting(was.cur, c.queue);
  remember(c.id);
  setHome({ chats, cur: c, remoteBusy: !!c.busy, files: was.cur?.id === c.id ? was.files : [], tick: was.tick + 1 });
  follow(c.project);
  // A turn started from another tab, or before a reload, is still running: follow it until it saves.
  clearTimeout(poll);
  if (c.busy && !getHome().sending) poll = setTimeout(() => getHome().cur?.id === id && void show(id), 2000);
}
export async function deleteChat(id: string, title: string) {
  if (!(await ask({ title: "Delete this chat?", description: title, confirmLabel: "Delete", danger: true }))) return;
  const r = await json("/chat/delete", { id });
  if (!r.ok) return toast((await r.json()).error);
  if (getHome().cur?.id === id) (setHome({ cur: null, remoteBusy: false }), remember(null));
  await refreshChats();
}
export const stop = () => void json("/chat/stop", { id: getHome().cur?.id });
export const popOut = () =>
  json("/popup/open", { id: getHome().cur?.id })
    .then((r) => r.ok || toast("Could not open the popup"))
    .catch(() => toast("Could not open the popup"));
export function addFiles(list: File[]) {
  const files = [...getHome().files];
  for (const f of list) {
    if (!fits(files, f)) {
      toast("Up to 5 files, 10 MB each and 20 MB total");
      break;
    }
    files.push(f);
  }
  setHome({ files });
}
export const removeFile = (i: number) => setHome((s) => ({ files: s.files.filter((_, n) => n !== i) }));

const post = (cur: Chat, text: string, files: File[], extra: Record<string, unknown>) => {
  if (!files.length) return json("/chat", { id: cur.id, text, project: cur.project, ...extra });
  const form = new FormData();
  form.set("id", cur.id || "");
  form.set("text", text);
  form.set("project", cur.project || "");
  for (const [k, value] of Object.entries(extra)) form.set(k, value === true ? "1" : String(value));
  files.forEach((f) => form.append("files", f));
  return fetch("/chat", { method: "POST", body: form });
};
const isTurn = (r: Response) => !!r.headers.get("content-type")?.includes("ndjson");
const errorOf = async (r: Response) => (await r.json().catch(() => null))?.error || "Could not send";
const openNow = (id: string | null) => (id && getHome().cur?.id === id ? getHome().cur : null);

export async function send(text: string) {
  text = text.trim();
  const before = getHome().cur;
  const write = before?.id ? modelWrites.get(before.id) : undefined;
  if (write) {
    await write;
    if (getHome().cur?.id !== before?.id) return;
  }
  const s0 = getHome();
  if (!text && !s0.files.length) return;
  if (s0.cur && (s0.sending || s0.remoteBusy)) return hold(s0.cur, text, s0.files);
  const files = s0.files;
  clearTimeout(poll);
  const at = new Date().toISOString();
  const was = s0.cur ? s0.cur.id : "new";
  const fresh = !s0.cur || !s0.cur.messages.length;
  // The chat object is mutated as the reply streams in; `touch` draws it again.
  const cur: Chat = s0.cur ?? {
    id: null,
    title: text || files[0]!.name,
    project: hereNow(),
    messages: [],
  };
  const draftProject = cur.project ?? "";
  const draft = !cur.id && s0.simple ? s0.draftModels[draftProject] : undefined;
  const reply: Msg = { role: "agent", text: "", steps: [], activity: "Thinking…", at };
  const said: Msg = { role: "user", text, files: files.map((f) => ({ name: f.name })), at };
  cur.messages.push(said, reply);
  streams.add(cur);
  try {
    sessionStorage.removeItem(DK + "home:" + was);
    if (fresh) sessionStorage.setItem("kz-chat-pending", at);
  } catch {}
  // The first message: the box glides from the middle to the bottom.
  await (fresh ? vt : (f: () => void) => (f(), Promise.resolve()))(() =>
    setHome({ cur, files: [], sending: true, tick: s0.tick + 1 }),
  );
  await stream(
    cur,
    reply,
    () =>
      post(cur, text, files, {
        queue: true,
        ...(s0.simple ? { simple: true } : {}),
        ...(draft ? { model: draft.model, modelAgent: draft.agent } : {}),
      }),
    {
      // Another window had it answering already: the board keeps the message for after that.
      kept: (queue) => {
        cur.messages = cur.messages.filter((m) => m !== said && m !== reply);
        cur.queue = queue;
      },
      refused: () => getHome().cur === cur && setHome((s) => ({ files: [...files, ...s.files] })),
    },
  );
  if (draft && cur.id && getHome().draftModels[draftProject] === draft) setDraftModel(draftProject);
}
// Reads one answer, and the turns that follow from what was written meanwhile, into the chat it belongs to.
async function stream(
  cur: Chat,
  reply: Msg | null,
  ask: () => Promise<Response>,
  on: { kept?: (q: Queued[]) => void; refused?: () => void } = {},
) {
  streams.add(cur);
  sync();
  let accepted = false;
  const fail = (error: string) => (reply ? void (reply.error = error) : void toast(error));
  try {
    const r = await ask();
    if (!r.ok) return (fail(await errorOf(r)), on.refused?.());
    accepted = true;
    if (!isTurn(r)) return void on.kept?.((await r.json()).queue ?? []);
    const rd = r.body!.getReader(),
      dec = new TextDecoder(),
      feed = lines();
    for (let x; !(x = await rd.read()).done;) {
      for (const line of feed(dec.decode(x.value, { stream: true }))) {
        const e = readLine(line);
        if (!e) continue;
        if (e.t === "next") {
          reply = nextTurn(cur, e);
          touch();
          continue;
        }
        const was = cur.id,
          got = reply ? applyEvent(cur, reply, e) : {};
        if (got.id && got.id !== was) {
          if (getHome().cur === cur) remember(got.id);
          try {
            sessionStorage.removeItem("kz-chat-pending");
          } catch {}
          // In the list from its first message, marked busy, not only once the turn ends.
          void refreshChats();
        }
        if (got.project && getHome().cur === cur) follow(got.project);
        touch();
      }
    }
  } catch {
    fail("Lost the connection; the agent keeps going and the chat saves when it finishes.");
    if (!accepted) on.refused?.();
  } finally {
    try {
      sessionStorage.removeItem("kz-chat-pending");
    } catch {}
    streams.delete(cur);
    sync();
    if (reply) delete reply.activity;
    // Another chat was opened while this one answered: it stays open.
    if (getHome().cur !== cur) touch();
    else if (accepted && cur.id) {
      try {
        await show(cur.id);
      } catch {
        setHome({ remoteBusy: false });
        touch();
      }
    } else (setHome({ remoteBusy: false }), touch());
    await refreshChats();
  }
}

// ---- messages written while the chat answers. The board keeps them, so they go even when this page is closed.
let line: Promise<unknown> = Promise.resolve(); // one after the other, so they keep their order
function hold(cur: Chat, text: string, files: File[]) {
  const q: Queued = {
    id: crypto.randomUUID(),
    text,
    at: new Date().toISOString(),
    files: files.map((f) => ({ name: f.name })),
    going: true,
  };
  cur.queue = [...(cur.queue ?? []), q];
  setHome((s) => ({ files: [], tick: s.tick + 1 }));
  const simple = getHome().simple;
  const drop = (c: Chat | null) => c && (c.queue = (c.queue ?? []).filter((x) => x.id !== q.id));
  const go = async () => {
    // A first message has no chat id until the board answers it.
    for (let n = 0; !cur.id && streams.has(cur) && n < 200; n++) await new Promise((ok) => setTimeout(ok, 50));
    let r: Response | null = null;
    try {
      r = await post(cur, text, files, { queue: true, ...(simple ? { simple: true } : {}) });
    } catch {}
    // The page may have read the chat again since: both copies hear of it.
    const all = new Set([cur, openNow(cur.id)]);
    all.forEach(drop);
    if (!r?.ok) {
      toast(r ? await errorOf(r) : "Could not send. Your message is back in the box.");
      if (all.has(getHome().cur)) setHome((s) => ({ back: { text }, files: [...files, ...s.files] }));
    } else if (!isTurn(r)) {
      const { queue } = await r.json();
      // The answer may have ended while this was read: then the messages are in the chat already.
      for (const c of all)
        if (c && !c.messages.some((m) => m.role === "user" && m.at === queue.at(-1)?.at)) c.queue = waiting(c, queue);
    } else {
      // That answer ended just before this arrived, so it is a turn already.
      const c = openNow(cur.id) ?? cur,
        reply: Msg = { role: "agent", text: "", steps: [], activity: "Thinking…", at: q.at };
      c.messages.push({ role: "user", text, files: q.files, at: q.at }, reply);
      const got = r;
      void stream(c, reply, async () => got);
    }
    touch();
  };
  line = line.then(go, go);
}
const queueOp = (id: string, b: object) => json("/chat/queue", { id, ...b });
/** Takes a waiting message back; `edit` puts its words in the box. */
export async function takeBack(q: Queued, edit = false) {
  const cur = getHome().cur;
  if (!cur?.id || q.going) return;
  const r = await queueOp(cur.id, { op: "remove", item: q.id }).catch(() => null);
  if (!r?.ok) return void toast(r ? await errorOf(r) : "Could not reach kaizen");
  const { queue } = await r.json(),
    c = openNow(cur.id);
  if (c) c.queue = waiting(c, queue);
  if (edit && c) setHome({ back: { text: q.text } });
  touch();
}
/** Sends what a stopped or failed answer left waiting. */
export async function sendHeld() {
  const cur = getHome().cur;
  if (!cur?.id || getHome().sending) return;
  clearTimeout(poll);
  await stream(cur, null, () => queueOp(cur.id!, { op: "send" }), { kept: (queue) => (cur.queue = queue) });
}

// Puts back the files a reply changed (POST /chat/undo): all of them, or none when one was changed again since.
export async function undoReply(undo: string) {
  const id = getHome().cur?.id;
  if (!id) return;
  const r = await json("/chat/undo", { id, undo }).catch(() => null);
  if (!r?.ok) toast((await r?.json().catch(() => null))?.error || "Could not undo that");
  await show(id);
}

// The Home view opens: every chat, and the open one kept.
let started = false;
export async function openHome() {
  if (!started) {
    started = true;
    setHome({ side: sideAtStart() });
    // A window made as narrow as a phone turns the list into a drawer over the chat: closed until asked for.
    matchMedia("(max-width:640px)").addEventListener("change", () => setHome({ side: sideAtStart() }));
  }
  syncHere();
  await refreshChats();
  const { chats } = getHome();
  let id: string | null | undefined;
  try {
    id = sessionStorage.getItem("kz-chat");
  } catch {}
  if (!id) {
    try {
      const pending = sessionStorage.getItem("kz-chat-pending");
      if (pending) id = chats.find((c) => c.updated >= pending)?.id;
    } catch {}
  }
  // A new tab has no chat of its own yet: a chat still working is the one to follow.
  if (!id) id = chats.find((c) => c.busy)?.id;
  if (id && chats.some((c) => c.id === id)) await show(id);
  else (remember(null), setHome({ cur: null }));
}
// Back from the popup (`kaizen chat`): the server brings this window back and hands over the chat the popup was on.
export async function takeHandoff() {
  const r = await fetch("/popup/handoff")
    .then((r) => r.json())
    .catch(() => null);
  if (!r?.id) return;
  await refreshChats();
  if (getHome().chats.some((c) => c.id === r.id)) await show(r.id);
}
