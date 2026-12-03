# Running a goal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A goal can be run: Glue starts agents on its current phase's parts (a few at once), Sonnet recaps each ready PR, one alert per PR, the owner merges (or Glue does, per goal).

**Architecture:** Pure decisions in a new `runner.mjs` (what to start, when a PR is ready, the waiting line); state on the goal in `issues.mjs`; the loop rides `issueTick` in `server.mjs`; the recap is one structured Sonnet call like Tidy's (`overseer.mjs`); the page shows Run, the status line and "PR #N ready" with the recap and Merge.

**Tech Stack:** Node ESM, `node --test`, plain page scripts.

**Spec:** `docs/superpowers/specs/2026-12-03-goal-runner-design.md`

## Global Constraints
- Run settings: `at` 1–4 (default 2), `merge` default false, per goal.
- Recap model: `SORT_MODEL` (sonnet), no tools; diff cut to 60,000 characters; output `{ text, hold, why }`.
- Never start a later phase's part; never more starts than `at` busy parts; never act outside the goal's workspace.
- One alert per PR (key: goal, part, PR number); none for Glue's own merges.
- Off: no starts, recaps or Glue merges. Paused: no starts only. Neither stops an agent.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. In this shell, prefix git/python3 with `DEVELOPER_DIR=/Library/Developer/CommandLineTools`.

## Review Focus
1. A part whose agent waits on a permission: it frees its place and the runner starts another part, but never past `at` busy.
2. A PR that turns not-ready after its recap (a new push, failing checks): Merge disappears, a new recap is made for the new head, no second alert unless it holds.
3. Run turned off while a recap call is in flight: the result is kept, but no alert and no merge follow.
4. A goal with no folder: Run pauses with the reason at once, starts nothing, and Run again after a hand pick-up resumes.
5. Merge green PRs on, recap `hold: true`: no merge; the owner sees `why`.

---

### Task 1: The run and the recap on a goal (issues.mjs)

**Files:** Modify `issues.mjs`; Test `test/issues.test.mjs`

**Interfaces — Produces:**
- `issue.run`: `{ on: bool, at: 1..4, merge: bool, paused: string|null }`, default `{ on: false, at: 2, merge: false, paused: null }` on load for old goals.
- `item.recap`: `{ pr: number, sha: string, text: string, hold: bool, why: string, at: number, told: bool } | null`.
- `setRun(ws, issue, { on?, at?, merge? })` → `{ ok }` (turning on clears `paused`; `at` clamped 1–4).
- `pauseRun(ws, issue, why)` → `{ ok }`; `endRun(ws, issue)` → `{ ok }` (on false, paused null).
- `setRecap(ws, issue, item, recap)` → `{ ok }`; `markTold(ws, issue, item)` → `{ ok }`.

- [ ] Step 1: tests `a goal carries its run: off by default, at clamped, paused cleared by Run again, kept across a restart` and `a part keeps its recap per PR head, and whether it was told`.
- [ ] Step 2: run, expect FAIL (setRun not a function).
- [ ] Step 3: implement in the store (same save path as other setters).
- [ ] Step 4: run `node --test test/issues.test.mjs`, expect PASS. Commit `feat(goals): a goal's run and a part's recap`.

### Task 2: The runner's decisions (runner.mjs, new)

**Files:** Create `runner.mjs`; Test `test/runner.test.mjs`

