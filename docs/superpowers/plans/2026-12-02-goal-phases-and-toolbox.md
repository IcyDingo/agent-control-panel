# Goals with phases, and a Glue toolbox — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Goals can have phases where only the current phase hands out work, and any Claude Code session can propose a goal (or parts) through a Glue toolbox, as drafts the user confirms on Home.

**Architecture:** Phases live on the issue (`phases: [{id,title}]`, `item.phase`) in issues.mjs; one flat shape (`phases: [titles]`, items with a `phase` index) travels through paste, sort, import and drafts. A new stdio MCP server (glue-tools.mjs) is registered per connected Claude login with a per-login key; it posts to `/tools/<verb>` on the panel, which places the call like that login's sessions and stores proposals in drafts.mjs.

**Tech Stack:** Node ESM, standard library only; `node --test`; plain page scripts (public/index.html, public/home-board.js).

**Spec:** docs/superpowers/specs/2026-12-02-goal-phases-and-toolbox-design.md

## Global Constraints
- Node standard library only; no new dependencies.
- Agents never create or change goals: every toolbox write is a draft the user confirms.
- The seal: a toolbox call reads or proposes only into a workspace that uses its login.
- Limits: 12 phases, phase title 80 characters; 50 parts per goal across phases; title 120, part 300, part note 1000, notes 4000.
- Drafts: at most 20 per workspace, kept 7 days, in the panel's data folder (0600).
- MCP server name `glue-tools`; allow rule `mcp__glue-tools`; registered with `claude mcp add-json --scope user`, never by editing `.claude.json`.
- Look: tint over coloured borders, short counts, secondary things only when expanded, flat dots.
- Copy: plain words, "goal", "part", "phase".

## Review Focus
1. A goal with phases where the current phase's parts are all working (none to do): "Pick up next" must offer nothing from a later phase, and Home must not say "nobody on it" with a later part.
2. Removing, emptying or moving parts out of a phase mid-flight: the current phase recomputes (an empty phase never blocks).
3. Toolbox key mismatch after a restart (keys file lost, or `.claude.json` edited): Glue re-registers rather than leaving a tool that always gets 403.
4. A toolbox call from a folder whose repo belongs to a workspace that does not use the caller's login lands in the login's home workspace, never the other one.
5. Old goals (no `phases` field) and old drafts files load unchanged; a phased goal round-trips through pastedText/pastedGoal.

---

### Task 1: Phases in the goal store

**Files:** Modify `issues.mjs`; Test `test/issues.test.mjs`

**Interfaces:**
- Produces: `export function phaseNow(issue) → phaseId | null` (first phase with a part not done; phases with no parts skipped; null when no phases or all done).
- `createMany(ws, [{ title, notes?, phases?: [title], items: [{ text, note?, phase?: index }], folder? }])` — `phases` titles make `issue.phases`; an item's `phase` index maps to that phase's id; when phases exist an item without a valid index goes to phase 0. `folder` (absolute) sets `issue.folder`.
- `addItem(ws, issue, text, { note = '', phase } = {}) → { ok, id }` — phase id, else `phaseNow`, else the last phase.
- `addPhase(ws, issue, title) → { ok, id }` — first phase of a flat goal takes every part.
- `renamePhase(ws, issue, phase, title)`, `removePhase(ws, issue, phase)` (refused while it has parts unless it is the only phase, which makes the goal flat), `setItemPhase(ws, issue, item, phase)`.
- `tidy(ws, id, { notes, items, phase })` — with `phase`, only that phase's to-do parts are in scope and the new parts get it.

- [ ] **Step 1: Write failing tests** in test/issues.test.mjs:
  - `phases: createMany makes them, parts land in theirs, phaseNow is the first not done` — create `{ title:'G', phases:['Design','Build'], items:[{text:'a',phase:0},{text:'b',phase:1},{text:'c'}] }`; assert 2 phases with ids, `a` and `c` in Design, `b` in Build; `phaseNow` = Design's id; tick a and c → Build's id; tick b → null.
  - `an empty phase never blocks, and old goals have no phases` — `addPhase` an empty third phase between; reload from file: an issue saved without `phases` loads with `phases: []` and items' `phase: null`.
  - `addItem goes to the current phase; addPhase on a flat goal takes every part; removing the only phase makes it flat; a phase with parts is not removed` .
  - `setItemPhase moves a part; an unknown phase is refused`.
  - `limits: 12 phases, 80-character titles` (13th refused; 81 chars refused).
  - `tidy with a phase touches only that phase` — two phases each with two to-do parts; tidy phase 1's two into one; phase 2's parts unchanged; the new part is in phase 1; a `from` naming a phase-2 part is refused.
  - `createMany keeps a folder` — absolute folder kept, relative refused.
