# Running a goal: Glue starts its parts, recaps each PR, you merge

Date: 2026-12-03. Status: design, for review.

## Intent
The owner wants Glue to start the agents for a goal, not to start each part by hand: "this goal orchestrator should
start agents etc". It must stop at every pull request with a recap, so they can "go through it and press merge or
something". Some goals may merge green PRs without them: picked "C, with A as the default for each goal".

So: a goal can be **run**. While it runs, Glue starts agents on the parts of its current phase, a few at once, and
starts the next part as one finishes. When a part's PR is ready, Claude reads it and writes a recap, and the PR waits
for the owner's Merge, unless that goal is set to merge green PRs itself.

## Goals
- **Run** on a goal (its menu, and its page): on/off, how many agents at once (1–4, default 2), and "Merge green PRs
  myself" (off by default, per goal).
- While it runs, Glue keeps that many of the goal's agents working on parts of the **current phase**, in the goal's
  order, by the same pick-up as **Pick up** (a worktree per part, the goal's folder, space and choices, the goal's notes
  and the part's note). The next phase opens as today: when its last part is done (its PR merged).
- Each part's agent is told to finish with a pull request and never to merge it.
- **Recap.** When a part's PR is ready (open, not a draft, checks passing or none, no conflicts, its agent not
  working), Claude (Sonnet, no tools) reads the PR's diff and description, the part and the goal's notes, and writes a
  short recap: what changed, what to check, anything risky or not what the part asked. A new push makes a new recap.
- **The owner merges.** The part shows "PR #N ready" on Home and on the goal's page, with the recap and **Merge #N**
  (the merge Home already has). With "Merge green PRs myself" on, Glue merges it once the recap is written.
- When the goal's last part is done the run ends by itself.

## Non-goals
- No new kind of agent session: the runner is Glue's own code; Claude is only called for recaps.
- It never retries an agent that failed, stopped without a PR, or asks something: those come to the owner as today
  (follow-up cards, "Pick up again"). Their part no longer holds a slot, so other parts carry on.
- It never starts a later phase's part, and never answers permissions or questions.
- Failing checks, conflicts and requested changes stay with the existing PR watcher (it asks the part's agent to fix,
  when the owner has it on); the runner only waits for "ready".

## Anti-goals
- A goal that runs away: more agents than set, parts of later phases, or merges on a goal not set to merge.
- Recaps that only repeat the PR title. A recap must say what to check.
- Anything outside the goal's workspace (the seal).

## How it runs (decided)
- **Where it lives.** `issue.run = { on, at, merge, paused? }` and per item `recap = { pr, sha, text, at }` in
  `issues.json`. Old goals load with no run.
- **The loop** rides the issue tick Glue already has. For each running goal: its *working* parts are those with an
  agent that has not ended; while fewer than `at`, it starts the next to-do part of the current phase (pick-up refactored
  into one function the route and the runner share). A part picked by hand counts too.
- **It pauses, never guesses.** A start that can't happen (the goal has no folder yet, a login at its limit, the launch
  fails) pauses the run with the reason on the goal ("Paused: pick up one part by hand first, to set where it runs").
  Run again resumes.
- **Ready and recap.** GitHub's poller already follows each part's branch and PR (`item:<id>`). A PR becomes ready as
  above; its diff comes from `gh pr diff` with the workspace's GitHub account, cut to a size Claude takes. One recap
  per PR head; the recap call runs one at a time per workspace.
- **Merging.** The owner's click, or with "merge" on, Glue's existing merge with the workspace's account. A merge
  failing (branch protection, a review required) leaves it to the owner with the reason.
- **On Home.** The goal's line says "Running · 2 at once" (or "Paused: …"); a part whose PR is ready shows on its
  branch as "PR #N ready", and its open panel shows the recap and Merge. The goal page's part row shows the same.

## Calls made after the builder check (mine, to check)
- **A place.** A part takes one of the `at` places while its agent is working (busy). An agent waiting on the owner (a
  permission or a question) or finished does not, so other parts carry on. The runner never *starts* an agent while
  `at` are busy; an agent the PR watcher wakes to fix its PR may briefly make it one more, and the runner waits.
- **Ready.** Recapped when its checks pass (or there are none), it has no conflicts, no changes were requested, and its
  agent is not working. **Merge #N** shows only when GitHub would merge it now (the same test as Glue's merge); a PR
  that waits for a required review says so instead ("PR #N · waits for a review").
- **A recap can hold a merge.** The recap comes back as `{ text, hold, why }`: `hold` when the PR looks risky or not
  what the part asked. With "Merge green PRs myself" on, a held PR waits for the owner like any other, with `why`.
- **Only running goals.** Recaps and Glue's own merges happen for parts of a goal while it runs (parts picked by hand
  on it included), never for other goals: no Sonnet call per push across every goal.
- **Off and Paused.** Neither stops an agent. Paused only stops starting (recaps and merges go on). Off stops
  starting, recaps and Glue's merges; agents carry on and their PRs are the owner's, as for any picked-up part.
- **Stuck shows.** With nothing to start and nothing working, the goal's line says what it waits for: "Waiting on you:
  2 PRs to merge · 1 part stopped". The run stays on and goes on by itself after a merge or a new pick-up.
- **Telling the owner (theirs: "one alert per PR").** One notification when a running goal's PR becomes ready to merge
  with its recap ("Signup flow · PR #12 ready: <first line of the recap>"), never again for the same PR; a new push
  that needs a new recap does not alert again unless the recap holds it. Glue's own merges don't alert.
- **A merge without its agent.** Merging a part's PR works also after its agent has gone (today's merge needs a live
  session); recaps use the login Paste a goal's sorting uses; the diff is cut to 60,000 characters.

## Approaches
- **Picked: Glue runs the loop; Claude only writes recaps.** Predictable and cheap (one Sonnet call per PR head). It
  makes no judgement calls (splitting a part that turned out big): those come to the owner.
- Rejected: an Opus session per running goal with tools to start and read agents. Judgement, but an always-on
  session per goal, unpredictable, and close to the main agent that started workers, which the owner turned off.
- Rejected: the space's main agent runs goals. A main agent belongs to a space, goals span repos, and it would go back
  to starting work.
- Merging, per the owner: stop at a ready PR with a recap; per goal, an opt-in to merge green PRs.

## Left to the builder
The exact recap wording and its length cap; the exact look of "Running" and "PR #N ready" within Glue's look
(tint, short words, flat dots); how the at-once picker looks.
