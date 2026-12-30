# Duet: the Simple view

A second view of kaizen's board. The look is the board's own (`web/ui/theme.css`, `design.md`); this file holds only what the view adds.

## Principles
1. One chat for everything. Work shows where it was asked for.
2. What waits for the person comes first, in the chat and in the Tasks panel.
3. A decision is made where it is read, and can be taken back for five seconds.
4. Plain words. No file lists unless they are opened.
5. Nothing is lost: whatever Simple does not show, a link opens in Full.

## Layout
- **Computer:** side menu 264 px, chat in the middle, a right pane for Tasks or one task. Terminal, Board, Notes and Settings take the middle.
- **Phone (640 px and below):** round menu and search buttons at the top, what kaizen is doing between them, a floating bar with Chat, Tasks and Terminal. The bar steps aside while typing. A decision rises as a sheet; the menu slides in from the left.

## Colour and type
- Theme tokens only. Counts are `foreground` with `background` text, never yellow, orange or grey.
- A state is an icon and a word, never colour alone.
- Text 15 px on a computer and 17 px on a phone, small text 13 and 15 px, never under 12 px. Buttons are 44 px to touch on a phone.

## Components
- **Task card:** 520 px at most, 16 px corners. One line when closed; the plan or result opens in place on a computer, as a sheet on a phone.
- **Bubble:** yours on the right in `foreground`, kaizen's on the left in `muted`.
- **Rows** for sections of a task: Plan, Review, Changes, Left to do, Notes. A section with nothing in it is not shown.

## Motion
150 to 250 ms, transform and opacity only, none under reduced motion.

## Forbidden
Claude's logo, font or colours. Invented data. Buttons that do nothing. Emoji.

## References
- Liked: Claude Duet, for the chat with cards, the panel beside it and the phone's bar. Devin, only for "needs you" being clear.
- Avoid: Grok Build, Linear Mobile, GitHub.
