// The in-card terminal: xterm.js on the board's /pty WebSocket. Bundled into
// web/dist/term.js by `bun run build:web`; the board loads it (`termLoad` in web/board/agent-term.ts) the first time a card's
// Terminal tab opens and calls window.kzTerm(el, key).
import { trackTerminalViewport } from "../lib/terminal/viewport.ts";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebglAddon } from "@xterm/addon-webgl";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { SearchAddon } from "@xterm/addon-search";
import { Unicode11Addon } from "@xterm/addon-unicode11";
import { fontRead, fontSet, fontStep } from "../lib/terminal/term-font.ts";
import { imageFiles, osc52Text, pathsText } from "./term-paste.ts";
import { lastCopied, touchSelect } from "./term-touch.ts";
import type { TermMic } from "../lib/core/term-handle.ts";
import { bindSpaceDrag, type CaretDir } from "../lib/phone/space-drag.ts";
import { bindSwipeKey } from "../lib/phone/swipe-key.ts";

// A new tab in a browser; the desktop app hands it to the computer's default browser.
const openLink = (url: string) => void window.open(url, "_blank", "noopener");

// Orca's defaults (its "Ghostty Default Style Dark" and "Builtin Tango Light"): a terminal's ANSI
// palette is content, not board chrome, so these hex values are the one exception to design.md's
// tokens-only rule.
const ORCA_DARK = {
  background: "#282c34",
  foreground: "#ffffff",
  cursor: "#ffffff",
  cursorAccent: "#282c34",
  selectionBackground: "#5a7898",
  selectionForeground: "#ffffff",
  black: "#1d1f21",
  red: "#cc6666",
  green: "#b5bd68",
  yellow: "#f0c674",
  blue: "#81a2be",
  magenta: "#b294bb",
  cyan: "#8abeb7",
  white: "#c5c8c6",
  brightBlack: "#666666",
  brightRed: "#d54e53",
  brightGreen: "#b9ca4a",
  brightYellow: "#e7c547",
  brightBlue: "#7aa6da",
  brightMagenta: "#c397d8",
  brightCyan: "#70c0b1",
  brightWhite: "#eaeaea",
};
const ORCA_LIGHT = {
  background: "#ffffff",
  foreground: "#2e3434",
  cursor: "#2e3434",
  cursorAccent: "#ffffff",
  selectionBackground: "#accef7",
  selectionForeground: "#2e3434",
  black: "#2e3436",
  red: "#cc0000",
  green: "#4e9a06",
  yellow: "#8e7700",
  blue: "#3465a4",
  magenta: "#75507b",
  cyan: "#05727e",
  white: "#6a6a6a",
  brightBlack: "#555753",
  brightRed: "#ef2929",
  brightGreen: "#1b7a1b",
  brightYellow: "#6d5a00",
  brightBlue: "#204a87",
  brightMagenta: "#ad7fa8",
  brightCyan: "#034b50",
  brightWhite: "#3d3d3d",
};

