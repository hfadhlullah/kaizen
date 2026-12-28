---
description: Settings → Phone's WhatsApp Bridge (the bridge daemon and kaizen send --whatsapp) and the rows of Settings → Keyboard & Dictation (microphone, model, language, My words)
tags: [project, web-board]
sources: [cli/whatsapp.ts, cli/whatsapp-bridge.ts, cli/whatsapp.test.ts, web/components/settings/mic-row.tsx, web/components/phone/whatsapp-card.tsx]
updated: 2026-12-28
---
# Settings phone and dictation

Part of [[Web board]]. The page around these rows: [[Web board/Settings]].

## In plain words
Two things you set up once in Settings. On the Phone page you link your WhatsApp by scanning a QR code, so kaizen and its agents can send you files there. On the Keyboard & Dictation page you choose the microphone, the language you speak and a list of names dictation should spell right.

## What it does
**WhatsApp Bridge** (Settings → Phone, `web/components/phone/whatsapp-card.tsx`; the Tailscale connect card above it is in [[Web board/Home, chat and phone]]). The card links WhatsApp Web and shows a QR code to scan. The bridge daemon `cli/whatsapp-bridge.ts` ships with kaizen (so install and upgrade carry it); `cli/whatsapp.ts` starts it with `~/.kaizen/whatsapp` as its working directory (login in `auth/`, `chats.json`, and `bridge.json`: the bridge's random 127.0.0.1 port and a per-run token). The Baileys and qrcode libraries (exact versions, `DEPS` in `cli/whatsapp.ts`) are fetched with `bun add` into that folder on the first Link click, not into the package, which keeps zero runtime dependencies. `GET`/`POST /whatsapp` in `cli/web.ts` is the card's route: `local()` for the read, `strict()` for the POST. `kaizen send --whatsapp <file> [--to <chat | self>] [--text ..]` (`cli()` in `cli/whatsapp.ts`, dispatched from `cli/install.ts`) is how an agent sends a file through it; `cli/hermes.ts` prefers this bridge and falls back to Hermes.

**Dictation rows** (Settings → Keyboard & Dictation → Dictation). `web/components/settings/mic-row.tsx` (`MicRow`) draws the microphone picker, kept per browser, and asks `GET /dictation` whether this computer has whisper.cpp; when it has not, the row shows how to install it (`brew install whisper-cpp`, nothing on Windows), in its *Speech to text* row. `HandsFreeRows` in the same file has *Send by itself* and *Hey Kaizen*. Below it sit the ordinary rows for `dictation.model` (tiny, base, small, large-v3-turbo), `dictation.language` (default `auto`) and `dictation.words` ("My words": names and terms separated by commas), all in `cli/settings.ts` and all global. How speech becomes text, the routes and the terminal microphone are in [[Web board/Dictation]].

## Where it lives
- `cli/whatsapp.ts` — starting the bridge, `whatsappStatus()`, sending, and the `kaizen send --whatsapp` command.
- `cli/whatsapp-bridge.ts` — the daemon itself.
- `cli/whatsapp.test.ts` — the bridge script ships inside `cli/` apart from its data folder, and the real bridge runs against stand-in libraries.
- `web/components/settings/mic-row.tsx` — `MicRow`: the microphone picker, and whether this computer has whisper.cpp.

## How it connects
- [[Web board/Settings]] — the page; `dictation.*` keys land on Keyboard → Dictation through `PLACES`.
- [[Web board/Home, chat and phone]] — the phone connect card on the same Phone page.
- [[Web board/Dictation]] — everything dictation does beyond these rows: the engine, its routes, the terminal microphone and the live panel.
- [[CLI]] — `kaizen send`, which asks for `--localsend` or `--whatsapp`.

## Watch out
- The bridge listens on loopback TCP, not a Unix socket, so it is the same on Linux, macOS and Windows; every request needs the token (a web page that guesses the port gets 403). It starts with `windowsHide` and `detached`, with the same `bun` that runs kaizen (`bunBin()`). A running daemon keeps its old code until it is restarted.
- The bridge needs a current WhatsApp Web version: Baileys' `fetchLatestBaileysVersion()` swallows its errors and returns a stale built-in one, so the bridge then reads Baileys' raw `baileys-version.json` from GitHub (comment in `cli/whatsapp-bridge.ts`).
- Reconnect (run 2026-11-13-whatsapp-reconnect): `whatsappStatus()` reports `saved` (a saved login) and, with the bridge down, starts it once in the background (`reviving`); the bridge reconnects from the saved login itself. The card shows "Linked · reconnecting…" while saved and not connected; Unlink starts the bridge first so it logs out properly.
- The microphone list is read again once the microphone is allowed or an input is plugged in (`onMics`), and opening an empty list asks for it (`askMic`). The meter under it shows only while "Hey Kaizen" listens. An interface's "system default" can be its silent monitor input: pick the microphone by name.
- An unplugged saved microphone falls back to the default (`MicRow` only keeps a saved id that is still listed).

## Notes
<!-- yours: /kaizen docs never rewrites this section -->
