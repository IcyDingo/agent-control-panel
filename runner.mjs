// Running a goal: the runner's decisions, as plain functions. While a goal runs, Glue keeps up to `run.at` of its
// agents working on the parts of its current phase, recaps each part's PR once it is ready, and the owner (or Glue,
// when the goal says so) merges it. The loop itself is in server.mjs; nothing in here starts, reads or merges anything.

import { READY } from './github.mjs';

/** Why GitHub won't merge a PR now, in a few words for the part's line. */
const NOT_NOW = { BLOCKED: 'waits for a review or a required check', BEHIND: 'is behind its base branch', DIRTY: 'has conflicts',
  UNSTABLE: 'has a failing check', DRAFT: 'is a draft', UNKNOWN: 'GitHub is still checking it' };

/**
 * The parts to start now: to-do parts of the phase that hands out work (all parts without phases), in the goal's order,
 * that can be picked up, as many as places are free. A place is taken by a part whose agent is busy; one waiting on
 * the owner, or finished, takes none. Still, a goal never has more than twice `at` agents live (busy or waiting on the
 * owner, `live`), so permissions left unanswered don't let it start its whole phase. Nothing while the run is off or
 * paused.
 * @param {object} issue a goal, with `run`
 * @param {{ busy: Function, live?: Function, pickable: Function, phaseNow: Function }} c
 */
export function toStart(issue, { busy, live = busy, pickable, phaseNow }) {
  const run = issue?.run;
  if (!run?.on || run.paused) return [];
  const free = Math.min(run.at - issue.items.filter((it) => busy(it)).length, 2 * run.at - issue.items.filter((it) => busy(it) || live(it)).length);
  if (free <= 0) return [];
  const cur = issue.phases?.length ? phaseNow(issue) : null;
  if (issue.phases?.length && !cur) return [];
  return issue.items.filter((it) => it.state === 'todo' && (!cur || it.phase === cur) && pickable(it)).slice(0, free).map((it) => it.id);
}

/** A part's PR is ready for its recap: open (it is listed), not a draft, its checks passing or none, no conflicts, no
 *  changes requested, and its agent not working on it. A PR waiting for a required review is ready too: it gets its
 *  recap, and its line says what it waits for. */
export function prReady(pr, { working }) {
  return Boolean(pr && !pr.draft && (pr.checks === 'passing' || pr.checks === 'none') && pr.mergeState !== 'DIRTY'
    && pr.review !== 'CHANGES_REQUESTED' && !working);
}

/** Whether GitHub would merge it now (the same states Glue's merge accepts), else why not. */
export function mergeNow(pr) {
  if (!pr || pr.draft || !(pr.checks === 'passing' || pr.checks === 'none')) return { ok: false, why: pr?.draft ? NOT_NOW.DRAFT : 'its checks are not green' };
  if (READY.has(pr.mergeState)) return { ok: true, why: '' };
  return { ok: false, why: NOT_NOW[pr.mergeState] ?? 'GitHub does not say it can be merged yet' };
}

const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
/** A running goal's line when nothing works and nothing can start: what it waits on the owner for. '' otherwise. */
export function waitLine(issue, { busyN, ready, stopped, startable }) {
  if (busyN > 0 || startable > 0) return '';
  const bits = [ready ? `${many(ready, 'PR', 'PRs')} to merge` : '', stopped ? `${many(stopped, 'part', 'parts')} stopped` : ''].filter(Boolean);
  return bits.length ? `Waiting on you: ${bits.join(' · ')}` : '';
}
