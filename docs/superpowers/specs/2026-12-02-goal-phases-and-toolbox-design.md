# Goals with phases, and a Glue toolbox in every Claude Code session

**Asked (2026-12-02):** "can we also make so we can add phases with sub items? fx chatting - we come up with a plan, tell
the agent to create goal according to plan?" The user picked: **phase 2 waits** until phase 1 is done, and **a tool in
every Claude Code session** (not only Ask Glue, not copy-paste), and said "expand tool box": build it as Glue's
general toolbox for every session, starting with goal tools, so more can be added later.

## Why
Planning happens in a chat with an agent. Today the plan dies in that chat: no agent can make a goal, and a goal's
parts are one flat list with no order. A plan has an order (design, then build, then launch), and handing out
phase 3 work while phase 1 is open wastes agents and makes conflicting work.

## Goals
- A goal can have **phases**, each with its parts. Goals without phases work exactly as today.
- **Only the current phase hands out work.** The current phase is the first one with a part not done. "Pick up next"
  (and, later, the goal orchestrator) take parts only from it. When its last part is done, the next phase opens.
- **Any Claude Code session can propose a goal** (with phases, or without) or new parts for an existing goal, through
  a Glue tool. Nothing is created until the user clicks on Home: a proposal is a draft.
- The paste box reads phases too, so a plan pasted by hand gives the same goal.

## Non-goals / anti-goals
- An agent never creates, changes or deletes a goal by itself. Every write is a draft the user confirms (the same
  rule as Ask Glue: "proposes, you confirm").
- No phases inside phases. No dates or deadlines on phases.
- The toolbox never reaches another workspace, Glue's settings, logins or tokens, and never starts or messages
  agents (main agents keep their own, separate tools).
- Phases must not trap the user: they can always start a later part on purpose.

## Data (issues.mjs)
- `issue.phases`: `[{ id, title }]` in order, or empty (no phases).
- `item.phase`: a phase id, or null when the goal has no phases.
- The current phase: the first phase that has any part not `done`; none when all are done. A phase with no parts is
  skipped (it never blocks).
- `createMany` takes `phases: [{ title, parts: [{ text, note }] }]` as an alternative to `items` (if both are given,
  `phases` wins). Limits: 12 phases, title 80 characters; the 50-part limit counts all phases together.
- Adding a part by hand puts it in the current phase (or the last phase when all are done). A part can be moved to
  another phase from its menu. Phases can be renamed, added at the end, and removed when empty.
- **Phases by hand:** a goal without phases has **Add phases** on its page; its parts all go into the first phase
  (titled by the user). Removing the last phase (it must be empty, or it is the only one) makes the goal flat again,
  and its parts' `phase` becomes null. The rule the data keeps: `phases` empty ⇔ every `item.phase` is null.
- Tidy parts works within one phase at a time: it merges only parts of the same phase (the proposal never merges
  across phases).

## The goal page and Home
- The goal page lists parts under their phase titles. The current phase reads "now"; a later one "waits for
  <phase title>"; a finished one shows its parts collapsed with a tick (only expanded on click, per the look prefs).
- A part in a later phase has no Pick up button; its menu has **Start it now anyway** (the deliberate way round).
- Home's goal row adds "Phase 2 of 3 · Build" next to its progress; "Next:" shows the current phase's first to-do part.

## Paste format (home-board.js) and Claude's sort
```
Goal title
> context
## Phase 1: Design
- Wireframes
  - note
## Phase 2: Build
- API endpoint
```
A heading line (`#`–`######`) or plain line that starts with `Phase`, `Stage` or `Step` followed by a number or a colon
(case ignored) starts a phase; its title is the text after the number and colon ("Design"). Parts under it belong to
it. Other headings stay context, as in #132. Parts before the first phase line go into a first phase called "Start"
if any phase exists. `pastedText` writes phases back as `## Phase N: title`, so the round trip holds. Claude's sort
(SORT_SCHEMA) gets an optional `phases` and is told to use phases only when the text describes ordered stages.

## The toolbox (new: glue-tools.mjs)
- An MCP server on stdio, like glue-mcp.mjs (Node standard library only), registered **per Claude login** at user scope
  as the server `glue-tools` (not `glue`, which main agents' own config uses). Glue installs it the same way it
  installs its hooks: in the "Turn on live updates" flow, which already notices what is missing per login and offers
  to add it. It is registered with `claude mcp add --scope user glue-tools -- <node> <path>` run with that login's
  `CLAUDE_CONFIG_DIR`, never by editing `.claude.json` by hand (Claude Code rewrites that file). The registration
  carries that login's id and a **per-login key** (env `GLUE_LOGIN`, `GLUE_TOOLS_KEY`; Glue keeps only the key's
  hash, as for main agents).