- [ ] **Step 2: Run** `node --test test/issues.test.mjs` — Expected: the new tests FAIL.
- [ ] **Step 3: Implement** in issues.mjs: `itemIn` keeps `phase` (8-hex id or null); `issueIn` keeps `phases` (`[{id,title}]`, ≤12, valid ids) and nulls an item's `phase` whose id is not among them (and sets every null to phase 0 when phases exist). `newItem` takes `phase`. The methods above; `PHASE_MAX = 80`, `PHASES_MAX = 12`.
- [ ] **Step 4: Run** `node --test test/issues.test.mjs` — Expected: all PASS.
- [ ] **Step 5: Commit** `feat(goals): phases in the goal store: only the current phase hands out work`

### Task 2: The paste format reads and writes phases; Home's view of a phased goal

**Files:** Modify `public/home-board.js`; Test `test/paste-goals.test.mjs`, `test/home-board.test.mjs`

**Interfaces:**
- `pastedGoal(text)` returns `{ title, notes, items }` as now, plus `phases: [title]` (only when there are any) and each item a `phase` index (only then).
- `pastedText(g)` writes `## Phase N: title` before each phase's parts.
- `phaseNow(issue)` (same rule as Task 1) exported on HomeBoard; `goalOf` limits `ahead` to to-do parts of the current phase (all to-do when no phases) and adds `phase: { at: 1-based index, of: count, title } | null`.

- [ ] **Step 1: Write failing tests:**
  - paste-goals: `phase lines start phases; parts before the first go into Start` — `'Plan\n> why\n## Phase 1: Design\n- a\n  - n\nPhase 2 - Build\n- b\n### Later\n- c'` → title Plan, notes `why\nLater`, phases `['Design','Build']`, items `a`(note n, phase 0), `b`(phase 1), `c`(phase 1). `'Plan\n- x\nStage 1: Go\n- y'` → phases `['Start','Go']`, x phase 0, y phase 1. `Step 2:` and `phase 3 —` (lower case, dash) count; `Phases of the moon` does not.
  - paste-goals: round trip `pastedGoal(pastedText(g)) deepEquals g` for a phased goal; a goal without phases has no `phases` key (existing tests unchanged).
  - home-board: `goalOf: only the current phase is ahead` — phases Design (a working), Build (b todo): `ahead` is empty, move is "moving" not "nobody"; `phase` = `{at:1,of:2,title:'Design'}`; when a is done, ahead = [b], phase at 2.
- [ ] **Step 2: Run** `node --test test/paste-goals.test.mjs test/home-board.test.mjs` — Expected: new tests FAIL.
- [ ] **Step 3: Implement.** Phase line: `/^(?:#{1,6}\s*)?(?:phase|stage|step)\s*(?:\d{1,2}\s*)?[:.)\-–—]\s*(.+)$/i` or `…\s+\d{1,2}\s+(.+)` — title is the captured text, cleaned. A phase line is never a part or context.
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Commit** `feat(home): pasted plans keep their phases; only the current phase is ahead`

### Task 3: Claude's sort answers with phases

**Files:** Modify `overseer.mjs`; Test `test/goal-sort.test.mjs`

**Interfaces:** `SORT_SCHEMA` gets required `phases: string[]` (≤12, ≤80 each; empty when none) and `PART` an optional-in-practice `phase: integer ≥ 0` — schema keeps `additionalProperties:false`, so PART lists `phase` with `required: ['text','note','phase']` and `-1` meaning none. `readSort` returns the Task 2 shape (no `phases` key when empty; `phase` index only then, clamped; out-of-range → 0).

- [ ] **Step 1: Failing tests:** `readSort keeps phases and drops phase marks when there are none`; `SORT_SYSTEM says to use phases only for ordered stages` (assert it matches `/phases only when/i`).
- [ ] **Step 2: Run** `node --test test/goal-sort.test.mjs` — FAIL.
- [ ] **Step 3: Implement** in `sortValue`, GOAL_RULES line: "Use phases only when the text describes ordered stages (first this, then that): give their titles in order and each part's phase number from 0; otherwise phases is empty and every part's phase is -1."
- [ ] **Step 4: Run** — PASS. Also `node --test test/issues-server.test.mjs` (its sort stub answers without phases; `readSort` must accept that).
- [ ] **Step 5: Commit** `feat(goals): Claude's sort keeps a plan's phases`

