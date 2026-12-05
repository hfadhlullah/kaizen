# Pack: app

Read this when the kind is an app: a web app, a mobile app, a desktop app, a website or a
landing page. `SKILL.md` is the spine; this file says what is particular to apps. It holds
the lock, the product types, the platforms, the craft pass and the UX rules.

## Lock: the UI kit

Ask it as interview question 2, right after the kind: **what will the real product be built
with?** The answer locks the components every concept uses, so the code the person approves
is the code the build starts from.

| Platform | Options |
|---|---|
| Web app, website | shadcn/ui (Tailwind and Radix), plain CSS, MUI (Material), Ant Design, Chakra or Mantine |
| Effects layer, on top of shadcn or Tailwind | Aceternity UI, Magic UI. Picked per concept as part of its animation level, never as the base kit |
| Mobile, cross-platform | Ionic, React Native Paper or NativeWind, Flutter Material |
| Mobile, native | SwiftUI (iOS), Jetpack Compose with Material 3 (Android) |
| Desktop | Electron or Tauri with one of the web kits above, or native (SwiftUI or AppKit, WinUI, GTK or Qt) |

- Skip the question when the material already shows the stack, and state it back:
  `components.json` means shadcn, `@ionic/*` in `package.json` means Ionic, and so on.
- When the person does not know, recommend one for the platform with its reason. For a new
  web app, shadcn/ui is the usual recommendation: its components are copied into the project,
  so the concept's code becomes the product's code.
- One kit for the whole set. Concepts differ inside the kit, never by kit. The one exception
  is a kit that is itself undecided ("shadcn or Ionic"): then one concept per candidate kit
  is a valid set, as with an undecided product type, since that is the bigger decision.
- Record the kit and its exact version. It goes on every concept card, in `concept.json` and
  in `DESIGN.md`.
- A landing page that lives in the same codebase as the app takes the same lock. A landing
  page on its own may lock plain CSS or Tailwind.

### What the lock means for the prototype

| Lock | The prototype is | Served from |
|---|---|---|
| A web kit (shadcn, MUI, Ant, Chakra, Mantine, Ionic) | A small React and Vite project per concept, using the kit's real components and its own theme file (shadcn's CSS variables, the MUI theme, Ionic's `--ion-*` variables). Set it up once and copy it per concept (*Setting up a shadcn project* below) | `bun run build` writes `dist/`, with Vite's `base: './'` set so its asset paths work from the subfolder `serve.ts` serves it from (`/.preview/konsep/<name>/dist/`); without it the page loads blank |
| Plain CSS | HTML and CSS as standalone pages, with every value from tokens in `:root` | The page itself, from `file://` or `serve.ts` |
| Native (SwiftUI, Compose, AppKit, WinUI, GTK, Qt) | An HTML imitation, built as for plain CSS | As plain CSS |

### Setting up a shadcn project

Make one base project, check that it builds, then copy it once per concept, so every concept
starts from the same kit version. In feature mode (`SKILL.md`, *Feature mode*) skip these steps: `_base` is a copy of the app's frontend with its own kit, theme and components as they are, sample data in place of its server, built once before copying.

1. `bun create vite _base --template react-ts`, then `bun add tailwindcss @tailwindcss/vite` and `bun add -d @types/node`.
2. `vite.config.ts`: the `react()` and `tailwindcss()` plugins, the `@` alias to `./src`, and `base: './'`. In `tsconfig.json` and `tsconfig.app.json` set `"paths": {"@/*": ["./src/*"]}` without `baseUrl` (TypeScript 7 refuses it). `src/index.css` starts as `@import "tailwindcss";`.
3. From inside the base project, `bunx --bun shadcn@latest init -y -b radix -p <style> --no-monorepo </dev/null`. Since shadcn 4, `-b` picks the primitives library (`radix`, `base`, `aria`, `ui-sdk`), not a base colour, and without `-p` (a style preset such as `nova`) init stops to ask, which an agent cannot answer. Record the style from `components.json` (for example `radix-nova`) with the version.
4. `bunx --bun shadcn@latest add -y <components> </dev/null`, then `bun run build` once before copying.

For a native lock, say at the lock and again on every concept card: the tokens, type,
spacing and layout carry over to the build, but system controls and motion do not, and the
build redraws the screens in the native toolkit. This is the one lock where the concept's
code is not reused as it is.

## Product type decides the approach

How people choose a product decides what a concept must show. A B2B buyer decides from
the pitch; a developer or a consumer decides by using it in the first minutes. Settle
the product type first, then read its row.