**Interfaces — Produces:**
- `toStart(issue, { busy(it) → bool, pickable(it) → bool, phaseNow(issue) → id|null })` → item ids to start now: to-do parts of the current phase (or all parts without phases) in order, `pickable`, at most `run.at - busyCount`, where busyCount counts the goal's parts with `busy(it)`. Empty unless `run.on && !run.paused`.
- `prReady(pr, { working })` → bool: open, not draft, `checks` is `passing` or `none`, `mergeState !== 'DIRTY'`, `review !== 'CHANGES_REQUESTED'`, `!working`.
- `mergeNow(pr)` → bool: `prReady` and `mergeState` in `['CLEAN','HAS_HOOKS','UNSTABLE']` (github.mjs's READY set; reuse its constant if exported, else export it from github.mjs).
- `waitLine(issue, { busyN, ready: n, stopped: n })` → `''` while something is busy or startable; else `"Waiting on you: 2 PRs to merge · 1 part stopped"` (parts left out at 0; "Waiting on you" alone never).

- [ ] Step 1: tests `toStart takes the current phase's to-do parts in order, never past at busy`, `toStart starts nothing off, paused, or in a later phase`, `a PR is ready when checks pass, no conflict, no requested changes, its agent idle`, `Merge shows only when GitHub would merge`, `the waiting line counts PRs to merge and stopped parts`.
- [ ] Step 2: FAIL (module missing). Step 3: implement. Step 4: PASS. Commit `feat(goals): the runner's decisions`.

### Task 3: The recap call (overseer.mjs)

**Files:** Modify `overseer.mjs`; Test `test/goal-sort.test.mjs`

**Interfaces — Produces:** `RECAP_SYSTEM`, `RECAP_SCHEMA` (required `text`, `hold`, `why`), `recapPrompt({ goal, notes, part, note, pr: { number, title, body }, diff })` (all inside data tags; diff cut to 60,000 with a "(cut)" line), `readRecap(r)` → `{ ok, value: { text ≤ 1500, hold: bool, why ≤ 300 } }`.

- [ ] Step 1: tests `a recap reads text, hold and why; empty text is no recap` and `what a recap is asked keeps the diff in its tag and cuts it`.
- [ ] Step 2: FAIL. Step 3: implement; the system prompt: what changed, what to check, anything risky or not what the part asked; `hold` only for that. Step 4: PASS. Commit `feat(goals): the PR recap call`.

### Task 4: The loop, routes and merges (server.mjs)

**Files:** Modify `server.mjs`; Test `test/runner-server.test.mjs` (new; harness copied from `test/issues-server.test.mjs`: stub claude for launches, stub gh for PRs and `pr diff`, `pr merge`)

**Interfaces:**
- Consumes Task 1–3.
- `pickUpItem(ws, wsCtx, i, it, { anyway })` — the `pickup` route's body as a function the route and the runner share (returns the same results).
- Routes: `issue/run` `{ issue, on?, at?, merge? }`; `issue/part-merge` `{ issue, item, number, sha }` (merges a part's PR without a live session, through `github.merge`, slug checked with `slugUsableIn`).
- `issuePrompt` adds, for a running goal: "When it works, commit, push your branch and open a pull request. Do not merge it."
- Snapshot: each item gets `pr: { number, sha, ready, mergeNow, why }|null` (from `github.forSession(common, branch)` over its branches) next to `recap`.
- `runTick()` at the end of `issueTick`: per running goal — no folder → `pauseRun` "pick up one part by hand first, to set where it runs"; else start `toStart` parts one by one with `pickUpItem` (a failure → `pauseRun` with its error). Per part of a running goal whose PR is `prReady` and has no recap for its head: queue a recap (one at a time per workspace; `gh pr diff` with `ghEnvFor(ws)`), save it, then — if the run is still on — alert once (`notifyIn([ws], …)`, `markTold`) unless told already for this PR number and not hold; with `run.merge` and `!hold` and `mergeNow`, merge.
- Run ends by itself when every part is done.

- [ ] Step 1: tests `Run starts the current phase's parts, two at once, and the next when one stops working`, `a goal with no folder pauses with why`, `a ready PR gets one recap and one alert; Merge from the part merges it`, `with merge on, a recap that holds is not merged; one that does not is`, `Run off: nothing starts, no recap`.
- [ ] Step 2: FAIL. Step 3: implement. Step 4: `node --test test/runner-server.test.mjs test/issues-server.test.mjs` PASS. Commit `feat(goals): run a goal: start parts, recap ready PRs, merge`.

### Task 5: The page

**Files:** Modify `public/home-board.js` (goalOf: `run` words; an item tip `ready` "PR #N ready" with acts `['recap','merge']`, or "PR #N · waits for a review"), `public/index.html` (goal menu "Run…" panel: on, at once 1–4, Merge green PRs myself; goal line "Running · 2 at once" / "Paused: …" / waiting line; the branch panel and the goal page's part row show the recap, `why` when held, and **Merge #N** → `issue/part-merge`); Test `test/home-goals.test.mjs`.

- [ ] Step 1: tests `a running goal's line says running, paused or what it waits for` and `a part whose PR is ready shows PR #N ready with recap and merge`.
- [ ] Step 2: FAIL. Step 3: implement; parse-check the inline scripts. Step 4: PASS; real-page check on the spare panel (4799, watcher off, notifications off) with screenshots. Commit `feat(home): run a goal, recaps and Merge on Home`.

### Task 6: Docs

**Files:** `README.md` (Goals › Running a goal), the toolbox key comment in `server.mjs` near `TOOLBOX_FILE` (stale since #134).
- [ ] Write; `npm test` green; commit `docs: running a goal`.
