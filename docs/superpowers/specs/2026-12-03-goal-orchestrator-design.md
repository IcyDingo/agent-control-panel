# A goal orchestrator (design)

The owner asked for a goal orchestrator: an agent that runs a goal and starts its parts' agents, that they can see working
and talk to ("working on parts in phases should have their own main agent that can spawn sub agents"; "how do we see
the orchestrator working?"). #135 made Glue's own loop run a goal; this adds the agent. Approved 2026-12-03 ("build it").

## What it is
- One orchestrator per running goal: an Opus Claude Code session, the **main agent of the goal's space**, keyed to the
  goal. It runs the goal phase by phase, keeping what it learned from one phase for the next.
- Run gets **With an orchestrator** (on by default). Off, Run is #135's plain loop.
- It starts parts' agents as its workers (`start_part`, with a task it writes from the goal, the notes and what earlier
  parts did), reads their PRs and conversations, tells or interrupts them, writes each ready PR's recap (`write_recap`,
  instead of Glue's Sonnet call), and may propose parts (the toolbox's `propose_parts`; the owner confirms).
- **Glue enforces**, whatever it asks: never more than `at` parts busy (and 2×`at` live); only the current phase's parts;
  part agents are told to open a PR and never merge; Glue merges only with the goal's switch on and a recap that does
  not hold; it edits no files (Edit/Write/NotebookEdit taken away); it reaches only its goal and its space.
- It sleeps between events: Glue's main-agent notices wake it when a part's agent stops, fails or waits on the owner,
  and when a part's PR turns ready (a PR-ready line in the notice).
- **Seeing it**: on the goal's page, an orchestrator card at the top: its state and what it said last, Open, and a line
  to tell it something. On Home, the goal's line says what the run is doing, as now. Its conversation is the run log.

## Rules
- Run on (orchestrator mode), goal has a folder, no orchestrator up: Glue starts one in the goal's space (cwd = the
  goal's folder; login = the goal's choice; model = Settings › Glue › main agents' model). A watcher main agent the
  space had is replaced (retired, as Turn off does). A start that fails pauses the run with why. No folder: paused,
  as in #135.
- In orchestrator mode Glue's loop does not start parts and does not call Sonnet for recaps; it still alerts once per PR
  (when the orchestrator writes the recap) and merges per the switch.
- Paused: `start_part` refuses (the orchestrator is told why). Stop running / every part done: the orchestrator is
  retired (stopped, off the board, conversation kept).
- One that stopped (crashed, limit) is started again on the next tick only after the owner presses Resume: a run whose
  orchestrator went down pauses with "the orchestrator stopped".

## Approaches
- Picked: the goal's space main agent with goal tools (reuses keys, notices, retire, Home rows).
- Rejected: a new kind of session beside main agents (a second key system and notice path for the same thing).
- Rejected: one per phase (loses what one phase taught the next; the owner may still ask for it).

## Left to the builder
Tool wording; what read_goal lists; the card's look (tint, no borders; secondary things only when open).
