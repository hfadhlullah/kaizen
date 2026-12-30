---
description: Dictation: speech to text on the board's computer or in the page, the mic in every terminal, the live panel, language and My words
tags: [project, web-board]
sources: [cli/whisper.ts, cli/whisper.test.ts, web/lib/dictation, web/components/shared/dictation-live.tsx]
updated: 2026-12-28
---
# Dictation

Part of [[Web board]].

## In plain words
You can talk instead of type. Every terminal has a microphone, the phone has a big mic key, and a keyboard shortcut starts it in any text field. What you say appears as you say it, in a panel over the terminal or across the whole phone screen, and goes in when you press Done, or Send to also press Enter. The speech is turned into text on your own computer when its helper program is installed, otherwise inside the browser. You can pick the language and give it a list of names it should spell right.

## What it does
- Where whisper.cpp's `whisper-server` is installed on the board's computer, it does the work for the page and for a phone: the audio goes to a loopback port and nowhere else. Without it, Whisper runs in the page (the model is fetched once and cached), which a phone never does.
- One session listens at a time. In a terminal and on a phone the words are shown live and reach the field only at the end; other desktop fields are written as the words come.

## Where it lives
- `cli/whisper.ts` — the engine on this computer: `findServer` (PATH, then Homebrew's folders), `MODELS` (tiny, base, small, large-v3-turbo; each pinned by size and sha256, kept in `~/.kaizen/models/`), `ensureWhisper` (download, then start), `whisperStatus`, `transcribe`, `stopWhisper` (after 10 idle minutes, or with the board). `MAX_AUDIO` is 4 MB, two minutes of speech. Tested in `cli/whisper.test.ts`.
- `web/lib/dictation/engine.ts` — the session: `loadPc` tries the board's engine first, else a module Worker runs Whisper in the page (WebGPU first, CPU as the fallback); `toggleMic`, `endDictation` (`keep`, `send` or `drop`), `restartDictation`, `stopDictation`.
- `web/lib/dictation/chunks.ts` — the pure rules, tested: a chunk is cut at six seconds or after 0.8 s of quiet that follows speech, a chunk with under a second of speech is dropped; transcript order; where text lands in a field.
- `web/lib/dictation/dictation-store.ts` — what each mic button shows (`MicState`) and the live panel's state (`Live`: text so far, the sentence still being said, the terminal it is drawn over, whether it can send).
- `web/lib/dictation/terminal-dictation.ts` — `termMic` (what term.js draws its mic from) and `startTerminalDictation` (Ctrl+Alt+D in a focused terminal or text field).
- `web/lib/dictation/mic.ts` — which microphone, per browser (`kz-mic`).
- `web/components/shared/dictation-live.tsx` — `DictationLive`: over the terminal it goes to, or large over the whole screen on a phone.
- Routes in `cli/web.ts`: `GET /dictation` (the engine's state), `POST /dictation/start` (`strict()`; starts it with the `dictation.model` setting, default small), `POST /dictation` (one `audio/wav` body to text, same-origin).
- Settings in `cli/settings.ts`: `dictation.model`, `dictation.language`, `dictation.words` (My words).

### In a terminal
- term.js is its own bundle, so the page hands it `termMic` as `kzTerm`'s fourth argument ([[Web board/Kept panes]]).
- Desktop: a mic tool at the top right of the terminal. xterm's hidden textarea takes pastes, not typed values, so a stand-in field hands what was said to that terminal as a paste once the live panel is done. Send is a `kz-enter` event on xterm's textarea, and `web/term/term.ts` sends Enter 300 ms after the paste.
- Phone: the big key (`.micbig`) dictates into the message box, and Send submits that box ([[Web board/Terminal on phone]]).
- While dictating into a terminal, Enter sends what was said; with nothing said yet Enter stays the terminal's own.
- Ctrl+Alt+D pressed again while it listens stops it. It works only while the page has focus.

### The live panel
- Buttons: Cancel (drops the words), Start over (clears them and goes on listening; transcripts still on their way are ignored), Done / Insert (writes them), and Send where the owner can send: the terminal, the phone's message box, the chat.
- With the board's engine the sentence being said is re-read about every 0.9 s.
- Send with nothing said presses no Enter.

### Send by itself and "Hey Kaizen" (2026-12-28)
- Send by itself (`kz-send-after`, per browser: 0, 2, 3 or 5 s, default 3): `pauseOver` in `engine.ts` counts quiet (`makeHush`) once something was said and every transcript is in, shows `left` in the live panel or on the mic button, then ends with `send`. Only where the owner has a `send`. What Whisper writes for a cough (`phantom`) is never sent.
- "Hey Kaizen" (`kz-wake`, per browser, off by default): `wake.ts` keeps one `Tap` (the open microphone) while the page is visible; `makeEar` in `wake-rules.ts` picks the first 2.5 s after a pause, `POST /dictation?wake=1` turns it into text (English when the language is `auto`, without My words: both made it mishear), and `afterWake` looks for the name.
- The open microphone is handed over as a `Loan` with what was said so far, so nothing is lost, and comes back when the session ends. A mic button pressed by hand borrows it too.
- It presses a mic button marked `data-kz-talk` with a `kz-talk` event: the one last focused, else a terminal's, else the chat's.
- One window per browser listens (Web Lock `kz-wake`). `WakeSign` (`components/shared`) shows it in the footer, and on a phone beside the page's title (in the top right corner of Settings, which has no title row).
- A taught voice (`voice.ts`, `teach.ts`, `components/dictation`): six samples kept as MFCC shapes with what Whisper wrote, in `~/.kaizen/voice.json` (0600; `readVoice`/`saveVoice` in `cli/whisper.ts`, `GET`/`POST /dictation/voice`; no samples deletes it). When the text is not the name, `makeKnower` lays the sound over the samples (dynamic time warping); the limit comes from how far the samples are from each other, looser when the text is close or a known mishearing. Measured with four generated voices: 14 of 32 new tries known by text, 32 of 32 with the voice, 0 of 64 other phrases. Not yet measured on many real voices.
- What counts as talking follows the room (`makeGate` in `chunks.ts`, one per open microphone): a phone turns its microphone up, so a fixed level never heard the end of a phrase.
- It needs the board's engine; the in-page Whisper is never used for it.

### Language and My words (2026-12-24)
- `dictation.language` is a name Whisper knows or `auto`, which guesses it for each piece of speech. In the page the same setting is passed to the worker.
- `dictation.words`: names and terms separated by commas or lines. `glossary()` shows them to Whisper as a prompt, cut at 400 characters. On a mumble Whisper can write out the list it was shown: `echoes()` spots a text holding nothing but words from it, the piece is heard again without the list, and `heard()` picks between the two. This needs the board's engine.

## How it connects
- [[Web board/Settings]] — where the model, language, My words and the microphone are chosen.
- [[Web board/Terminal on phone]] — the big mic / Enter key.
- [[Web board/Terminal screen and paste]] — the terminal's tool strip.
- [[Web board/Home, chat and phone]] — the chat's mic button uses the same engine.

## Watch out
- The running engine holds about 1 GB of graphics memory, which is why it stops after ten idle minutes (comment in `cli/whisper.ts`).
- Speed, measured once: the turbo model took 0.27 s for 6 s of speech on a graphics card and 15 s on a 6-core CPU, so a CPU-only computer wants `small` or less.
- A downloaded model that does not match its hash is thrown away.
- A mic button stops only a session it started when it unmounts; dictation also stops when the model setting changes.

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
