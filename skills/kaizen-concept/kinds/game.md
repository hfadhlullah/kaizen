# Pack: game

Read this when the kind is a game. `SKILL.md` is the spine. Games here are browser games,
as in the `kaizen-game` skill, which builds the real game after a concept is approved.

## Lock: renderer, input and device

Ask it as interview question 2, right after the kind:

- **Renderer:** Three.js (3D or 2.5D), plain Canvas or DOM (2D, puzzle, board, card, story),
  or Phaser (2D arcade and platformers) when the person wants it. Native engines (Unity,
  Godot, Unreal) are outside this skill and `kaizen-game`; say so, and offer a browser
  prototype of the core loop only as a design test.
- **Input:** touch, keyboard and mouse, gamepad, or several; and which one comes first.
- **Device and session:** phone first or laptop first, and how long one session lasts.

Skip what the brief already answers, and state it back. One lock for the whole set, unless
the renderer itself is undecided; then one concept per candidate renderer is a valid set.
Record the lock on every concept card and in `concept.json`.

## Concepts differ on

The variant test in `SKILL.md`, read for games:

1. **Promise:** the fantasy, what the player gets to be or do ("run the night market",
   not "the blue version").
2. **Audience and proof:** who plays and when, who it loses, and a real game they already
   play as evidence.
3. **Image medium:** the art style (flat vector, painted, pixel, low-poly 3D, paper cut-out).
4. **Type:** the pairing for the HUD and the menus.
5. **Signature mechanic:** the core loop, the one action the player repeats, and it is
   playable on the first screen.
6. **Structure:** camera, session shape (runs, levels, an endless round, a day cycle) and
   how a player learns it.

A reskin of the same loop is not a new concept.

## The prototype is

- A **playable greybox** of the core loop, from the first input to a result screen (win,
  fail, score), in the locked renderer. Shapes and colours stand in for art where the art
  is not ready; the loop must still feel right.
- One **key art frame** per concept: the game as it would look, at the device's size, so
  the art style is judged on a real frame.
- On the review page, the game runs in a phone or laptop frame by the lock's device, with
  "play" as the main action.

## Checks

- Play every concept by real input to its result, once with mistakes, as `kaizen-game`'s
  verify step does (`smoke.mjs` and `frames.mjs` in the `scripts/` folder of the installed
  `kaizen-game` skill, run with `node`), when that skill is installed.
- Within 30 seconds a new player knows the goal without reading a tutorial.
- Frame timing on the target device, measured, not guessed.
- Touch targets and safe areas on phones; keys shown on laptops.

## Slop for this kind

The `[all]` and `[game]` items in `slop-check.md`.

## Hand off

The export follows `SKILL.md` step 10, with the prototype's source, the key art, the
screenshots and `concept.json`. `DESIGN.md` becomes an art bible: style, palette, type,
HUD rules, motion and sound feel. The build continues in `kaizen-game` from its GDD step,
which reads the concept as the binding direction.