// The terminals mounted now, for the board's theme and font-size changes.
const live = new Set<{ retheme(): void; refont(n: number): void; seen(): boolean }>();
// Ctrl and + - 0 change the terminals' text while one shows, also with the cursor on a tab or a row of the menu: there the browser
// would zoom the page. A text box, an editor and the terminal itself (its own handler) keep their keys.
window.addEventListener(
  "keydown",
  (e: KeyboardEvent) => {
    const at = e.target as Element | null;
    if (e.defaultPrevented || at?.closest?.(".xterm,input,textarea,select,[contenteditable=true],.cm-editor")) return;
    const next = fontStep(fontRead(), e);
    if (next === null || ![...live].some((t) => t.seen())) return;
    e.preventDefault();
    fontSet(next);
  },
  true,
);
function mountTerm(el: HTMLElement, key: string, onEnd?: () => void, mic?: TermMic): () => void {
  const css = getComputedStyle(el);
  const tok = (n: string) => css.getPropertyValue(n).trim() || undefined;
  const os = matchMedia("(prefers-color-scheme: dark)");
  // The board's theme toggle, else the system's scheme.
  const dark = () => {
    const t = document.documentElement.dataset.theme;
    return t ? t === "dark" : os.matches;
  };
  // Orca's default palettes, so a terminal looks like a terminal app rather than a box on the board:
  // the pane behind it takes the same background (--term-bg), edge to edge.
  const theme = () => {
    const t = dark() ? ORCA_DARK : ORCA_LIGHT;
    document.documentElement.style.setProperty("--term-bg", t.background);
    return t;
  };
  const term = new Terminal({
    cursorBlink: true,
    cursorStyle: "block",
    // Orca's weights and line height: 500 reads as a native terminal's regular, 700 for bold.
    fontWeight: "500",
    fontWeightBold: "700",
    lineHeight: 1,
    // Nerd Font first: shell prompts print private-use glyphs that plain monospace fonts lack.
    fontFamily: `"JetBrainsMono Nerd Font",${tok("--mono")}`,
    fontSize: fontRead(),
    scrollback: 5000,
    allowProposedApi: true, // search match decorations
    theme: theme(),
    // Text a program prints in a grey made for the other theme is darkened or lightened until it can be read.
    minimumContrastRatio: 4.5,
    // A link a program prints under a label of its own (OSC 8) opens like one that is plain text. xterm's own way asks with a
    // browser box and opens an empty window first, which the desktop app refuses, so its OK did nothing. The label may say
    // anything, so pointing at it shows the real address. (http and https only: xterm passes no other scheme on.)
    linkHandler: {
      activate: (_e, url) => openLink(url),
      hover: (_e, url) => (el.title = url),
      leave: () => el.removeAttribute("title"),
    },
  });
  // The board's theme toggle, or the system's scheme when none is set: the terminal follows live.
  // getComputedStyle is live, so the same tokens read the new values.
  // An agent that asked for theme updates (mode 2031) is told too, so its own auto theme follows.
  // The dataset is the toggle's choice; unset means the system's scheme.
  const retheme = () =>
    requestAnimationFrame(() => {
      term.options.theme = theme();
      reportScheme();
    });
  os.addEventListener("change", retheme);
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.loadAddon(new WebLinksAddon((_e, url) => openLink(url)));
  const search = new SearchAddon();
  term.loadAddon(search);
  // Unicode 11 widths: emoji and CJK take two cells, as agents and tmux count them, so
  // the cursor and borders line up after them (xterm.js defaults to Unicode 6).
  term.loadAddon(new Unicode11Addon());
  term.unicode.activeVersion = "11";
  term.open(el);
  // The DOM renderer lags on a full-screen agent's constant redraws; WebGL keeps up.
  // No WebGL, or the context lost: xterm.js falls back to the DOM renderer by itself.
  try {
    const gl = new WebglAddon();
    gl.onContextLoss(() => gl.dispose());
    term.loadAddon(gl);
  } catch {
    /* DOM renderer */
  }

  // A dropped socket (network blip, sleep, a proxy hanging up) retries by itself a few
  // times, and the Reconnect button in the top-right strip retries on demand. The board
  // replays the whole session on attach, so a reopened socket starts from a reset screen.
  const WAIT = [1, 2, 4, 8, 15];
  let ws: WebSocket | undefined;
  let tries = 0;
  let retry: Timer | undefined;
  let lost = false;
  const send = (m: object) => {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
  };
  // Only to a program that asked: a plain shell would print the reply as text.
  let schemeNotify = false;
  // Output replayed on attach (the session so far) repeats old questions; answering them again
  // would type the reply into whatever runs now. Output in the first 150 ms after the socket
  // opens is taken as that replay. ponytail: a timing guess; a server-side replay marker if a
  // real query ever lands in that window (agents start slower than 150 ms).
  let replaying = false,
    attachedAt = 0;
  const scheme = () => `\x1b[?997;${dark() ? 1 : 2}n`;
  const reportScheme = () => {
    if (!schemeNotify) return;
    send({ t: "i", d: scheme() });
  };
  // OSC 10/11 "what are your colours?": an agent on an auto theme (Claude Code's default) picks
  // light or dark from the background it is told. xterm.js does not answer these itself.
  const rgb = (hex: string) => "rgb:" + [1, 3, 5].map((i) => hex.slice(i, i + 2).repeat(2)).join("/");
  for (const [n, k] of [
    [10, "foreground"],
    [11, "background"],
  ] as const)
    term.parser.registerOscHandler(n, (data) => {
      if (data !== "?") return false;
      if (!replaying) send({ t: "i", d: `\x1b]${n};${rgb((dark() ? ORCA_DARK : ORCA_LIGHT)[k])}\x1b\\` });
      return true;
    });
  // Text a program copies (Claude Code or tmux over ssh) goes to this computer's clipboard. Not from a
  // replay, and only on the page being looked at, so an old or unseen copy never replaces what is there.
  term.parser.registerOscHandler(52, (data) => {
    const text = osc52Text(data);
    if (text === null || replaying || !el.offsetWidth || !document.hasFocus()) return true;
    const no = () => note("Not copied: the browser did not allow writing the clipboard");
    if (!navigator.clipboard?.writeText) no();
    else navigator.clipboard.writeText(text).catch(no);
    return true;
  });
  // Returning false lets xterm.js handle the sequence as usual. A replayed session repeats
  // the request on attach, which also corrects a theme changed while this view was closed.
  const schemeMode = (on: boolean) => (params: (number | number[])[]) => {
    if (params.includes(2031)) {
      schemeNotify = on;
      if (on) reportScheme();
    }
    return false;
  };
  term.parser.registerCsiHandler({ prefix: "?", final: "h" }, schemeMode(true));
  term.parser.registerCsiHandler({ prefix: "?", final: "l" }, schemeMode(false));
  term.parser.registerCsiHandler({ prefix: "?", final: "n" }, (params) => {
    // A one-off "dark or light?" is answered whether or not the program subscribed (2031).
    if (params[0] === 996 && !replaying) send({ t: "i", d: scheme() });
    return false;
  });
  // Each message makes the agent repaint its whole screen, so a size already sent on this
  // socket (a few pixels of drag that move no cell) is not sent again.
  let sentOn: WebSocket | null = null,
    sentC = 0,
    sentR = 0;
  // FitAddon's fit with two fixes Orca makes: the cell is measured in device pixels over the
  // pixel ratio (the CSS cell is rounded, so the column count wobbled between N and N+1 on a
  // scaled screen), and the container's own padding is taken off (box-sizing is border-box here,
  // so its computed width includes it and the last column was cut off).
  const fitTerm = () => {
    const d = (term as any)._core?._renderService?.dimensions,
      dpr = devicePixelRatio || 1;
    const cw = d?.device?.cell?.width / dpr,
      ch = d?.device?.cell?.height / dpr;
    const p = term.element?.parentElement;
    if (!(cw > 0 && ch > 0) || !p) return fit.fit();
    const px = (st: CSSStyleDeclaration, k: string) => parseFloat(st.getPropertyValue(k)) || 0;
    const ps = getComputedStyle(p),
      es = getComputedStyle(term.element!);
    const bar = term.options.scrollback === 0 ? 0 : term.options.overviewRuler?.width || 14;
    const w =
      px(ps, "width") -
      px(ps, "padding-left") -
      px(ps, "padding-right") -
      px(es, "padding-left") -
      px(es, "padding-right") -
      bar;
    const h =
      px(ps, "height") -
      px(ps, "padding-top") -
      px(ps, "padding-bottom") -
      px(es, "padding-top") -
      px(es, "padding-bottom");
    const cols = Math.max(2, Math.floor(w / cw)),
      rows = Math.max(1, Math.floor(h / ch));
    if (cols === term.cols && rows === term.rows) return;
    (term as any)._core?._renderService?.clear();
    term.resize(cols, rows);
  };
  const size = (nudge = false) => {
    if (!el.offsetWidth) return;
    if (!ws) return connect(); // its onopen comes back here to fit and nudge
    fitTerm();
    if (!nudge && sentOn === ws && sentC === term.cols && sentR === term.rows) return;
    sentOn = ws;
    sentC = term.cols;
    sentR = term.rows;
    // The replay was drawn at whatever size the agent had before; a resize to the same size
    // sends it no signal, so a full-screen agent never repaints it. One row short, then back, does.
    if (nudge && term.rows > 5) {
      send({ t: "r", c: term.cols, r: term.rows - 1 });
      setTimeout(() => send({ t: "r", c: term.cols, r: term.rows }), 80);
    } else send({ t: "r", c: term.cols, r: term.rows });
  };
  const connect = () => {
    clearTimeout(retry);
    // A click during a retry's handshake must not leave two sockets attached.
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = null;
      ws.close();
    }
    ws = new WebSocket(
      `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/pty?key=${encodeURIComponent(key)}`,
    );
    ws.onopen = () => {
      attachedAt = performance.now();
      if (lost) {
        term.reset();
        schemeNotify = false;
      }
      lost = false;
      tries = 0;
      reBtn.hidden = true;
      size(true);
    };
    ws.onmessage = (e) => {
      if (performance.now() - attachedAt > 150) return void term.write(String(e.data));
      replaying = true;
      term.write(String(e.data), () => (replaying = false));
    };
    // The board closes with "ended" when the agent exits; anything else is the board gone.
    ws.onclose = (e) => {
      if (e.reason === "ended") {
        term.write("\r\n\x1b[2m[agent ended]\x1b[0m\r\n");
        reBtn.hidden = true;
      } else {
        if (!lost) term.write("\r\n\x1b[2m[connection to the board lost]\x1b[0m\r\n");
        lost = true;
        reBtn.hidden = false;
        if (tries < WAIT.length) retry = setTimeout(connect, WAIT[tries++] * 1000);
        else
          term.write("\r\n\x1b[2m[session ended: open a new tab, or press Reconnect if the board is back]\x1b[0m\r\n");
      }
      onEnd?.();
    };
  };
  // A terminal carries no pictures: an image is saved on the board's computer (or, in a terminal that
  // is inside ssh, on that host: the key tells the board which) and its path typed in, which is how Claude Code and Codex take one. Used by desktop paste and drop, and
  // by the phone's Paste and Pick image keys. A refused image says why instead of doing nothing.
  const note = (text: string) => {
    el.querySelector(".termnote")?.remove();
    const n = document.createElement("div");
    n.className = "termnote";
    n.setAttribute("role", "status");
    n.textContent = text;
    n.style.cssText =
      "position:absolute;right:12px;bottom:12px;z-index:5;padding:6px 10px;border-radius:6px;font:12px system-ui,sans-serif;background:#000c;color:#fff;pointer-events:none";
    (el.querySelector(".xterm") ?? el).append(n); // .xterm is position:relative
    setTimeout(() => n.remove(), 4000);
    return n;
  };
  // Over ssh the copy can take seconds: say so rather than look dead.
  const slow = async <T>(p: Promise<T>) => {
    let n: HTMLElement | undefined;
    const t = setTimeout(() => (n = note("Sending…")), 600);
    try {
      return await p;
    } finally {
      clearTimeout(t);
      n?.remove();
    }
  };
  const forKey = `?key=${encodeURIComponent(key)}`;
  const upload = async (b: Blob) => {
    const r = await slow(
      fetch(`/term-image${forKey}`, {
        method: "POST",
        headers: { "content-type": b.type || "image/png" },
        body: b,
      }).catch(() => null),
    );
    if (r?.ok) return String((await r.json()).path ?? "");
    const why = r ? String((await r.json().catch(() => ({}))).error ?? r.status) : "the board did not answer";
    note(`Image not pasted: ${why}`);
    return "";
  };
  const sendImages = async (files: Blob[]) => {
    const text = pathsText(await Promise.all(files.map(upload)));
    if (text) term.paste(text);
  };
  const sendImage = (b: Blob) => sendImages([b]);
  // Any other file (the phone's Attach key): saved on the board's computer under its own name, its path typed in.
  const uploadFile = async (f: File) => {
    const r = await slow(
      fetch(`/term-file${forKey}`, {
        method: "POST",
        headers: { "content-type": f.type || "application/octet-stream", "x-file-name": encodeURIComponent(f.name) },
        body: f,
      }).catch(() => null),
    );
    if (r?.ok) return String((await r.json()).path ?? "");
    note(
      `${f.name} not attached: ${r ? String((await r.json().catch(() => ({}))).error ?? r.status) : "the board did not answer"}`,
    );
    return "";
  };
  const sendFiles = async (files: File[]) => {
    const text = pathsText(
      await Promise.all(files.map((f) => (f.type.startsWith("image/") ? upload(f) : uploadFile(f)))),
    );
    if (text) term.paste(text);
  };
  // Ctrl+V / Cmd+V on a desktop: xterm reads only text from the clipboard, so a screenshot
  // (Windows Snipping Tool, Print Screen, macOS Cmd+Ctrl+Shift+4) pasted nothing. Capture runs
  // before xterm's own handler on its textarea. Text wins whenever there is any: Excel and Word
  // put a picture of the selection beside its text, and the text is what was meant.
  const pasteOff = new AbortController();
  // The pictures on the clipboard, when it holds no text; null when the browser will not let it be read.
  const clipImages = async (): Promise<Blob[] | null> => {
    try {
      const items = await navigator.clipboard.read();
      if (items.some((i) => i.types.includes("text/plain"))) return [];
      const pics = items.map((i) => [i, i.types.find((t) => t.startsWith("image/"))] as const).filter(([, t]) => t);
      return await Promise.all(pics.map(([i, t]) => i.getType(t!)));
    } catch {
      return null;
    }
  };
  // Ctrl+V reaches the program as a key (^V), and Claude Code then reads the clipboard of the computer it runs on. Over ssh
  // that is not this one, so a picture is sent there instead. Anything else is still ^V (vim's block select, a shell's
  // literal key): text is pasted with Ctrl+Shift+V, as in other Linux terminals. The picture comes from the browser's own
  // paste event, which needs no permission: navigator.clipboard.read() asks first, and that first paste was lost.
  let keyV: Timer | undefined;
  const ctrlV = async (pics: Blob[]) => {
    clearTimeout(keyV);
    keyV = undefined;
    const at = pics.length
      ? await fetch(`/term-host?key=${encodeURIComponent(key)}`).then(
          (r) => r.json(),
          () => null,
        )
      : null;
    if (at?.host) return sendImages(pics);
    send({ t: "i", d: "\x16" });
  };
  el.addEventListener(
    "paste",
    (e) => {
      const text = !!e.clipboardData?.getData("text/plain");
      if (keyV) {
        e.preventDefault();
        e.stopPropagation();
        return void ctrlV(text ? [] : imageFiles(e.clipboardData?.files));
      }
      if (text) return;
      const files = imageFiles(e.clipboardData?.files);
      e.preventDefault();
      e.stopPropagation();
      if (files.length) return void sendImages(files);
      // Ctrl+Shift+V pastes as plain text, so the browser leaves a picture out of the event.
      void clipImages().then((pics) => pics?.length && sendImages(pics));
    },
    { capture: true, signal: pasteOff.signal },
  );
  // Dropping image files onto the terminal does the same.
  el.addEventListener(
    "dragover",
    (e) => {
      if (![...(e.dataTransfer?.items ?? [])].some((i) => i.kind === "file")) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    },
    { signal: pasteOff.signal },
  );
  el.addEventListener(
    "drop",
    (e) => {
      const all = [...(e.dataTransfer?.files ?? [])];
      if (!all.length) return;
      e.preventDefault();
      const files = imageFiles(e.dataTransfer?.files);
      if (files.length) void sendImages(files);
      else note("Only images can be dropped here");
    },
    { signal: pasteOff.signal },
  );
  // Phone/tablet: a row of chips for the keys a soft keyboard lacks, and a message box
  // that types into the agent and presses Enter. Alt is sticky for the next key. Ctrl
  // opens its own a-z pad instead of waiting on the native keyboard, whose IME can
  // deliver the letter without the modifier. ⋯ holds Search, Paste and Raw keyboard.
  const mods = { alt: false };
  const typed = term.onData((d) => {
    if (mods.alt) d = "\x1b" + d;
    mods.alt = false;
    bar?.querySelector(".alt")?.classList.remove("on");
    send({ t: "i", d });
  });
  let bar: HTMLElement | null = null;
  // The mic: on a phone a large key right of the message box and the shortcut row, elsewhere one of the tools at the top right.
  const micId = "term:" + key;
  let micOff = () => {};
  // Dictation's Send: Enter on its own, once the agent's paste window has closed (as submitPty in cli/pty.ts).
  term.textarea?.addEventListener("kz-enter", () => setTimeout(() => send({ t: "i", d: "\r" }), 300), {
    signal: pasteOff.signal,
  });
  // `face`: where the icon is drawn, when the button has more on it (the phone's big key); `name` then says what it is called.
  const micButton = (
    size: number,
    into?: HTMLInputElement,
    b = document.createElement("button"),
    face: HTMLElement = b,
    name = (s: string) => s,
  ) => {
    const svg = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/></svg>`;
    b.type = "button";
    b.addEventListener("pointerdown", (e) => e.preventDefault()); // the cursor stays where it is
    b.addEventListener("mousedown", (e) => e.preventDefault());
    let was = "";
    micOff = mic!.watch(micId, (s) => {
      const label = s.on ? "Stop dictation" : s.loading ? "Starting dictation" : "Dictate",
        pct = s.loading && s.pct != null ? `${s.pct}%` : "";
      if (was === label + pct) return;
      was = label + pct;
      if (pct) face.textContent = pct;
      else face.innerHTML = svg;
      face.classList.toggle("on", s.on);
      face.classList.toggle("wait", s.loading);
      b.title = name(label);
      b.setAttribute("aria-label", b.title);
    });
    const press = () => {
      if (term.textarea) mic!.press(micId, b, term.textarea, into);
    };
    b.onclick = press;
    // "Hey Kaizen" (lib/dictation/wake.ts) presses it, also when the phone's big key is an Enter key.
    b.dataset.kzTalk = "terminal";
    b.addEventListener("kz-talk", press);
    return { b, press };
  };
  let stopViewport = () => {},
    fingers: ReturnType<typeof touchSelect> | null = null;
  if (matchMedia("(pointer: coarse)").matches) {
    const arrow = (c: string) => () => `\x1b${term.modes.applicationCursorKeysMode ? "O" : "["}${c}`;
    const paste = async () => {
      const items = (await navigator.clipboard?.read?.().catch(() => [])) ?? [];
      for (const it of items) {
        const type = it.types.find((t) => t.startsWith("image/"));
        if (type) return sendImage(await it.getType(type));
      }
      // Not readable (refused, or a page over plain http has no clipboard at all): what was last copied from a terminal here.
      const text = await (navigator.clipboard?.readText?.().catch(() => null) ?? null);
      if (text || (text === null && lastCopied())) term.paste(text || lastCopied());
      else if (text === null) note("The browser blocked the clipboard: hold the message box and choose Paste");
    };
    const picker = document.createElement("input");
    picker.type = "file";
    picker.multiple = true;
    picker.hidden = true;
    picker.onchange = () => {
      if (picker.files?.length) void sendFiles([...picker.files]);
      picker.value = "";
    };
    // 1-3 answer the agent's numbered prompts; the rest are the keys it asks for most.
    const keys: [string, string | (() => unknown) | "alt" | "ctrl" | "more"][] = [
      ["1", "1"],
      ["2", "2"],
      ["3", "3"],
      ["Esc", "\x1b"],
      ["^C", "\x03"],
      ["↑", arrow("A")],
      ["↓", arrow("B")],
      ["←", arrow("D")],
      ["→", arrow("C")],
      ["↵", "\r"],
      ["⇧⇥", "\x1b[Z"],
      ["Ctrl", "ctrl"],
      ["Alt", "alt"],
      ["⋯", "more"],
    ];
    bar = document.createElement("div");
    bar.className = "termkeys";
    const msg = document.createElement("input");
    // pointerdown + preventDefault: a tap must not move focus off the terminal, nor
    // close the soft keyboard while the message box is being typed in. The key itself
    // fires on click, which the browser drops when the touch becomes a swipe of the row.
    const key = (label: string, fn: () => void, focus = true) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.addEventListener("pointerdown", (e) => e.preventDefault());
      b.addEventListener("click", () => {
        fn();
        if (focus && document.activeElement !== msg) term.focus();
      });
      return b;
    };
    const chips = document.createElement("div");
    chips.className = "chips";
    const pad = document.createElement("div");
    pad.className = "ctrlpad";
    pad.hidden = true;
    // qwerty rows; the last row ends with ✕ to leave the pad
    for (const row of ["qwertyuiop", "asdfghjkl", "zxcvbnm✕"]) {
      const r = document.createElement("div");
      for (const c of row)
        r.append(
          key(c, () => {
            if (c !== "✕") send({ t: "i", d: String.fromCharCode(c.charCodeAt(0) & 31) });
            pad.hidden = true;
          }),
        );
      pad.append(r);
    }
    // The native keyboard stays shut over the terminal (inputmode none) until Raw keyboard
    // asks for it; the message box below has its own.
    const ta = term.textarea;
    if (ta) ta.inputMode = "none";
    const more = document.createElement("div");
    more.className = "tmore";
    more.hidden = true;
    more.append(
      key("Search", () => {
        more.hidden = true;
        openSearch();
      }),
      key("Paste", () => {
        more.hidden = true;
        void paste();
      }),
      key("Attach file", () => {
        more.hidden = true;
        picker.click();
      }),
    );
    for (const [label, v] of keys) {
      const b = key(label, () => {
        if (v === "alt") b.classList.toggle("on", (mods.alt = !mods.alt));
        else if (v === "ctrl") {
          pad.hidden = !pad.hidden;
          more.hidden = true;
        } else if (v === "more") {
          more.hidden = !more.hidden;
          pad.hidden = true;
        } else send({ t: "i", d: (typeof v === "function" ? v() : v) as string });
      });
      if (v === "alt") b.classList.add(v);
      chips.append(b);
    }
    // Send types the text, then Enter a beat later: sent together, a TUI agent reads the
    // pair as a paste and keeps the newline in its input instead of submitting.
    const form = document.createElement("form");
    form.className = "compose";
    msg.placeholder = "Paste text here...";
    msg.enterKeyHint = "send";
    msg.autocomplete = "off";
    msg.setAttribute("aria-label", "Message the agent");
    const rawKeyboard = document.createElement("button");
    rawKeyboard.type = "button";
    rawKeyboard.className = "rawkeyboard";
    rawKeyboard.innerHTML =
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><rect x="2" y="5" width="20" height="13" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 12h.01M10 12h.01M14 12h.01M18 12h.01M7 15h10"/></svg>';
    rawKeyboard.setAttribute("aria-label", "Type directly in terminal");
    rawKeyboard.title = "Raw keyboard";
    rawKeyboard.setAttribute("aria-pressed", "false");
    rawKeyboard.onclick = () => {
      showPanel("");
      if (!ta) return;
      const on = ta.inputMode !== "text";
      ta.inputMode = on ? "text" : "none";
      ta.blur();
      rawKeyboard.setAttribute("aria-pressed", String(on));
      if (on) term.focus();
    };
    rawKeyboard.addEventListener("pointerdown", (e) => e.preventDefault()); // keep the keyboard up
    // Attach: a paperclip beside the message box, so a file goes to the agent without opening the key panels.
    const attach = document.createElement("button");
    attach.type = "button";
    attach.className = "rawkeyboard";
    attach.innerHTML =
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9"/></svg>';
    attach.setAttribute("aria-label", "Attach a file");
    attach.title = "Attach a file";
    attach.addEventListener("pointerdown", (e) => e.preventDefault()); // keep the keyboard up
    attach.onclick = () => picker.click();
    // Space beside the message box, shown while it is being typed in: hold and slide moves its caret, a tap types a space.
    const caretSpace = key("␣", () => {}, false);
    caretSpace.className = "rawkeyboard cspace";
    caretSpace.setAttribute("aria-label", "Space: hold and slide to move the cursor");
    caretSpace.title = "Space (hold and slide to move the cursor)";
    bindSpaceDrag(caretSpace, {
      onTap: () => {
        const a = msg.selectionStart ?? msg.value.length;
        msg.setRangeText(" ", a, msg.selectionEnd ?? a, "end");
      },
      onStep: (d) => {
        const n = msg.value.length,
          at = msg.selectionEnd ?? n,
          to = d === "up" ? 0 : d === "down" ? n : Math.min(n, Math.max(0, at + (d === "right" ? 1 : -1)));
        msg.setSelectionRange(to, to);
      },
    });
    form.append(msg, caretSpace, attach, rawKeyboard);
    msg.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        form.requestSubmit();
      }
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (msg.value) {
        const text = msg.value;
        try {
          localStorage.setItem(
            "kz-term-history",
            JSON.stringify([text, ...readHistory().filter((s) => s !== text)].slice(0, 100)),
          );
        } catch {
          /* typing works without storage */
        }
        send({ t: "i", d: text });
      }
      msg.value = "";
      setTimeout(() => send({ t: "i", d: "\r" }), 60);
    });
    // The rightmost composer toggle replaces the native keyboard with a compact
    // accessory panel. History only loads the composer; it never executes a command.
    const grid = document.createElement("div");
    grid.className = "termgrid";
    grid.hidden = true;
    const press = (value: string | (() => string)) => {
      send({ t: "i", d: (mods.alt ? "\x1b" : "") + (typeof value === "function" ? value() : value) });
      mods.alt = false;
      bar?.querySelectorAll(".alt").forEach((b) => b.classList.remove("on"));
    };
    const group = (name: string) => {
      const section = document.createElement("div");
      section.className = "termkeygroup " + name;
      grid.append(section);
      return section;
    };
    const add = (parent: HTMLElement, label: string, value: string | (() => string), position?: string) => {
      const b = key(label, () => press(value));
      if (position) b.style.gridArea = position;
      parent.append(b);
      return b;
    };
    const primary = group("primary");
    add(primary, "Esc", "\x1b", "1 / 1");
    add(primary, "Tab", "\t", "1 / 2");
    add(primary, "⇧ Tab", "\x1b[Z", "1 / 3");
    primary.append(
      key("Ctrl", () => {
        pad.hidden = !pad.hidden;
      }),
    );
    add(primary, "^C", "\x03", "2 / 1");
    add(primary, "^D", "\x04", "2 / 2");
    add(primary, "^Z", "\x1a", "2 / 3");
    const alt = key("Alt", () => {
      mods.alt = !mods.alt;
      bar?.querySelectorAll(".alt").forEach((b) => b.classList.toggle("on", mods.alt));
    });
    alt.className = "alt";
    alt.style.gridArea = "2 / 4";
    primary.append(alt);
    add(primary, "↑", arrow("A"), "1 / 6");
    add(primary, "←", arrow("D"), "2 / 5");
    add(primary, "↓", arrow("B"), "2 / 6");
    add(primary, "→", arrow("C"), "2 / 7");
    const enter = add(primary, "↵", "\r", "1 / 8 / span 2 / 9");
    enter.setAttribute("aria-label", "Enter");
    enter.className = "enter";
    // A wide Space under the keys: a tap types a space; hold and slide sends arrows, so the agent's input line's cursor moves.
    const space = key("Space · hold and slide", () => {}, false);
    space.className = "space";
    space.style.gridArea = "3 / 1 / 4 / 9";
    space.setAttribute("aria-label", "Space: hold and slide to move the cursor");
    const ARROW: Record<CaretDir, string> = { up: "A", down: "B", right: "C", left: "D" };
    bindSpaceDrag(space, { onTap: () => press(" "), onStep: (d) => send({ t: "i", d: arrow(ARROW[d])() }) });
    primary.append(space);
    const navigation = group("navigation");
    for (const [label, value] of [
      ["Home", "\x1b[H"],
      ["End", "\x1b[F"],
      ["PgUp", "\x1b[5~"],
      ["PgDn", "\x1b[6~"],
      ["Ins", "\x1b[2~"],
      ["Del", "\x1b[3~"],
    ])
      add(navigation, label, value);
    navigation.append(
      key("Paste", () => {
        void paste();
      }),
      key("File", () => picker.click()),
    );
    const symbols = group("symbols");
    for (const c of "? / = : ; ! * $ % ^ < > ( ) { } [ ] | ~ - @".split(" ")) add(symbols, c, c);
    const functions = group("functions");
    for (let i = 0; i < 12; i++)
      add(functions, `F${i + 1}`, i < 4 ? `\x1bO${"PQRS"[i]}` : `\x1b[${[15, 17, 18, 19, 20, 21, 23, 24][i - 4]}~`);
    const history = document.createElement("div");
    history.className = "termhistory";
    history.hidden = true;
    const filter = document.createElement("input");
    filter.type = "search";
    filter.placeholder = "Search history";
    filter.setAttribute("aria-label", "Search terminal message history");
    const list = document.createElement("div");
    const readHistory = (): string[] => {
      try {
        const value = JSON.parse(localStorage.getItem("kz-term-history") ?? "[]");
        return Array.isArray(value) ? value.filter((s): s is string => typeof s === "string").slice(0, 100) : [];
      } catch {
        return [];
      }
    };
    let savedHistory: string[] = [];
    let historyStatus = "";
    const loadHistory = async () => {
      historyStatus = "Loading shell history…";
      drawHistory();
      try {
        const response = await fetch("/pty/history", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ key }),
        });
        if (!response.ok) throw new Error("history unavailable");
        const data = await response.json();
        savedHistory = Array.isArray(data.history)
          ? data.history.filter((s: unknown): s is string => typeof s === "string")
          : [];
        historyStatus = "";
      } catch {
        historyStatus = "Could not load shell history. Reopen History to retry.";
      }
      drawHistory();
    };
    const drawHistory = () => {
      list.replaceChildren();
      const entries = [...new Set([...readHistory(), ...savedHistory])];
      for (const text of entries.filter((s) => s.toLowerCase().includes(filter.value.toLowerCase()))) {
        const use = document.createElement("button");
        use.type = "button";
        use.textContent = text;
        use.title = "Load into message field";
        use.onclick = () => {
          msg.value = text;
          showPanel("");
          msg.focus();
        };
        list.append(use);
      }
      if (historyStatus) {
        const status = document.createElement("p");
        status.textContent = historyStatus;
        list.append(status);
      } else if (!list.childElementCount)
        list.textContent = filter.value ? "No matching commands." : "No saved shell commands or messages yet.";
    };
    filter.oninput = drawHistory;
    history.append(filter, list);
    const dock = document.createElement("nav");
    dock.className = "termdock";
    dock.hidden = true;
    dock.setAttribute("aria-label", "Terminal accessory panel");
    const icon = (paths: string) =>
      `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
    const keyboardIcon = icon(
      '<rect x="3" y="4" width="7" height="7" rx="1"/><rect x="14" y="4" width="7" height="7" rx="1"/><rect x="3" y="15" width="7" height="7" rx="1"/><rect x="14" y="15" width="7" height="7" rx="1"/>',
    );
    const historyIcon = icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>');
    const toggle = key("", () => showPanel(panel ? "" : "keys"), false);
    toggle.className = "termtoggle";
    toggle.innerHTML = keyboardIcon;
    toggle.setAttribute("aria-label", "Show keyboard and history");
    toggle.setAttribute("aria-expanded", "false");
    form.append(toggle);
    let panel = "";
    const showPanel = (next: string) => {
      panel = next;
      grid.hidden = next !== "keys";
      history.hidden = next !== "history";
      dock.hidden = !next;
      chips.hidden = !!next;
      pad.hidden = more.hidden = true;
      toggle.classList.toggle("on", !!next);
      toggle.setAttribute("aria-expanded", String(!!next));
      for (const b of dock.querySelectorAll<HTMLButtonElement>("[data-panel]")) {
        const active = b.dataset.panel === next;
        b.classList.toggle("on", active);
        b.setAttribute("aria-pressed", String(active));
      }
      if (next) {
        if (ta) ta.inputMode = "none";
        rawKeyboard.setAttribute("aria-pressed", "false");
        msg.blur();
        ta?.blur();
      }
      if (next === "history") void loadHistory();
    };
    for (const [label, name, svg] of [
      ["Keyboard", "keys", keyboardIcon],
      ["History", "history", historyIcon],
    ]) {
      const b = key("", () => showPanel(name), false);
      b.innerHTML = svg;
      b.dataset.panel = name;
      b.setAttribute("aria-label", label);
      b.title = label;
      dock.append(b);
    }
    msg.addEventListener("focus", () => {
      showPanel("");
      if (ta) ta.inputMode = "none";
      rawKeyboard.setAttribute("aria-pressed", "false");
    });
    bar.append(form, pad, more, chips, grid, history, dock, picker);
    if (mic?.ok()) {
      // Swiped sideways it is an Enter key instead (kept for every terminal on this device): it sends the message box, or
      // Enter alone when that is empty.
      const b = document.createElement("button");
      b.innerHTML = `<span></span><span>${icon('<path d="M20 5v6a3 3 0 0 1-3 3H5M9 10l-4 4 4 4"/>')}</span>`;
      const faces = [...b.children] as [HTMLElement, HTMLElement];
      let isEnter = false,
        micLabel = "Dictate";
      const name = () => (isEnter ? "Enter" : micLabel);
      const { press: talk } = micButton(28, msg, b, faces[0], (s) => ((micLabel = s), name()));
      const showKey = bindSwipeKey(b, faces, (on) => {
        try {
          localStorage.setItem("kz-big-key", on ? "enter" : "mic");
        } catch {
          /* lasts until the page reloads */
        }
        dispatchEvent(new CustomEvent("kz-big-key", { detail: on }));
      });
      const setKey = (on: boolean) => {
        isEnter = on;
        showKey(on);
        b.title = name();
        b.setAttribute("aria-label", b.title);
      };
      addEventListener("kz-big-key", (e) => setKey((e as CustomEvent<boolean>).detail), { signal: pasteOff.signal });
      let kept = "";
      try {
        kept = localStorage.getItem("kz-big-key") ?? "";
      } catch {
        /* the mic */
      }
      setKey(kept === "enter");
      b.onclick = () => (isEnter ? form.requestSubmit() : talk());
      b.classList.add("micbig");
      bar.append(b);
      bar.classList.add("hasmic");
    }
    el.after(bar);
    fingers = touchSelect(term, el, { paste: () => void paste(), note, signal: pasteOff.signal });
    stopViewport = trackTerminalViewport();
  }
  // xterm.js has no touch scrolling, so on a phone a swipe did nothing. Each line's
  // worth of swipe scrolls the buffer, or — when the agent tracks the mouse, as a
  // full-screen Claude Code does — goes to it as a wheel report.
  // ponytail: always the SGR (1006) encoding; an agent asking for X10 mouse would misread it.
  let lastY: number | null = null;
  const cellAt = (x: number, y: number) => {
    const r = (el.querySelector<HTMLElement>(".xterm-screen") ?? el).getBoundingClientRect(),
      at = (v: number, size: number, n: number) => Math.min(n, Math.max(1, Math.ceil(v / (size / n))));
    return `${at(x - r.left, r.width, term.cols)};${at(y - r.top, r.height, term.rows)}`;
  };
  // A tap reaches an agent that tracks the mouse as the click a browser makes of it. An iPhone makes none when the page
  // changes at that moment, so a tap no click follows is sent from here, and a click that comes after all is dropped.
  let tap: { x: number; y: number; t: number } | null = null,
    tapWait: ReturnType<typeof setTimeout> | undefined,
    tapSent = 0;
  const touchStart = (e: TouchEvent) => {
    lastY = e.touches.length === 1 ? e.touches[0].clientY : null;
    clearTimeout(tapWait);
    const onScreen = e.target instanceof Element && e.target.closest(".xterm");
    tap = lastY !== null && onScreen ? { x: e.touches[0].clientX, y: lastY, t: Date.now() } : null;
    fingers?.start(e, () => (tap = null));
  };
  const touchEnd = (e: TouchEvent) => {
    const a = tap,
      p = e.changedTouches[0];
    tap = null;
    if (fingers?.end(e)) return;
    if (!a || !p || Math.hypot(p.clientX - a.x, p.clientY - a.y) > 10 || Date.now() - a.t > 500) return;
    const at = cellAt(a.x, a.y);
    tapWait = setTimeout(() => {
      if (term.modes.mouseTrackingMode === "none") return;
      tapSent = Date.now();
      send({ t: "i", d: `\x1b[<0;${at}M\x1b[<0;${at}m` });
    }, 400);
  };
  const mouseCame = (e: MouseEvent) => {
    clearTimeout(tapWait);
    if (Date.now() - tapSent < 800) e.stopPropagation();
  };
  const touchMove = (e: TouchEvent) => {
    if (lastY === null || e.touches.length !== 1) return;
    if (fingers?.move(e)) return;
    const screen = el.querySelector<HTMLElement>(".xterm-screen");
    const cell = (screen?.clientHeight || el.clientHeight) / term.rows;
    const t = e.touches[0];
    const lines = Math.trunc((lastY - t.clientY) / cell);
    e.preventDefault();
    if (!lines) return;
    lastY -= lines * cell;
    if (term.modes.mouseTrackingMode === "none") return term.scrollLines(lines);
    send({ t: "i", d: `\x1b[<${lines > 0 ? 65 : 64};${cellAt(t.clientX, t.clientY)}M`.repeat(Math.abs(lines)) });
  };
  el.addEventListener("touchstart", touchStart, { passive: true });
  el.addEventListener("touchmove", touchMove, { passive: false });
  el.addEventListener("touchend", touchEnd, { passive: false });
  el.addEventListener("touchcancel", touchEnd, { passive: false });
  el.addEventListener("mousedown", mouseCame, true);
  // Top-right strip: search the output (all devices; Ctrl/Cmd+Shift+F from the terminal)
  // and, with a mouse, Paste — phones already have Paste in the key bar.
  const tools = document.createElement("div");
  tools.className = "termtools";
  const svgOf = (d: string) =>
    `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  // `icon`: a 24px icon button like every other bar button (the label is its name); without it a text button.
  const tool = (label: string, title: string, fn: () => void, icon = "") => {
    const b = document.createElement("button");
    b.type = "button";
    if (icon) {
      b.innerHTML = svgOf(icon);
      b.className = "ti";
      b.setAttribute("aria-label", title);
    } else b.textContent = label;
    b.title = title;
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", fn);
    return b;
  };
  const q = document.createElement("input");
  q.type = "search";
  q.placeholder = "Search";
  q.setAttribute("aria-label", "Search this terminal");
  const deco = {
    matchBackground: "#7a5c00",
    activeMatchBackground: "#d08000",
    matchOverviewRuler: "#d08000",
    activeMatchColorOverviewRuler: "#ff9900",
  };
  const find = (back = false) => {
    if (!q.value) return ((box.dataset.count = ""), search.clearDecorations());
    const o = { decorations: deco };
    back ? search.findPrevious(q.value, o) : search.findNext(q.value, o);
  };
  const box = document.createElement("span");
  box.className = "tsearch";
  // Which match is shown, of how many: board.css draws it after the words.
  search.onDidChangeResults((r) => {
    box.dataset.count = !q.value ? "" : r.resultCount ? `${r.resultIndex + 1} of ${r.resultCount}` : "None";
  });
  box.hidden = true;
  const closeSearch = () => {
    box.hidden = true;
    search.clearDecorations();
    term.focus();
  };
  const openSearch = () => {
    box.hidden = false;
    q.select();
    q.focus();
  };
  q.addEventListener("input", () => find());
  q.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      find(e.shiftKey);
    } else if (e.key === "Escape") {
      e.preventDefault();
      closeSearch();
    }
  });
  box.append(
    q,
    tool("↑", "Previous (Shift+Enter)", () => find(true), '<path d="M6 15l6-6 6 6"/>'),
    tool("↓", "Next (Enter)", () => find(), '<path d="M6 9l6 6 6-6"/>'),
    tool("✕", "Close (Esc)", closeSearch, '<path d="M6 6l12 12M18 6L6 18"/>'),
  );
  tools.append(
    box,
    tool(
      "⌕",
      "Search (Ctrl+Shift+F)",
      () => (box.hidden ? openSearch() : closeSearch()),
      '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    ),
  );
  // A refused read (permission, or a plain-http origin) says so on the button for a moment.
  const pasteBtn = tool(
    "Paste",
    "Paste from clipboard",
    () => {
      const no = () => {
        pasteBtn.classList.add("bad");
        pasteBtn.title = "Blocked: the browser did not allow reading the clipboard";
        setTimeout(() => {
          pasteBtn.classList.remove("bad");
          pasteBtn.title = "Paste from clipboard";
        }, 2500);
      };
      if (!navigator.clipboard?.readText) no();
      else navigator.clipboard.readText().then((t) => t && term.paste(t), no);
      term.focus();
    },
    '<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M16 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2"/>',
  );
  if (!bar) tools.append(pasteBtn);
  if (!bar && mic?.ok()) {
    const { b } = micButton(14);
    b.classList.add("ti");
    tools.append(b);
  }
  const reBtn = tool("Reconnect", "Reconnect to the board", () => {
    tries = 0;
    connect();
    term.focus();
  });
  reBtn.className = "recon";
  reBtn.hidden = true;
  tools.prepend(reBtn);
  el.append(tools);
  // A pane in a background tab has no size yet. The replay is cursor moves for the agent's real
  // width, and xterm's default 80 columns would clamp them for good, so attach once it is shown.
  size();
  // xterm keeps one custom key handler: add further shortcuts here, not in a second call.
  term.attachCustomKeyEventHandler((e) => {
    // Copy: Ctrl/Cmd+Shift+C, or Ctrl+C while text is selected, as VS Code and Windows Terminal
    // do. With nothing selected Ctrl+C stays the agent's interrupt. xterm.js sent ^C even over a
    // selection, and the desktop app has no context menu, so there was no way to copy.
    if (
      e.type === "keydown" &&
      (e.ctrlKey || e.metaKey) &&
      !e.altKey &&
      e.code === "KeyC" &&
      (e.shiftKey || term.hasSelection())
    ) {
      if (term.hasSelection()) navigator.clipboard?.writeText(term.getSelection()).catch(() => {});
      term.clearSelection();
      e.preventDefault();
      return false;
    }
    if (e.type !== "keyup" && e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && e.code === "KeyV") {
      // Not prevented: the browser's paste event follows. Should none come (an empty clipboard), the key is sent alone.
      if (e.type === "keydown" && !keyV) keyV = setTimeout(() => void ctrlV([]), 300);
      return false;
    }
    if (e.type === "keydown" && (e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "KeyF") {
      e.preventDefault();
      openSearch();
      return false;
    }
    const next = fontStep(term.options.fontSize!, e);
    if (next === null) return true;
    e.preventDefault(); // the browser would zoom the page
    if (e.type === "keydown") fontSet(next);
    return false;
  });
  const refont = (n: number) => {
    term.options.fontSize = n;
    size();
  };
  const mine = { retheme, refont, seen: () => el.offsetWidth > 0 && !el.closest("[inert]") };
  live.add(mine);
  // Fit and tell the agent in the same tick: if xterm narrowed first, the agent kept drawing at
  // the old width until the message landed, its long lines wrapped, and the frame ended up shifted
  // with junk rows. As Orca does, nothing refits while a divider or the window is still moving: the
  // pane clips or shows its background (the same colour), and one fit + one resize goes out 150 ms
  // after the size settles, on the next frame. A pane that just appeared (no size before) fits at once.
  let resizing: Timer | undefined,
    frame = 0,
    wasW = 0;
  const settle = () => {
    frame = 0;
    size();
  };
  const ro = new ResizeObserver(() => {
    clearTimeout(resizing);
    const appeared = !wasW && el.offsetWidth > 0;
    wasW = el.offsetWidth;
    if (appeared) return size();
    resizing = setTimeout(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(settle);
    }, 150);
  });
  ro.observe(el);
  term.focus();

  return () => {
    pasteOff.abort();
    micOff();
    mic?.leave(micId);
    ro.disconnect();
    clearTimeout(resizing);
    cancelAnimationFrame(frame);
    el.removeEventListener("touchstart", touchStart);
    el.removeEventListener("touchmove", touchMove);
    el.removeEventListener("touchend", touchEnd);
    el.removeEventListener("touchcancel", touchEnd);
    fingers?.stop();
    el.removeEventListener("mousedown", mouseCame, true);
    clearTimeout(tapWait);
    typed.dispose();
    stopViewport();
    bar?.remove();
    tools.remove();
    clearTimeout(retry);
    if (ws) {
      ws.onclose = null;
      ws.close();
    }
    live.delete(mine);
    os.removeEventListener("change", retheme);
    term.dispose();
  };
}

// The board's look or font size changed (lib/core/term-handle.ts): every terminal mounted takes it.
(window as any).kzTerm = Object.assign(mountTerm, {
  retheme: () => live.forEach((t) => t.retheme()),
  font: (n: number) => live.forEach((t) => t.refont(n)),
});
