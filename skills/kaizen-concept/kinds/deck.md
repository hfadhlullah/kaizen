# Pack: deck

Read this when the kind is a pitch, sales or product deck. `SKILL.md` is the spine. The real
deck is built by the `kaizen-deck` skill after a concept is approved; this pack makes the
concepts in a form that skill can take over.

## Lock: format, brand and audience

Ask it as interview question 2, right after the kind:

- **Format:** `kaizen-deck` builds an A5 landscape `.pptx` with pptxgenjs. A different format
  (16:9 slides in another tool, a PDF only) is outside that skill; say so, and the concept
  is then a direction for someone to build by hand.
- **Brand:** `kaizen-deck`'s house look (dark ink and gold, Playfair Display and Inter), or
  the person's brand, read from their site or files and passed through its `makeDeck`
  branding options (colours, `SERIF`, `SANS`, logo).
- **Audience and delivery:** who sits in the room or opens the file, presented live or sent
  to be read, the language, and about how many slides.

Skip what the brief answers, and state it back. One lock for the whole set. Record it on
every card and in `concept.json`.

## Concepts differ on

The variant test in `SKILL.md`, read for decks:

1. **Promise:** the story angle and its single "what if" question.
2. **Audience and proof:** what this audience must believe by the end, and the evidence
   with a real source.
3. **Image medium:** photos, product screens, illustration, or type and numbers only.
4. **Type:** inside the brand, the pairing and how large the story lines are set.
5. **Signature mechanic:** the reveal, how the product enters the story.
6. **Structure:** the acts in order, one line per slide.

Two outlines that tell the same story in a different order are one concept.

## The prototype is

- An **outline** per concept, one line per slide, in `kaizen-deck`'s acts (story,
  problem, the question, the reveal, the scenes, the call to action).
- **Key slides:** the opening story beat, the question and the reveal, built at real size
  with `kaizen-deck`'s `kit.js` when it is set up on this machine and shown as the sheets its
  `qa.sh` prints; otherwise as HTML slides at A5 landscape, said on the card. The build
  script and the `.pptx` stay in `kaizen-deck`'s deck folder (`~/.kaizen/decks/<slug>/`),
  never in the project.
- On the review page, the key slides at slide size with the outline beside them.

## Checks

- Every claim and number has a source the person can show; nothing invented.
- One idea per slide; the story line on each slide reads from the back of a room.
- A sales deck ends on contact: name, company, site and a QR code.
- `qa.sh` sheets show no clipped text or overlaps, when `kaizen-deck` built them.

## Slop for this kind

The `[all]` and `[deck]` items in `slop-check.md`.

## Hand off

The export follows `SKILL.md` step 10, except that `src/` is not exported: the project gets
the outline, the key slides as the `qa.sh` sheet PNGs (or the HTML slides' screenshots) in
`screens/`, the brand options and `concept.json`, and `concept.json` names the deck folder. `DESIGN.md` becomes the deck's style sheet: colours and fonts as
`makeDeck` options, the photo direction, the copy rules. The build continues in
`kaizen-deck`, whose *Brainstorm first* step the approved concept answers: it starts at its
deck folder step with the agreed outline.
