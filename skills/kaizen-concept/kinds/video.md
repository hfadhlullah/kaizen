# Pack: video

Read this when the kind is a video: a promo, an explainer, a TikTok, Reel or Short, or a
film made from footage or from nothing. `SKILL.md` is the spine. The real video is made by
the `kaizen-video` skill after a concept is approved; this pack makes the concepts in a form
that skill can take over.

## Lock: start, shape, length and engine

Ask it as interview question 2, right after the kind:

- **Start:** from the person's footage (`kaizen-video` footage mode), or from nothing
  (`kaizen-video` *From scratch*).
- **Shape:** 9:16, 16:9 or 4:5, and where it plays (TikTok, Reels, Shorts, YouTube, a
  presentation, a site). Footage mode builds 9:16 only; a 16:9 or 4:5 video starts from
  nothing (the person's clips can still go in as pictures). Say so when the two clash.
- **Length:** in seconds.
- **Engine:** `kaizen-video` on HyperFrames, which is what builds it. A named art style from
  the Lemo-Opuscar library goes through the optional `lemo-opuscar` skill instead, only when
  it is switched on in Settings → Skills; say so when the person names one.

The preset is not the lock: each concept picks its own preset (a `tiktok-*` or
`educational-warning` footage preset, a `film-*` preset, `film-explainer-canvas` for a
camera over one canvas, `app-promo` for the person's own product), because the preset is
its look. Skip what the brief answers, and state it back. Record the lock on every card and
in `concept.json`.

## Concepts differ on

The variant test in `SKILL.md`, read for video:

1. **Promise:** the angle, what the viewer should feel or do after it, in one sentence.
2. **Audience and proof:** who watches, where and with sound on or off, and a real video
   they already share as evidence.
3. **Image medium:** the preset family and the picture source (the person's footage, photos,
   product screens filmed in use, pixel art drawn for the video).
4. **Type:** the preset's captions and titles, or the overrides in its `style`.
5. **Signature mechanic:** the hook, what happens in the first 3 seconds that only this
   concept does.
6. **Structure:** the beat shape: a told story, a list, problem then answer, a camera journey.

The same script in two presets is not two concepts.

## The prototype is

- A **treatment** per concept, the way `kaizen-video` writes one: a beat table (time,
  picture, narration with its emotion tag, on-screen text, sound effects) and the script as
  continuous prose.
- **Style frames:** 3 stills per concept at the locked shape: the hook, a middle beat, the
  end card. When `kaizen-video` is set up on this machine, make them from a short test build
  of those beats (its `make_film.py`, then `still.sh`); otherwise as HTML frames at the shape,
  and say on the card that they are drawn, not rendered.
- Optionally, when the person asks and `kaizen-video` is set up, a rendered teaser of the
  hook beats, at most 15 seconds.
- On the review page, the frames sit in the platform's frame (a phone for 9:16, a player for
  16:9), with the treatment beside them and the teaser playable when there is one.

## Checks

- The hook says or shows the point within 3 seconds.
- Captions and titles read at phone size, inside the platform's safe area (clear of the
  buttons and caption bars TikTok, Reels and Shorts lay over the bottom and right side).
- Every claim in the narration is one the person can back up; no invented URLs or contacts.
- Music, photos and footage have a source and a licence the person can use
  (`kaizen-video`'s `references/licensing.md`).

## Slop for this kind

The `[all]` and `[video]` items in `slop-check.md`.

## Hand off

The export follows `SKILL.md` step 10, with the treatment, the style frames, the teaser when
there is one, the chosen preset and `concept.json`. `DESIGN.md` becomes a style sheet: the
preset and its overrides, the shape, the caption rules, the music mood, the voice. The build
continues in `kaizen-video`: from scratch, the approved treatment is its revision 0 (its
step 4); from footage, the preset and the beats feed its *Style* and *Config* steps.