### Task 4: Server routes for phases

**Files:** Modify `server.mjs`; Test `test/issues-server.test.mjs`

**Interfaces:** `issueRoutes.import` passes `phases`, items' `phase`, and (Task 5) `draft`. New routes `phase/add {issue,title}`, `phase/rename {issue,phase,title}`, `phase/remove {issue,phase}`, `item/phase {issue,item,phase}`. `pickup {issue,item,anyway?}` and a form launch (`body.issue.anyway`) refuse a part of a later phase unless `anyway`: error `It waits for <title>. Start it from its menu to begin it now.` `tidy {issue}` sends only the current phase's to-do parts and returns `proposal.phase`; `tidy/apply` passes it to `issues.tidy`.

- [ ] **Step 1: Failing test** `phases: only the current phase is picked up, unless on purpose; tidy stays in its phase` — import a goal with phases Design[a], Build[b]; `pickup b` → ok:false matching `/waits for Design/`; `pickup b anyway:true` → ok (needsForm or launched); `phase/add`, `item/phase`, `phase/remove` round trip through the snapshot.
- [ ] **Step 2: Run** `node --test test/issues-server.test.mjs` — FAIL.
- [ ] **Step 3: Implement** (helper `laterPhase(i, it) → title | null`).
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(goals): routes for phases; a later phase's part starts only on purpose`

### Task 5: Drafts and the toolbox endpoint

**Files:** Create `drafts.mjs`, `toolbox.mjs`; Modify `server.mjs`; Test `test/drafts.test.mjs`, `test/toolbox-server.test.mjs`

**Interfaces:**
- `createDrafts({ file, now }) → { list(ws), add(ws, d) → {ok,id}, take(ws,id) → draft|null, drop(ws,id) }` — drafts `{ id, at, kind: 'goal'|'parts', from: { folder, name }, goal?: {title,notes,phases?,items}, issue?, phase?, parts? }`; keeps ≤20 per workspace (oldest go), drops older than 7 days on load and on add.
- toolbox.mjs: `goalFromTool(args) → { ok, goal } | {ok:false,error}` (nested `phases:[{title,parts}]` or `parts` → the flat shape, validated with the Global limits); `toolboxEntry({ node, script, port, login, key, electron }) → { type:'stdio', command, args, env }`; `toolboxCurrent(claudeJson, want, keyHash) → boolean`; `allowToolbox(settings) → boolean` (adds `mcp__glue-tools` to `permissions.allow` once; true when changed).
- server.mjs: `POST /tools/<verb>` — no Origin; `x-glue-tools-key` hashed and looked up in the toolbox keys (`dataDir/toolbox.json`: login id → key hash) → login; workspace = `wsFor({ sessionId: '', cwd, login })`; 403 otherwise. Verbs: `propose_goal`, `propose_parts`, `list_goals`, `read_goal` → `{ ok, text }`. Page routes: `draft/dismiss {id}`, `draft/parts {id}` (adds the parts to their goal, into the named phase or the current one). `import {…, draft}` takes the draft, sets the goal's folder from it, and drops it. Snapshot gets `drafts: drafts.list(wsId)`.

- [ ] **Step 1: Failing tests.** drafts.test.mjs: `keeps 20, drops after 7 days, survives a reload, take removes`. toolbox-server.test.mjs (real server, throwaway HOME, connected default login, toolbox key file written by the test via a stub `claude mcp add-json` — see Task 7 — or seeded `dataDir/toolbox.json`): `propose_goal makes a draft in the right workspace; Create from it keeps its folder and drops it`; `a wrong key or an Origin is refused`; `list_goals and read_goal read this workspace only`; `propose_parts lands on its goal; draft/parts adds them to the current phase`.
- [ ] **Step 2: Run** `node --test test/drafts.test.mjs test/toolbox-server.test.mjs` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(goals): drafts, and the toolbox endpoint that proposes them`

### Task 6: glue-tools.mjs, the toolbox MCP server

**Files:** Create `glue-tools.mjs`; Test `test/glue-tools.test.mjs`

**Interfaces:** `export const TOOLS` (four tools with JSON Schemas matching Task 5's verbs) and `export function createServer({ call, write })` as glue-mcp.mjs (initialize, tools/list, tools/call; ping), where `call(verb, args)` posts `{ ...args, cwd: process.cwd() }` with header `x-glue-tools-key: GLUE_TOOLS_KEY` to `http://127.0.0.1:GLUE_PORT/tools/<verb>`. Glue unreachable → tool error "Glue did not answer, so nothing was proposed…". The initialize `instructions` say: propose only when the user asks for a goal or parts; pass the plan as agreed; never say the goal exists.

