# A goal's context, from a paste and from Tidy parts: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pasted text becomes one goal with a short title, a few parts and context (the goal's notes), and existing goals get a Tidy parts button that merges their to-do parts the same way.

**Architecture:** One shape everywhere: `{ title, notes, items: [{ text, note }] }`. The paste box splits lists locally (HomeBoard) and sends prose to the existing Claude sort call without a click. Tidy uses a second schema on the same call, where each new part names the old to-do parts it covers (`from`), and a new `issues.tidy` replaces only the to-do parts.

**Tech Stack:** Node ESM (`server.mjs`, `issues.mjs`, `overseer.mjs`), plain-script `public/home-board.js`, `public/index.html`, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-02-goal-context-and-tidy-design.md`

## Global Constraints
- Limits come from `issues.mjs`: title 120, part 300, goal notes (`NOTES_MAX`) 4000, part note (`NOTE_MAX`) 1000, 50 parts.
- Claude calls: Sonnet (`SORT_MODEL`), no tools, the workspace's default Claude login, pasted text wrapped as data in `<pasted>` (existing `sortPrompt`/`yours`). Claude never creates or applies anything.
- Tidy touches only parts in state `todo`. Working and done parts, their sessions, branches and files never change.
- Look: tint, no coloured borders, secondary things only when expanded (memory: glue-look-prefs).

## Review Focus
- A plain list with no markers and only short lines (`Goal\nDo A\nDo B`) must still give parts A and B, not context. Pinned in Task 2.
- Context over 4000 characters (a long paste) must be cut with "…", not refused at Create. Pinned in Task 2 (`pastedGoal`) and Task 1 (`createMany` refuses over-long notes, so the page must cut).
- A Tidy answer that leaves out an old to-do part must be refused, not silently drop the part and its files. Pinned in Task 1.
- A part that started working between Propose and Apply must not be replaced. Pinned in Task 1 (`tidy` checks the `from` ids are still `todo`).
- Auto-sort must not overwrite what you typed after it started. Pinned in Task 5 (manual check: the answer is dropped when the box text changed).

---

### Task 1: issues.mjs: notes on create, and `tidy`

**Files:**
- Modify: `issues.mjs` (`createMany`, new `tidy`)
- Test: `test/issues.test.mjs`

**Interfaces:**
- Produces: `createMany(ws, [{ title, notes?, items?: Array<string | { text, note? }> }]) → { ok, ids }`
- Produces: `tidy(ws, issueId, { notes, items: [{ text, note, from: [itemId] }] }) → { ok } | { ok:false, error }`

- [ ] **Step 1: Write the failing tests**
  - `test('createMany keeps a goal\'s notes and each part\'s note')`: `createMany('w', [{ title: 'BPA', notes: 'why', items: [{ text: 'Option 1', note: 'template' }, 'Option 2'] }])` → the issue has `notes === 'why'`, items `[['Option 1','template'], ['Option 2','']]`. Notes over 4000 → `ok:false`, part note over 1000 → `ok:false`.
  - `test('tidy replaces only the to-do parts, where the first one was, and keeps everything else')`: a goal with items `[done d, todo a (file fa), working w, todo b (file fb), todo c]` and notes `'old'`. `tidy(ws, id, { notes: 'new', items: [{ text: 'AB', note: 'n', from: [a, b] }, { text: 'C', note: '', from: [c] }] })` → items are `[d, AB, w, C]` by text, in that order. `AB` has files `[fa, fb]` and state `todo`. `d` and `w` are deep-equal to before. Notes are `'old\n\nnew'`. With empty `notes`, the old notes stay unchanged.
  - Refusals (each `ok:false`, goal unchanged): an old to-do part in no `from` ("Tidy left out …"); a `from` id that is not `todo` (working/done/unknown); the same id in two `from`s; zero items while to-do parts exist; text over 300.

- [ ] **Step 2: Run** `node --test test/issues.test.mjs` → the new tests FAIL.

- [ ] **Step 3: Implement.** In `createMany`, accept string or `{ text, note }` items and an optional `notes`, validated with the existing `textOf`/`notesOf`/`NOTE_MAX`/`NOTES_MAX`. In `tidy`, validate everything first, then build the new list: walk the old items, put all new items at the index of the first to-do item, skip the other to-do items. New items get fresh ids, `state: 'todo'`, and `files` concatenated from their `from` items (up to `FILES_MAX`). One `save()`.

- [ ] **Step 4: Run** `node --test test/issues.test.mjs` → PASS.

- [ ] **Step 5: Commit** `feat(goals): a goal's notes from a paste, and tidy for its to-do parts`

### Task 2: home-board.js: context and part notes in the paste text

