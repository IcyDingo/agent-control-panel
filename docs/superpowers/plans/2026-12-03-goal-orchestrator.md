# Goal orchestrator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Opus orchestrator per running goal that starts its parts' agents and writes their recaps, inside Glue's limits, visible on the goal's page.

**Architecture:** The orchestrator is the goal's space main agent with `slot.goal` set. glue-mcp offers goal tools when Glue's hello says `goal`; server.mjs serves them on `/agent/*` with the goal's rules; the run tick starts/retires it; the page shows a card.

**Tech Stack:** Node ESM, `node --test`, plain page scripts.

**Spec:** `docs/superpowers/specs/2026-12-03-goal-orchestrator-design.md`

## Global Constraints
- Orchestrator model: `glue().mainAgents.model`; flags `MAIN_FLAGS` (no Edit/Write/NotebookEdit).
- `start_part` limits: run on, not paused, part to do (pickable) and in the current phase, busy < `at`, live < 2×`at`.
- Never merge from a tool; recap at the PR's current head only; alert once per PR (as #135).
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; prefix git/python3 with `DEVELOPER_DIR=/Library/Developer/CommandLineTools`.

## Review Focus
1. An orchestrator key used after Stop running or after the goal is deleted: every act refused.
2. `start_part` on a part another goal owns, or a part id of another workspace: "no such part".
3. A watcher main agent already in the goal's space: replaced, not doubled.
4. The orchestrator stops (crash or limit) while the run is on: the run pauses with why; not restarted in a loop.
5. `write_recap` for a PR head that changed since it read it: refused.

---

### Task 1: The slot knows its goal; the run knows its mode
**Files:** `workspaces.mjs`, `issues.mjs`; tests `test/workspaces.test.mjs`, `test/issues.test.mjs`.
- `setMain(..., { goal })` keeps `goal` (an id, ≤ 64); `spacesOf` shows `main.goal`; `mainOf` returns it.
- `issue.run.orch`: boolean, default true (old data: true); `setRun({ orch })`.
- [ ] tests `a main agent's slot can be a goal's orchestrator` and `a run is with an orchestrator unless turned off` → FAIL → implement → PASS → commit `feat(goals): an orchestrator's slot and the run's mode`.

### Task 2: What the orchestrator is told, and its tools
**Files:** `mains.mjs` (`goalBrief({ goal, at, merge, models })`), `glue-mcp.mjs` (tools `read_goal`, `start_part`, `write_recap` marked `goal: true`; hello `goal: true` offers them and the worker tools tell/interrupt, never start_worker); tests `test/mains.test.mjs`, `test/glue-mcp.test.mjs`.
- [ ] tests `an orchestrator is told its goal, its limits and that it never merges` and `goal tools are offered only to an orchestrator` → FAIL → implement → PASS → commit `feat(goals): the orchestrator's brief and tools`.

### Task 3: The server
**Files:** `server.mjs`; test `test/orchestrator-server.test.mjs` (harness from runner-server + agent-api's key reading).
- `agentHello`: a goal slot → `{ goal: true, instructions: goalBrief(...) }`.
- `AGENT.goal` (read_goal), `AGENT.part` (start_part `{ part, task, model? }` → `pickUpItem` with the task first, then the standard part prompt), `AGENT.recap` (write_recap `{ part, text, hold, why }` → the #135 keep-recap path: alert once, merge per switch). tell/interrupt also reach the goal's part sessions. Acts need the orchestrator up and the run on.
- runTick: orchestrator mode → no automatic starts or Sonnet recaps; start the orchestrator when none is up (folder needed), pause when one that was up went down.
- Notices: a part's PR turning ready is news for its space's main agent (noticeKey includes it; `said` says "PR #N is ready: write its recap").
- Stop running / run over / goal deleted → retire the orchestrator, clear its slot.
- issuesView: `orch: { sessionId, state, said, at }` for a goal with one.
- [ ] tests: `Run starts an orchestrator in the goal's space, and Glue starts no part itself`, `start_part starts a part inside the limits and refuses a later phase or a full run`, `write_recap keeps the recap, alerts once, and merges per the switch`, `a part's PR turning ready wakes the orchestrator`, `Stop running retires the orchestrator and its key does nothing` → FAIL → implement → PASS → commit `feat(goals): the goal orchestrator`.

### Task 4: The page
**Files:** `public/home-board.js` (run words: "Orchestrator working" etc.), `public/index.html` (Run panel switch "With an orchestrator (Opus)"; goal page card: state, what it said, Open, Tell it…); test `test/home-goals.test.mjs`.
- [ ] test `a goal run by an orchestrator says what it is doing` → FAIL → implement → PASS; spare-panel check; commit `feat(home): see and talk to a goal's orchestrator`.

### Task 5: Docs
- [ ] README › Running a goal › The orchestrator; `npm test` green; commit `docs: the goal orchestrator`.
