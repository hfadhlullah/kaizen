# Pack: graphics

Read this when the kind is graphic design: a logo or brand identity, a poster or flyer,
social posts, packaging, or a set of these. `SKILL.md` is the spine.

## Lock: placements and format

Ask it as interview question 2, right after the kind: **where will it be used, and in what
format?**

- **Logo or brand:** every place it must live (app icon, favicon, social avatar, website
  header, signage, print, merchandise), with the smallest one named.
- **Print:** size, bleed, safe area, resolution, and CMYK or a spot colour.
- **Social:** the platforms and their sizes (1080x1080, 1080x1350, 1080x1920, 1200x630).
- **Packaging:** the dieline or the box sizes.
- **Brand rules** that bind it: an existing logo, colours, fonts.

Skip what the brief answers, and state it back. One lock for the whole set. Record it on
every card and in `concept.json`.

## Concepts differ on

The variant test in `SKILL.md`, read for graphics:

1. **Promise:** the idea or metaphor the design carries, in one sentence.
2. **Audience and proof:** who sees it and where, and a real design in the category they
   already trust.
3. **Image medium:** geometric, lettering, illustration, photography, or type only.
4. **Type:** a different pairing or a custom wordmark.
5. **Signature mechanic:** the one device only this concept has (a mark that doubles as a
   letter, a fold that reveals a message).
6. **Structure:** the system: how the design adapts across its placements.

A colour change of the same mark is not a new concept.

## The prototype is

- Built in SVG and HTML, so every size comes from one source.
- Each concept shown **in its real places**: on the phone home screen, the shop sign, the
  feed, the shelf, at real size beside the person's content or a sample.
- A **variant set** per concept: for a logo, the full lockup, the mark alone, one colour,
  reversed, and the smallest size; for a poster or a post, the full size and a thumbnail.

## Checks

- Legible at the smallest placement (a 16px favicon, 2cm in print).
- Works in one colour and reversed.
- Print files have bleed and safe area, and CMYK values are given, not guessed from RGB.
- Contrast 4.5:1 for text on every background it is shown on.

## Slop for this kind

The `[all]` and `[graphics]` items in `slop-check.md`.

## Hand off

The export follows `SKILL.md` step 10, with the source SVG, exports at every placement size,
the mockups and `concept.json`. `DESIGN.md` becomes the brand kit: the mark and its clear
space and minimum size, colours in HEX, RGB and CMYK, type, usage rules with right and wrong
examples, and tokens when an app or site will use it.