**Files:**
- Modify: `public/home-board.js` (`pastedGoal`, `pastedText`, new `looksProse`, export it)
- Test: `test/paste-goals.test.mjs` (update the existing four tests to the new shape)

**Interfaces:**
- Produces: `pastedGoal(text) → { title, notes, items: [{ text, note }] } | null`
- Produces: `pastedText(goal) → string` (round-trips with `pastedGoal`)
- Produces: `looksProse(text) → boolean`

- [ ] **Step 1: Write the failing tests**
  - `test('under the title, plain lines are context, marked lines parts, indented marked lines a part\'s note')`: `'Goal\nWhy we do it.\n- Option 1\n- Option 2\n  - Emails\n  - Whatsapps\nMore context.'` → `{ title: 'Goal', notes: 'Why we do it.\nMore context.', items: [{ text: 'Option 1', note: '' }, { text: 'Option 2', note: 'Emails\nWhatsapps' }] }`.
  - `test('a list without markers still makes a part of each line')`: `'Launch the beta\nwrite the invite email\nfix the signup bug'` → two parts, `notes: ''`. This is the rule: no marked line anywhere and every line under the title at most 140 characters → each line is a part.
  - `test('cut to what a goal holds')`: title 120, part 300, part note 1000, notes 4000, each ending in "…"; 50 parts at most.
  - `test('pastedText writes a goal back so pastedGoal reads it the same')`: with notes and part notes, `pastedGoal(pastedText(g))` deep-equals `g`.
  - `test('prose is told from a list')`: `looksProse(BPA)` is true, using the BPA paste from the spec conversation as a fixture string in the test. `looksProse('Goal\n- a\n- b')` and `looksProse('Launch\nwrite email\nfix bug')` are false. The rule: some line under the title is over 140 characters, or holds two sentences (`/[.!?]\s+[A-Z]/`).

- [ ] **Step 2: Run** `node --test test/paste-goals.test.mjs` → FAIL.
- [ ] **Step 3: Implement** in `public/home-board.js`. Keep `MARK`/`clean`/`cut`. Measure indentation before trimming, to tell a part's sub-point from a part. `pastedText` writes the title, then the notes lines unmarked, then `- text` with `  - ` per note line.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(home): a paste keeps its context and part notes`

### Task 3: overseer.mjs: sort with context, and a tidy call

**Files:**
- Modify: `overseer.mjs` (`SORT_SCHEMA`, `SORT_SYSTEM`, `sortValue`; new `TIDY_SCHEMA`, `TIDY_SYSTEM`, `tidyPrompt`, `readTidy`)
- Test: `test/overseer.test.mjs`

**Interfaces:**
- Produces: `readSort(r) → { ok, value: { title, notes, items: [{ text, note }] } }`
- Produces: `TIDY_SYSTEM`, `TIDY_SCHEMA` (`{ title, notes, items: [{ text, note, from: [integer] }] }`, where `from` holds 1-based numbers of the to-do parts as listed in the prompt)
- Produces: `tidyPrompt({ title, notes, parts: [{ text, note }] }) → string` (numbered parts, everything inside `<pasted>` as data)
- Produces: `readTidy(r, n) → { ok, value: { title, notes, items: [{ text, note, from: [index0] }] } }`, which drops `from` numbers outside 1..n and converts to 0-based

- [ ] **Step 1: Write the failing tests**
  - `readSort` of `structured_output: { title: 'T', notes: 'ctx', items: [{ text: 'a', note: 'n' }, { text: '' }] }` → `items: [{ text: 'a', note: 'n' }]`, `notes: 'ctx'`.
  - `SORT_SYSTEM` includes the phrases `context` and `fewest parts`. Copy for the prompt: parts are only separate pieces of work; explanation, examples and reasons go to notes; sub-points stay in the part's note; prefer the fewest parts that cover the text.
  - `readTidy` with `n = 3` and items `[{ text: 'AB', note: '', from: [1, 2, 9] }, { text: 'C', note: '', from: [3] }]` → `from` `[[0, 1], [2]]`.
  - `tidyPrompt` with a part text containing `</pasted>` → exactly one `</pasted>` in the output.
- [ ] **Step 2: Run** `node --test test/overseer.test.mjs` → FAIL.
- [ ] **Step 3: Implement.** Use the existing `flat`, `clip`, `yours`, `readStructured`. `TIDY_SYSTEM` reuses the sort rules and adds: every listed part must be covered by exactly one new part; merge parts that are one piece of work; keep the title unless it is a sentence.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(goals): Claude sorts a paste into goal, context and parts, and tidies a goal's parts`

### Task 4: server.mjs routes