- **Installed without a click, like the GitHub-account hook** (`ensureGhHook`): for every login that is connected,
  at start and when a login connects; new logins get it when Glue creates them. On start Glue re-registers when the
  node or script path in the registration no longer matches (an app or Homebrew upgrade moved them). It does not
  change what "connected" means, so no banner comes back.
- Glue also adds `mcp__glue-tools__*` to that login's allowed tools in `settings.json`: no tool changes anything
  without the user's click on Home, so asking permission for each call would be noise.
- Each call posts to Glue at `http://127.0.0.1:<port>/tools/<verb>` with the session's working folder (the MCP
  server's `process.cwd()`, which Claude Code sets to the session's folder) and its key. Glue checks the key, then
  places the call the way it places that login's sessions (`wsFor`): the workspace the folder's repository is in,
  among the workspaces that use this login, else the login's home workspace. So a planning chat in `~` or a scratch
  folder works too. **The seal:** a call only ever reads or proposes into a workspace that uses its login; naming
  another workspace's folder gets the home workspace, never that one. Like hooks, a request with an Origin header
  is refused. When Glue
  is not running, the tool says so and nothing happens.
- Tools, first set:
  - `propose_goal { title, context?, phases?: [{ title, parts: [{ text, note? }] }], parts?: [{ text, note? }] }`
    → a draft on Home. Returns "Proposed: the owner sees it on Home and creates it with a click."
  - `propose_parts { goal, phase?, parts: [{ text, note? }] }` → a draft of new parts for an existing goal, shown on
    that goal (into `phase` by title, else the current phase).
  - `list_goals` (read only) → this workspace's goals: id, title, phases with "now/waits/done", each part's state
    and who is on it. So an agent can check before proposing a duplicate.
  - `read_goal { goal }` (read only) → its context, phases, parts with notes, file names.
- The tool descriptions tell the agent to propose only when the user asks for a goal or parts, and to pass the plan as
  agreed in the chat, with the context it needs.

## Drafts on Home
- Glue keeps proposals (drafts) per workspace, at most 20, for 7 days, in its own folder (they survive a restart).
- Home shows each above the goal list: "<session name or folder> proposes a goal: <title> · 3 phases · 8 parts" with
  **Review** and **Dismiss**. Review opens the paste box filled with the goal as text (the format above), with the
  normal preview, ticks and **Create goal**; creating removes the draft. Dismiss removes it.
- Proposed parts show on their goal's page the same way: "<who> proposes 3 parts for Build" with **Add** / **Dismiss**
  and the list.
- The agent's tool result never claims the goal exists.
- A draft remembers the folder (and its repository) it came from. Create gives the new goal that folder, so its first
  Pick up starts there instead of asking.

## Approaches
- **Picked: a toolbox in every session** (user's choice). Works in any chat (Glue-started, Terminal, desktop app),
  installed per login once, grows by adding tools.
- Rejected: only Ask Glue proposes goals (planning would have to move into Ask Glue).
- Rejected: copy-paste only (kept as the fallback: the paste box reads the same format).
- Phases: picked "phase 2 waits" (user's choice) over phases as plain headings.

## Left to the builder
How phase headings and "waits for" look (keep to tint, short counts, flat dots); the drafts' file format; exact tool
description wording; how "Move to phase" is offered in the part's menu.

## Calls I made (for the user to check)
- Glue installs the toolbox (and its allow rule) in every connected login by itself, like the GitHub-account hook,
  and repairs it after an upgrade. No banner, no click.
- A call is placed like a session of that login: its repo's workspace, else the login's home workspace; it can never
  read or propose into a workspace that doesn't use that login.
- A proposed goal keeps the folder it was planned in.
- Flat goals get **Add phases** (existing parts go into phase 1); removing the last phase makes it flat again.
- A later part can still be started via its menu ("Start it now anyway"), so phases never trap you.
- The toolbox tools are pre-allowed (no permission prompt), because none changes anything without your click.
- Proposals land as drafts on Home, not straight in the paste box, so several can wait and none is lost if Home is closed.
- The first toolbox is the four goal tools above; others can be added the same way later.
