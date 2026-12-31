---
description: A board terminal on a phone: the key bar and message box, the keys panel and history, hold Space to move the cursor, fitting above the soft keyboard
tags: [project, web-board]
sources: [web/term/term.ts, web/term/term-touch.ts, web/term/term-touch.test.ts, web/lib/phone/space-drag.ts, web/lib/phone/swipe-key.ts, web/lib/terminal/viewport.ts, cli/term-history.ts, cli/term-history.test.ts]
updated: 2026-12-31
---
# Terminal on phone

Part of [[Web board]].

## In plain words
On a phone a terminal gets what a touch keyboard lacks. Under it sits a box to type a message to the agent, a row of keys such as Esc, the arrows and Ctrl, and a bigger panel with more keys and a history of what you sent before. Holding Space and sliding moves the cursor. A large key at the side is the microphone, or Enter if you swipe it. Hold a finger on text and drag to copy it. The page shrinks to stay above the phone's keyboard, so the terminal is never hidden behind it.

## What it does
- On a coarse pointer `web/term/term.ts` adds a bar (`.termkeys`) right after the terminal: the message box, a swipeable chip row, a Ctrl letter pad, a ⋯ menu, a keys panel and a History panel.
- The phone's own keyboard stays shut over the terminal (`inputMode = "none"`) until Raw keyboard asks for it; the message box has its own.
- A tap reaches an agent that tracks the mouse as the browser's own click. When none follows within 400 ms, `touchEnd` sends the press and release itself, and a later click is dropped, so it is never sent twice.
- Holding for 400 ms (`HOLD_MS`) selects the word under the finger; dragging takes more, the handles move either end, and a small menu has Copy and Paste (only Paste on a blank spot). A swipe still scrolls, a tap still clicks.
- `web/lib/terminal/viewport.ts` fits the app to the visible area while a terminal, the message box or the Editor has focus.

## Where it lives
- `web/term/term.ts` — the whole bar: chips, `ctrlpad`, `tmore`, the composer form, the keys grid (`termgrid`), History, the dock, the big mic / Enter key (`.micbig`).
- `web/term/term-touch.ts` — `touchSelect`: the hold, drag, handles (`.termgrip`) and menu (`.termsel`); `wordAt`, `reach`, `spanOf` are the tested maths; `copyText` and `lastCopied`.
- `web/lib/phone/space-drag.ts` — the hold-and-slide maths: a 6 px dead zone (`DEAD`), then one step per 14 px across (`STEP_X`) and per 28 px up or down (`STEP_Y`); `bindSpaceDrag(el, {onStep, onTap})` uses pointer capture; a tap calls `onTap`, a slide never types. Tested beside it.
- `web/lib/phone/swipe-key.ts` — `bindSwipeKey`: a key with two faces, swiped sideways (at least `FLIP`, 22 px) to change which one a tap presses. Tested beside it.
- `web/lib/terminal/viewport.ts` — `keyboardViewport` (pure, tested) and `trackTerminalViewport`.
- `cli/term-history.ts` — `shellHistory`: reads saved history of bash, zsh, fish and PowerShell without starting a shell or running its startup files; the configured shell's file is preferred; at most 500 distinct commands. Tested in `cli/term-history.test.ts`.
- `web/ui/legacy/board.css` — the bar's styling (`.termkeys …`).
- Route: `POST /pty/history` in `cli/web.ts` (`strict()`, a known terminal key).