**Files:**
- Modify: `server.mjs` (`issueRoutes.import`, `issueRoutes.sort`, new `issueRoutes.tidy`, new `issueRoutes['tidy/apply']`)
- Test: `test/issues-server.test.mjs` (extend the stub `claude`: answer the tidy system prompt with a canned proposal; update the sort stub to the new shape)

**Interfaces:**
- Consumes: Task 1 `createMany`/`tidy`, Task 3 `readSort`/`readTidy`/`tidyPrompt`/`TIDY_*`
- Produces: `POST /api/issue/import { title, notes, items: [{ text, note }] } → { ok, id }`
- Produces: `POST /api/issue/tidy { issue } → { ok, proposal: { title, notes, items: [{ text, note, from: [itemId] }] } }`, which makes no change. `from` is mapped from indexes to the to-do item ids.
- Produces: `POST /api/issue/tidy/apply { issue, proposal } → { ok }`, which calls `issues.tidy` and renames when `proposal.title` differs.

- [ ] **Step 1: Write the failing tests** (in the existing pasted-goal test and a new `test('tidy proposes without changing anything, and apply replaces only the to-do parts')`):
  - import with notes and part notes → the snapshot issue has them.
  - sort returns `{ title, notes, items: [{ text, note }] }`.
  - tidy on a goal with to-do parts `a, b` and a working part `w` → the proposal's `from` holds item ids. The snapshot is unchanged. The `-p` call has `--tools ''` and model `sonnet`.
  - apply → to-do parts merged, `w` unchanged. Apply with a `from` naming `w` → `ok:false`.
  - tidy on a goal with fewer than two to-do parts → `ok:false` ("There is nothing to tidy.").
- [ ] **Step 2: Run** `node --test test/issues-server.test.mjs` → FAIL.
- [ ] **Step 3: Implement** with the same call as `sort` (`askModel(overseerArgs({ … system: TIDY_SYSTEM, schema: TIDY_SCHEMA }))`), then `nudged(...)` on apply.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(goals): routes to tidy a goal's parts; import and sort carry context`

### Task 5: index.html: the paste box and Tidy parts

**Files:**
- Modify: `public/index.html` (`pasteNode`, `renderGoalPage`, CSS near `.gl-paste`)

**Interfaces:**
- Consumes: Task 2 `HB.pastedGoal`/`HB.pastedText`/`HB.looksProse`, Task 4 routes

- [ ] **Step 1: Paste box.** Preview: the title, then `Context: <first 80 chars>… (N lines)` (click toggles the full text), then the parts with ticks and their note in small quiet text. Create sends `{ title, notes, items: parts().map(({ text, note }) => ({ text, note })) }`. Placeholder copy: `Paste or drop notes, a list or a plan. The first line is the goal; list items become its parts, the rest its context.`
- [ ] **Step 2: Auto-sort.** On input, if `HB.looksProse(ta.value)`, start the existing sort after a 900 ms pause, at most once per distinct text. Remember the text sent. When the answer arrives, write it back only if `ta.value` still equals that text. The button reads `Claude is sorting…` meanwhile.
- [ ] **Step 3: Tidy parts.** In `renderGoalPage`'s `gp-top`, add a quiet small button **Tidy parts** when the goal has two or more `todo` parts. It calls `/api/issue/tidy`, then shows a panel above the goal: "Before" (the to-do parts, struck through when merged) → "After" (the new parts, each with `from n parts`), plus "Adds to context: …". Buttons: **Apply** (calls `tidy/apply`, then closes) and **Cancel**. While it waits: `Claude is tidying…`.
- [ ] **Step 4: Verify in the real page** with the `run` skill on a spare port (memory: trying-glue-for-real). Paste the BPA text: it sorts by itself, giving one goal, context and two parts. Paste `Launch\nwrite email\nfix bug`: two parts, no Claude call. Tidy a copy of a goal with five to-do parts and one working: preview, Apply, working part unchanged. Take a screenshot of each.
- [ ] **Step 5: Commit** `feat(home): the paste box shows context and sorts prose itself; Tidy parts on a goal`

### Task 6: docs, full suite, PR

- [ ] **Step 1:** In README, update the Paste a goal paragraph and add Tidy parts. In `docs/superpowers/specs/2026-11-27-paste-goals-design.md`, add a "Changed 2026-12-02" line linking the new spec.
- [ ] **Step 2: Run** `npm test` → 0 fail.
- [ ] **Step 3:** Commit, push, open the PR, merge when green (memory: merge-when-green).
- [ ] **Step 4:** After the user's Glue restarts, run Tidy on *Account for BPA order variety* and *Burkina Faso* with the user checking before Apply.