| Product type | What decides adoption | Concepts differ on (the promise) | Prototype first | Proof that counts |
|---|---|---|---|---|
| B2B, sales-led | A committee is convinced | The sales argument: features, result, risk, future | Landing page, then app screens inside app frames | Real data with sources, regulations, client logos |
| B2B, self-serve SaaS | A user tries it, a boss approves | Time to first value, and what the workflow replaces | Signup to first result, then landing | Case studies, integrations, security, pricing |
| Developer tool | It is useful within five minutes | The workflow model: what the user does first, and where | README and quickstart, then the tool running (terminal, board, editor) | A real demo or recording, one command to try |
| Content app (reading, music, video) | Consuming feels right | The consumption model: how content is read, heard, or watched | The content screen with real content | The content itself |
| Habit app (fitness, diet, learning, money) | Still opened after two weeks | The motivation model: who or what keeps the user going | Onboarding, day 1, day 7, a reminder | Progress over time, streaks, store reviews |
| Marketplace | Both sides find value | Which side is served first, and how trust is built | Search to transaction, both sides | Listings, reviews, guarantees |
| Internal tool | Users have no choice, work gets lighter | The working model: how a person runs their day in it | The daily screen, then the one decision it speeds up | Time saved, fewer steps |

Other types follow the same columns. When the product type itself is undecided, such
as "B2B for schools or B2C for parents", one concept per candidate type is a valid
set, since that is the bigger decision.

## Concepts differ on

The six levels of the variant test in `SKILL.md`, with the promise taken from the product
type's column above. The kit is shared, so a concept is different through its promise,
image world, type pairing, token values, structure and signature mechanic. If swapping the
theme file could turn one concept into another, it failed.

## The prototype is

**Platform shapes the prototype.** Build each concept for the platform it ships on, and
show it the way that platform is used:

| Platform | Frame on the review page | Layout and navigation inside | Check widths | Main extra checks |
|---|---|---|---|---|
| Mobile app | Phone frame with status bar and home indicator | Bottom bar of 3 to 5 destinations; sheets from below | 390, and 1280 for the page around it | Thumb reach, safe areas, 44pt or 48dp targets |
| Web app | Browser window with an address bar showing a real-looking path per page | Left sidebar or top bar; a URL per page; tables that turn into lists when narrow | 1280 and 1440, plus 390 when it must work on phones | Keyboard: tab order, Esc closes, Enter submits; data kept on refresh |
| Desktop app | OS window with a title bar and window controls for the target OS | Menu or command bar, resizable panes, dense content, right-click and drag where useful | 1280 and 1440 | Keyboard shortcuts shown in menus, hover states, window resizing |
| Landing page | Browser window at desktop size, plus a phone frame for the mobile version | One story, top bar with few links, one action per section | 1440 and 390; the first screen also at 1280x800 | First screen says what it is, for whom, and one action; LCP under 2.5s, CLS under 0.1; real product screens in frames |

A product with several surfaces, such as a landing page and an app, gets each surface
built in its own frame inside the same concept. The review page shows each concept's main
surface first, and the others as a second preview.

App rules for the build, on top of the spine's:

- **Real screens:** app screens appear inside app or device frames, built in the kit or captured from the prototype. Never grey boxes.
- **Kit only:** every control is one of the locked kit's components, or an extension of one written as its own component file with a line on why the kit had none. No hand-rolled button beside the kit's button.
- **Tokens through the kit:** colour, radius, type, shadow and motion values live in the kit's theme file and nowhere else, so the build copies one file and gets the whole look.
- **Screens as files:** one file per screen, named by the screen's id (`home`, `onboarding-1`, `result`), so the build can map each product screen to its concept screen.
- Meet the basics: 44px touch targets, visible focus, no horizontal scroll at 375px, reduced motion respected.
- Add a URL parameter that jumps to key screens, so they can be screenshotted. List each screen's id with its route or parameter in the export's `handoff.md`, so a later build and its reviewer reach the same screen.

## Checks

### Craft pass

A concept with the right idea still looks unfinished without these. Check each
concept, and apply what fits its world:

- **Tokens first:** every colour, radius, shadow, and duration comes from a small set of variables, and each colour has one written job, such as action, selected, AI, or status. With a kit, the variables are the kit's own theme variables.
- **Surface:** large flat backgrounds get a texture, grain, or image when the world calls for it. Plain cream or plain grey over a large area reads as cheap.
- **Shadows:** soft, long, and tinted with the world's dark tone, not black. A shadow means "floats above the page"; flat cards use a hairline or an inset line instead.
- **Type:** a display face with character for headings, `text-wrap: balance`, tabular numbers for figures, and no single word picked out in a heading by colour or italic.
- **Controls:** one primary action per screen. Buttons respond to press, for example `scale(.97)`. Focus rings match the world.
- **Motion:** as `motion.md` says: entrances rise 8 to 16px over 0.35 to 0.5 seconds, clicks finish within 300ms and hovers within 150ms, the two easing tokens, numbers count up once, repeating motion only for small pointers.
- **States:** every control has default, hover, focus, active, disabled, loading, error and success; every list has empty, one item, and long content.
- **Neutrals:** greys tinted toward the concept's main hue, never plain grey.
- **Edges and details:** one detail that belongs to the world, such as a wavy edge where paper meets painting, an ink outline on stickers, or a film grain over photos.
- **Images:** one consistent art direction per concept, with text set in HTML, not in the image.
- **Two tests:** blur the screenshot, and the most important thing is still seen first; put a competitor's name on the main heading, and if it still reads true, rewrite it.
- **References:** the concept still carries what the user liked in `picks.md`, and none of what they marked Avoid.

### UX and platform rules

A concept is judged as a real product, so it follows its platform. The full rules, each
with its source, are in `ux-rules.md`; read the sections for the platform being built.
The ones most often broken:

- **Prototype controls stay outside the app.** Screen jumpers, step lists, sample-data labels, and disclaimers sit beside the device frame or on the review page. Inside the frame the app looks as it would ship.
- **Navigation fits the platform.** Mobile: a visible bottom bar of 3 to 5 destinations, each icon plus a one-word label, none hidden or disabled; onboarding, settings, and the lock screen are never tabs. Web app: a visible top or left navigation and a URL per page. Desktop: window chrome with a title bar and a command bar or menu. Marketing: a top bar with few links. Hidden navigation is measurably slower.
- **Every main screen has its states:** default, empty (what goes here, and the action that fills it), loading (a skeleton, not only a spinner), error (beside its source, plain words, the fix, input kept), and success.
- **Undo over confirm:** reversible actions get an Undo toast; only irreversible ones ask first, with a named verb button.
- **Onboarding:** none, or at most 3 skippable steps that teach by doing. Ask for permissions at the moment of use, with the reason.
- **Platform frame:** a mobile mock shows the status bar and home indicator with bars inset from the safe area; a desktop mock has a title bar with window controls.
- **Numbers:** text contrast 4.5:1, large text and icons 3:1, computed, not judged by eye. Touch targets 44pt on iOS and 48dp on Android. Feedback within 100ms. Interaction motion 200 to 300ms at most, ease-out on enter and exit, never on frequent or keyboard actions. Marketing pages: LCP under 2.5s, CLS under 0.1, and the first screen says what it is, for whom, and one action.
- **Type:** at most 2 typefaces on one scale, plus a mono for figures or code when the product shows them, body at least 16px. Avoid the defaults that mark generic output, such as Inter, Roboto, Arial, system fonts, or Space Grotesk, unless the concept needs them. A kit's default font counts as one of these defaults.
- **The last screen of the main flow** is designed: a clear result and the next step, not a generic "Success!".

Before the review page, run each concept through the 30-item checklist in section 8 of
`ux-rules.md`, fix what fails, and report what still fails. When the `ui-ux-pro-max`
skill is installed, also run 3 to 5 of its read-only searches as described in section
7 of that file. Where its advice conflicts with these rules, such as confirming a delete
instead of offering Undo, these rules win.

### Word budget

An app screen carries at most about 10 words of prose (headings, sentences, hints,
captions), not counting numbers, units, names, food or item names, form controls, and
navigation. Headings are 1 to 3 words; no subtitles, hints, or captions; reasons are at
most 3 items of 1 to 3 words; a notification is at most 6 words; a button is 1 to 2 words.
Show it with a number, a label, an icon state, or the image instead of a sentence. A calm
or editorial concept means fewer words, not longer ones. Count before reporting, list
every remaining prose string per screen, and cut until each screen fits. Marketing pages
get more room, but each section still says one thing.

## Slop for this kind

The `[all]`, `[app]` and `[landing]` items in `slop-check.md`, including the kit rules there.

## Hand off

`DESIGN.md` as `SKILL.md` step 10 lists, with the kit and version at the top and every
token named by its theme variable. The export carries the concept's source: the theme
file, the components (kit components as installed, plus every extension), one file per
screen, and the sample data, so the build copies them in rather than redrawing them. For a
native lock, the export carries the HTML imitation, the tokens and the screenshots, and
`DESIGN.md` says which parts the native build must redraw.
