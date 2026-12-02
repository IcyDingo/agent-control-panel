# A goal's context, from a paste and from Tidy parts

**Asked (2026-12-02):** a paste of prose about BPA orders became a goal with five parts, one per sentence. The user's
words: "that is essentially one thing not multiple, or either option one or two, and then there is the WhatsApp thing".
Pasted text should give one goal, a few parts and context, not a part per line. Goals that were split too finely
already (BPA, Burkina Faso) get a **Tidy parts** button that uses the same sorting. Approved in conversation.

## What it makes
- **Goal:** one short title (the outcome), never a long first sentence.
- **Parts:** only separate pieces of work. For the BPA text that's two: Option 1 (POs on the POs-under-BPA template
  only) and Option 2 (non-traditional orders, email or a WhatsApp screenshot uploaded as the PO).
- **Context:** the explanation, examples and reasons go into the goal's notes (`issue.notes`). Every pick-up already
  gets them ("Context for this issue").
- **A part's own note:** sub-points under a part (Emails, Whatsapps under Option 2) stay with that part as its note
  (`item.note`). They don't become parts.

## Paste a goal (changes to #130)
- **Lists split locally**, as now: first line = goal, each top-level line = a part, but indented or bulleted lines
  under a part become that part's note.
- **Prose goes to Claude without a click.** Text reads as prose when a line under the title is long (over ~140
  characters) or ends a sentence and runs into another one. Then the box asks Claude to sort it as soon as typing
  pauses. Claude's answer is written back into the box as text, as today. "Let Claude sort it" stays for any text.
- **Text format in the box** (what the parser reads and what Claude's answer is written as):
  ```
  Goal title
  > Context line (Claude's answer writes context as `> ` quotes; unmarked prose lines are context too)
  - Part
    - sub-point (goes to the part's note)
  ```
  Under the title, `> ` quotes and unmarked lines are context; `-`/`*`/numbered lines are parts; indented marked
  lines under a part are its note. A quote is context even inside a plain list, so context written back never reads
  as parts (changed after review: a bulleted context line, or short context with no parts, came back as parts). A paste with no markers at all and only short lines keeps today's behaviour (each line a part), so a
  plain list still works.
- **Preview:** the goal, "Context: first words… (N lines)", then the parts with their ticks, each with its note in
  small text when it has one.
- **Create** sends `{ title, notes, items: [{ text, note }] }`; `issues.createMany` takes the notes and per-part notes.

## Tidy parts (on a goal's page)
- A button in the goal page's head: **Tidy parts**. Shown only when the goal has at least two parts still to do.
- It sends Claude (Sonnet, no tools, the same sort call) the goal's title, its context, and its **to-do** parts with
  their notes. The answer has the same shape: title (kept unless the old one is a sentence), context, parts.
- The page shows the result as before → after for you to check: which to-do parts merge, the new part texts, and
  what moves to context. **Apply** replaces only the to-do parts and appends the new context to the notes. Working
  and done parts, their sessions, branches and files are never touched. Files on a to-do part that merges go with
  the part it merges into.
- Nothing changes before **Apply**. Cancel leaves the goal as it was.

## Changed

- 2026-12-02: goals can have phases, and agents can propose goals and parts through Glue's toolbox. See
  `2026-12-02-goal-phases-and-toolbox-design.md`. Tidy parts now tidies only the current phase's parts.

## Approaches
- **Picked: one sorter for both** (prose → Claude automatically; lists local), with context as a first-class field.
  It reuses #130's call and the existing `notes`/`note` fields, so nothing new is stored.
- Rejected: always using Claude for every paste. Every list would then wait seconds and use the login.
- Rejected: rewriting every existing goal into one big task. Feedback-bucket goals (Ghana Feedback, Fixes) really
  are separate pieces of work, and the goal orchestrator (next design) handles overlap between them.

## Non-goals
Several goals from one paste. Tidying working or done parts. Claude never applies anything itself.

## Left to the builder
The exact prose threshold; how the before → after is laid out (keep it to the goal page's existing look:
tint, no coloured borders).
