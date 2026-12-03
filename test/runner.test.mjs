// Running a goal: what the runner starts, when a part's PR is ready for a recap, when Glue may merge it, and what the
// goal's line says when it waits on the owner (runner.mjs). Run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toStart, prReady, mergeNow, waitLine } from '../runner.mjs';
import { phaseNow } from '../issues.mjs';

const part = (id, phase = null, state = 'todo') => ({ id, phase, state });
const goal = (items, run = {}, phases = []) => ({ phases, items, run: { on: true, at: 2, merge: false, paused: null, ...run } });
const ctx = (busy = []) => ({ busy: (it) => busy.includes(it.id), pickable: (it) => it.state === 'todo', phaseNow });

test('toStart takes the current phase\'s to-do parts in order, never past at busy', () => {
  const g = goal([part('a', 'p1'), part('b', 'p1'), part('c', 'p1'), part('d', 'p2')], {}, [{ id: 'p1' }, { id: 'p2' }]);
  assert.deepEqual(toStart(g, ctx()), ['a', 'b']);
  g.items[0].state = 'working';
  assert.deepEqual(toStart(g, ctx(['a'])), ['b'], 'one place left');
  assert.deepEqual(toStart(g, ctx([])), ['b', 'c'], 'a part not busy (waiting on the owner, finished) frees its place');
  g.items[1].state = 'working';
  assert.deepEqual(toStart(g, ctx(['a', 'b'])), []);
  assert.deepEqual(toStart(goal([part('x'), part('y'), part('z')], { at: 3 }), ctx()), ['x', 'y', 'z'], 'without phases, every part');
});

test('toStart starts nothing off, paused, or in a later phase', () => {
  const phases = [{ id: 'p1' }, { id: 'p2' }];
  assert.deepEqual(toStart(goal([part('a')], { on: false }), ctx()), []);
  assert.deepEqual(toStart(goal([part('a')], { paused: 'no folder' }), ctx()), []);
  const g = goal([part('a', 'p1', 'working'), part('b', 'p2')], {}, phases);
  assert.deepEqual(toStart(g, ctx(['a'])), [], 'p2 waits while p1 has a part not done');
  g.items[0].state = 'done';
  assert.deepEqual(toStart(g, ctx()), ['b'], 'p2 opens when p1 is done');
});

test('a PR is ready when checks pass, no conflict, no requested changes, its agent idle', () => {
  const pr = { number: 1, draft: false, checks: 'passing', mergeState: 'CLEAN', review: null };
  assert.equal(prReady(pr, { working: false }), true);
  assert.equal(prReady({ ...pr, checks: 'none' }, { working: false }), true, 'a repo with no checks');
  assert.equal(prReady(pr, { working: true }), false, 'its agent still works');
  assert.equal(prReady({ ...pr, draft: true }, { working: false }), false);
  assert.equal(prReady({ ...pr, checks: 'running' }, { working: false }), false);
  assert.equal(prReady({ ...pr, checks: 'failing' }, { working: false }), false);
  assert.equal(prReady({ ...pr, mergeState: 'DIRTY' }, { working: false }), false);
  assert.equal(prReady({ ...pr, review: 'CHANGES_REQUESTED' }, { working: false }), false);
  assert.equal(prReady({ ...pr, mergeState: 'BLOCKED' }, { working: false }), true, 'a required review still gets a recap');
  assert.equal(prReady(null, { working: false }), false);
});

test('Merge shows only when GitHub would merge', () => {
  const pr = { number: 1, draft: false, checks: 'passing', mergeState: 'CLEAN', review: null };
  assert.deepEqual(mergeNow(pr), { ok: true, why: '' });
  assert.deepEqual(mergeNow({ ...pr, mergeState: 'HAS_HOOKS' }).ok, true);
  assert.deepEqual(mergeNow({ ...pr, mergeState: 'BLOCKED' }), { ok: false, why: 'waits for a review or a required check' });
  assert.deepEqual(mergeNow({ ...pr, mergeState: 'BEHIND' }).ok, false);
  assert.equal(mergeNow({ ...pr, checks: 'failing' }).ok, false);
});

test('the waiting line counts PRs to merge and stopped parts', () => {
  const g = goal([part('a', null, 'working'), part('b', null, 'working'), part('c', null, 'done')]);
  assert.equal(waitLine(g, { busyN: 1, ready: 1, stopped: 0, startable: 0 }), '', 'something works');
  assert.equal(waitLine(g, { busyN: 0, ready: 0, stopped: 0, startable: 1 }), '', 'something can start');
  assert.equal(waitLine(g, { busyN: 0, ready: 2, stopped: 1, startable: 0 }), 'Waiting on you: 2 PRs to merge · 1 part stopped');
  assert.equal(waitLine(g, { busyN: 0, ready: 1, stopped: 0, startable: 0 }), 'Waiting on you: 1 PR to merge');
  assert.equal(waitLine(g, { busyN: 0, ready: 0, stopped: 2, startable: 0 }), 'Waiting on you: 2 parts stopped');
  assert.equal(waitLine(g, { busyN: 0, ready: 0, stopped: 0, startable: 0 }), '', 'nothing to say');
});

test('agents waiting on the owner free their places, but a goal never has more than twice at live', () => {
  const g = goal(['a', 'b', 'c', 'd', 'e', 'f'].map((id, k) => part(id, null, k < 3 ? 'working' : 'todo')));
  const waiting = ['a', 'b', 'c'];
  const c = { ...ctx([]), live: (it) => waiting.includes(it.id) };
  assert.deepEqual(toStart(g, c), ['d'], 'three waiting, at 2: one more, to four live');
  assert.deepEqual(toStart(g, ctx([])), ['d', 'e'], 'without live, as before');
});