### The bar
- Chip row: 1 2 3, Esc, ^C, the arrows, ↵, ⇧⇥, Ctrl, Alt, ⋯. Keys fire on click, not pointerdown, so a swipe of the row presses nothing; pointerdown is prevented so a tap never moves focus or closes the keyboard. Ctrl opens an a–z pad; Alt is sticky for the next key; ⋯ holds Search, Paste, Attach file and the like.
- Message box (placeholder "Paste text here..."): the phone's Enter submits it; the text is typed, then Enter follows a moment later, so a TUI does not take it as a paste. Beside it: a `␣` key shown only while the box has focus (`.cspace`), a paperclip (Attach a file: any file, saved on the board's computer by `POST /term-file`, its path typed in), and Raw keyboard, which focuses xterm directly.
- Keys panel: opening it dismisses the native keyboard and replaces the chip row with grouped shortcuts, including F1–F12 and a full-width Space; the footer has Keyboard and History tabs. Focusing the message box closes it.
- History: the last 100 distinct messages sent from this browser (localStorage `kz-term-history`) merged with the shell history from the board's computer; a filter box searches both. Picking an entry fills the message box without sending.

### Select, copy, paste
- xterm selects with a mouse only, so the range is kept here and drawn with `term.select`. It works in an agent that tracks the mouse too.
- xterm drops the selection each time a program turns mouse tracking on again, which agents may do with every redraw: it is put back. Typing, a resize or a change of screen ends it.
- Copy gives the text as it was when picked, not what the agent has drawn there since.
- Held at the top or bottom edge, a drag scrolls on through the scrollback. In an agent that draws its own full screen only what is on screen can be selected.
- Without a readable clipboard (refused, or a page over plain http) Copy uses `execCommand`, and Paste types what was last copied from a terminal on this page, or says to hold the message box and paste there.

### Hold Space and slide
- A web page cannot read the phone keyboard's own Space-trackpad gesture, and the board hides that keyboard over xterm, so the gesture lives on keys the board draws.
- The keys panel's Space: a tap sends a space, a slide sends arrow sequences (honouring application cursor mode), so the agent's or shell's input cursor moves.
- The composer's `␣`: moves the message box's caret and types a space with `setRangeText`.

### The big mic / Enter key
- `.micbig` sits over the message row and the shortcut row. A tap dictates into the message box; swiped sideways it becomes Enter instead (submits the message box). The choice is kept per device in localStorage `kz-big-key`. See [[Web board/Dictation]].

### Fitting above the keyboard
- iOS keeps the layout viewport tall when the soft keyboard covers it. `trackTerminalViewport()` sets `--term-viewport-height` and `--term-viewport-top` from `visualViewport` and adds `body.term-keyboard` while the focused element is inside `.term`, `.termkeys` or `.edpane`.
- `keyboardViewport` ignores pinch zoom (scale off 1), a difference under 100 px, and a height under 30% of the screen (`LEAST`): a far too small reading once shrank the page to its header and tabs until the phone was turned (2026-12-25).
- An iPhone can report the small height as `innerHeight` too, and then nothing seems covered. `fullHeight` compares with the page's own height and the tallest seen at this width instead (2026-12-30, reproduced with a simulated keyboard, not on a phone).
- The height is read again 100, 350 and 1000 ms (`AGAIN`) after a resize, a focus change, `pageshow` or a return to the app, because the reading can settle after the last event. Listeners are removed when the last user unmounts.
- The Home window is a fixed box of its own on a phone and takes the same height and top.

### Phone layout of the Terminal page
- One tile at a time with a row of tabs above it: see [[Web board/Terminal page]].

## How it connects
- [[Web board/Terminal screen and paste]] — the same file's desktop side: paste, pictures, search.
- [[Web board/Editor]] — its phone key row reuses `bindSpaceDrag` and `trackTerminalViewport`.
- [[Web board/Dictation]] — what the big key starts.
- [[Web board/Home, chat and phone]] — the phone's Home and setup.

## Watch out
- Commands still only in a running shell's memory are not in History; raw agent input is never recorded.
- Actual iOS keyboard behaviour needs checking on a device: the viewport rules are guesses confirmed by one report each (comments in `web/lib/terminal/viewport.ts`).
- The bar is board CSS inside a kit host: `TerminalPane` wraps the terminal in a `kz-keep` element so `.termkeys` keeps its styles ([[Web board/Kept panes]]).

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