- [ ] **Step 1: Failing tests** `lists four tools; a call goes to its verb with the folder; Glue down is an error, not a crash`.
- [ ] **Step 2: Run** `node --test test/glue-tools.test.mjs` — FAIL.
- [ ] **Step 3: Implement** (stdio main guarded like glue-mcp.mjs).
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(toolbox): glue-tools, an MCP server any Claude Code session can use`

### Task 7: Install the toolbox in every connected login

**Files:** Modify `server.mjs`, `toolbox.mjs`; Test `test/toolbox.test.mjs`, `test/toolbox-server.test.mjs`

**Interfaces:** `ensureToolbox(login)` — only for `login.info.connected` Claude logins; reads `login.profile.config` (`.claude.json`) for `mcpServers['glue-tools']`; when `!toolboxCurrent(...)`: new key, `claude mcp remove --scope user glue-tools` (failure ignored) then `claude mcp add-json --scope user glue-tools <json>` under `envOf(login)`, keeps the key hash in `dataDir/toolbox.json`; then `allowToolbox` on its settings.json (with the same backup as addHooks). Called where `ensureGhHook` is (serverUp loop, refreshInfo, syncAll). `createLogin` writes `permissions.allow: ['mcp__glue-tools']` with the hooks, and the login is ensured once connected.

- [ ] **Step 1: Failing tests.** toolbox.test.mjs: `toolboxEntry carries port, login and key; toolboxCurrent is false for another node, script, port or key; allowToolbox adds once`. toolbox-server.test.mjs: stub `claude` handles `mcp add-json` by writing the entry into `$CLAUDE_CONFIG_DIR/.claude.json` or `~/.claude.json`, and logs calls; `a connected login gets the toolbox and the allow rule at start; a login not connected does not`; then use the key from that entry for Task 5's calls.
- [ ] **Step 2: Run** `node --test test/toolbox.test.mjs test/toolbox-server.test.mjs` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(toolbox): Glue installs its toolbox in every connected Claude login`

### Task 8: The page: phases, drafts, Add phases, Start it now anyway

**Files:** Modify `public/index.html`

- Goal page: parts grouped under phase heads (`gp-phase`): title, "now" / "waits for X" / "✓ done" (done phases folded, open on click); a later phase's part shows no Pick up, its menu has **Start it now anyway** (`pickUp(i, it, { anyway: true })`) and **Move to phase…**; head menu adds **Add phases** (flat goal) / **Add a phase**, phase menu **Rename** / **Remove** (when empty). "Pick up next" and Tidy use the current phase.
- Home goal row: "Phase 2 of 3 · Build" after the progress.
- Drafts above the goal list: "<name> proposes a goal: <title> · N phases · M parts" with Review / Dismiss; Review opens the paste box with `HB.pastedText(goal)` and remembers the draft id for Create. Parts drafts on their goal's page with Add / Dismiss.
- Paste preview groups parts under phase titles.

- [ ] **Step 1:** Implement; parse-check the inline scripts.
- [ ] **Step 2:** Real page on a spare port (watcher off, notify off): a pasted plan with phases → Create → goal page shows phases, a later part has no Pick up; a draft posted with the toolbox key shows on Home and Review → Create works. Screenshot each.
- [ ] **Step 3: Commit** `feat(home): phases on a goal's page, proposed goals on Home`

### Task 9: Docs

**Files:** Modify `README.md` (Goals: Phases; Glue's toolbox), `docs/superpowers/specs/2026-12-02-goal-context-and-tidy-design.md` (a "Changed" line: Phase lines are phases).

- [ ] **Step 1:** Write; `npm test` — Expected: 0 failing.
- [ ] **Step 2: Commit** `docs(goals): phases and Glue's toolbox in the README`
