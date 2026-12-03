// Home's goals: what each issue shows as a goal (its branches, what is ahead, its one move), the order, which goals
// are open, agents outside any goal, and the reached line. public/home-board.js decides; run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
await import('../public/home-board.js');
const { tipOf, goalOf, goalsOrder, outsideOf, isOpen, reachedToday } = globalThis.HomeBoard;

const NOW = Date.UTC(2026, 10, 26, 12, 0, 0), MIN = 60_000;
const ag = (id, over = {}) => ({ sessionId: `${id}-0000-4000-8000-000000000000`, state: 'idle', lastEventAt: NOW - MIN, gh: null, ...over });
const stateOf = (s) => s.state;
const green = { number: 7, checks: 'passing', mergeState: 'CLEAN', sha: 'abc' };
const base = (over = {}) => ({ reqs: [], follow: null, failedShown: () => true, mergeable: (s) => s.gh?.pr === green, stateOf, now: NOW, inGoal: true, ...over });
const bash = { id: 'r1', toolName: 'Bash', toolInput: { command: 'npm run migrate' }, createdAt: 1 };

test('tipOf: what a branch says, first match wins', () => {
  const asks = tipOf(ag('a1', { state: 'waiting' }), base({ reqs: [bash] }));
  assert.deepEqual([asks.kind, asks.tone, asks.acts], ['asks', 'amber', ['allow', 'deny']]);
  assert.match(asks.words, /^asks: /);
  assert.match(asks.words, /npm run migrate/);
  const q = tipOf(ag('a2', { state: 'waiting' }), base({ reqs: [{ id: 'r2', toolName: 'AskUserQuestion', toolInput: { questions: [{ question: 'Chat or upload?' }] } }] }));
  assert.deepEqual([q.kind, q.acts, q.words], ['asks', ['answer'], 'asks: Chat or upload?']);
  const waits = tipOf(ag('a2', { state: 'waiting' }), base());
  assert.deepEqual([waits.kind, waits.acts], ['asks', ['open']], 'waiting on something the panel cannot read');
  const f = tipOf(ag('a3'), base({ follow: { verdict: 'needs-answer', ask: 'Which login?', reply: 'The work one.' } }));
  assert.deepEqual([f.kind, f.acts, f.words], ['follow', ['send', 'answer'], 'asks: Which login?']);
  const failed = tipOf(ag('a4', { state: 'failed', lastMessage: 'Tests broke. More text.' }), base());
  assert.deepEqual([failed.kind, failed.tone, failed.acts, failed.words], ['failed', 'red', ['again'], 'failed: Tests broke.']);
  assert.equal(tipOf(ag('a4', { state: 'failed' }), base({ failedShown: () => false })).kind, 'gone', 'a dismissed failure');
  const fails = tipOf(ag('a5', { state: 'busy', gh: { pr: { number: 9, checks: 'failing', failing: ['test', 'lint'] } } }), base());
  assert.deepEqual([fails.kind, fails.tone, fails.acts, fails.words], ['fails', 'red', ['fix'], 'PR #9 fails 2 checks']);
  const merge = tipOf(ag('a6', { gh: { pr: green } }), base());
  assert.deepEqual([merge.kind, merge.tone, merge.ring, merge.acts, merge.words], ['merge', 'green', false, ['merge'], 'PR #7 green']);
  const short = tipOf(ag('a7'), base({ follow: { verdict: 'stopped-short', ask: 'Write the tests', reply: 'Go on.' } }));
  assert.deepEqual([short.kind, short.acts], ['short', ['keep']]);
  const stalled = tipOf(ag('a8', { state: 'busy', lastEventAt: NOW - 21 * MIN }), base());
  assert.deepEqual([stalled.kind, stalled.tone, stalled.ring, stalled.acts, stalled.words], ['stalled', 'amber', true, ['nudge'], 'no change for 21 min']);
  const busy = tipOf(ag('a9', { state: 'busy', lastTool: { tool: 'Edit', text: 'cart.tsx', at: NOW - MIN } }), base());
  assert.deepEqual([busy.kind, busy.tone, busy.ring, busy.acts, busy.words], ['busy', 'green', true, [], 'Edit cart.tsx · 1 min']);
  assert.equal(tipOf(ag('b1', { state: 'finished' }), base()).kind, 'gone');
  assert.deepEqual(tipOf(ag('b1', { state: 'finished' }), base({ inGoal: false })).acts, [], 'nothing to pick up again outside a goal');
  assert.equal(tipOf(null, base()).kind, 'starting');
});

const it = (id, state, over = {}) => ({ id, text: `Part ${id}`, state, sessionId: null, doneAt: 0, pr: null, ...over });
const ctxOf = (sessions, over = {}) => ({ sessions: new Map(sessions.map((s) => [s.sessionId, s])), reqsOf: () => [], followOf: () => null,
  failedShown: () => true, mergeable: (s) => s.gh?.pr === green, stateOf, now: NOW, ...over });

test('goalOf: shipped, branches, ahead, and the goal\'s one move', () => {
  const asking = ag('c1', { state: 'waiting' }), busy = ag('c2', { state: 'busy', lastTool: { tool: 'Bash', text: 'npm test', at: NOW } });
  const issue = { id: 'i1', title: 'Pages load fast', items: [it('a', 'done', { doneAt: 10, pr: 3 }), it('b', 'done', { doneAt: 20 }),
    it('c', 'working', { sessionId: busy.sessionId }), it('d', 'working', { sessionId: asking.sessionId }), it('e', 'todo')] };
  const g = goalOf(issue, ctxOf([asking, busy], { reqsOf: (id) => (id === asking.sessionId ? [bash] : []) }));
  assert.deepEqual([g.shipped, g.total, g.lastShippedAt, g.branches.length, g.ahead.length, g.reached, g.empty], [2, 5, 20, 2, 1, false, false]);
  assert.deepEqual(g.branches.map((b) => b.item.id), ['d', 'c'], 'the branch that needs you first');
  assert.deepEqual([g.move.rank, g.move.kind, g.move.item.id], [0, 'asks', 'd']);
  assert.equal(g.needSig, JSON.stringify([['d', 'asks', 'r1']]));
  assert.equal(goalOf({ id: 'i2', title: 'Empty', items: [] }, ctxOf([])).empty, true);
  const reached = goalOf({ id: 'i3', title: 'Done', items: [it('a', 'done', { doneAt: 5 })] }, ctxOf([]));
  assert.deepEqual([reached.reached, reached.move.rank], [true, 6]);
  const idle = goalOf({ id: 'i4', title: 'Waiting', items: [it('a', 'done'), it('b', 'todo')] }, ctxOf([]));
  assert.deepEqual([idle.move.rank, idle.move.acts, idle.move.item.id], [5, ['pickup'], 'b']);
  const start = goalOf({ id: 'i5', title: 'Starting', items: [it('a', 'working')] }, ctxOf([]));
  assert.deepEqual([start.branches[0].tip.kind, start.move.rank], ['starting', 4]);
  const gone = goalOf({ id: 'i6', title: 'Gone', items: [it('a', 'working', { sessionId: 'x-gone' })] }, ctxOf([]));
  assert.equal(gone.branches[0].tip.kind, 'gone', 'its agent is no longer on the board');
});

test('a new ask on the same item changes what the goal needs, so a goal collapsed on the old ask opens again', () => {
  const s = ag('e1', { state: 'waiting' });
  const issue = { id: 'i1', title: 'G', items: [it('d', 'working', { sessionId: s.sessionId })] };
  const first = goalOf(issue, ctxOf([s], { reqsOf: () => [bash] }));
  const second = goalOf(issue, ctxOf([s], { reqsOf: () => [{ ...bash, id: 'r9', toolInput: { command: 'rm -rf dist' } }] }));
  assert.notEqual(first.needSig, second.needSig);
  assert.equal(isOpen(second, new Map([['i1', first.needSig]])), true);
  const f1 = goalOf(issue, ctxOf([ag('e1')], { followOf: () => ({ verdict: 'needs-answer', ask: 'A?', reply: 'x', at: 1 }) }));
  const f2 = goalOf(issue, ctxOf([ag('e1')], { followOf: () => ({ verdict: 'needs-answer', ask: 'B?', reply: 'y', at: 2 }) }));
  assert.notEqual(f1.needSig, f2.needSig, 'a new follow-up is a new need');
});

test('goalsOrder: needs you, broken, ready, stalled, moving, nobody on it; stable within each', () => {
  const g = (id, rank) => ({ id, move: { rank } });
  assert.deepEqual(goalsOrder([g('a', 5), g('b', 0), g('c', 2), g('d', 0), g('e', 4)]).map((x) => x.id), ['b', 'd', 'c', 'e', 'a']);
});

test('outsideOf: agents in no working item that need you (finished or not), or work; not a busy main agent', () => {
  const onDone = ag('d1', { state: 'waiting' }), merged = ag('d2', { state: 'finished', gh: { pr: green } }), quiet = ag('d3', { state: 'finished' });
  const mainBusy = ag('d4', { state: 'busy', lastTool: { tool: 'Read', text: 'x', at: NOW } }), mainAsks = ag('d5', { state: 'waiting' });
  const inItem = ag('d6', { state: 'busy' }), loose = ag('d7', { state: 'busy', lastTool: { tool: 'Edit', text: 'y', at: NOW } });
  const mains = new Set([mainBusy.sessionId, mainAsks.sessionId]);
  const rows = outsideOf({ sessions: [onDone, merged, quiet, mainBusy, mainAsks, inItem, loose], workingIds: new Set([inItem.sessionId]),
    isMain: (s) => mains.has(s.sessionId), reqsOf: (id) => (id === onDone.sessionId || id === mainAsks.sessionId ? [bash] : []), followOf: () => null,
    failedShown: () => true, mergeable: (s) => s.gh?.pr === green, stateOf, now: NOW, held: [] });
  assert.deepEqual(rows.map((r) => r.s.sessionId.slice(0, 2)), ['d1', 'd5', 'd2', 'd7']);
  const held = outsideOf({ sessions: [], workingIds: new Set(), isMain: () => true, reqsOf: () => [], followOf: () => null, failedShown: () => true,
    mergeable: () => false, stateOf, now: NOW, held: [{ space: 's1', name: 'Billing', down: true, waiting: 3, s: null }] });
  assert.deepEqual([held[0].tip.kind, held[0].tip.acts, held[0].space], ['wake', ['wake'], 's1']);
});

test('a held main agent shows once, as the one to wake (unless it asks or failed), and says whether it is stopped', () => {
  const main = ag('m1', { state: 'idle' });
  const rows = outsideOf({ sessions: [main], workingIds: new Set(), isMain: () => true, reqsOf: () => [], followOf: () => null, failedShown: () => true,
    mergeable: () => false, stateOf, now: NOW, held: [{ space: 's1', name: 'Billing', down: false, waiting: 2, s: main }] });
  assert.deepEqual(rows.map((r) => [r.tip.kind, r.down]), [['wake', false]]);
  const asking = outsideOf({ sessions: [{ ...main, state: 'waiting' }], workingIds: new Set(), isMain: () => true, reqsOf: () => [bash], followOf: () => null,
    failedShown: () => true, mergeable: () => false, stateOf, now: NOW, held: [{ space: 's1', name: 'Billing', down: false, waiting: 2, s: main }] });
  assert.deepEqual(asking.map((r) => r.tip.kind), ['asks', 'wake'], 'what it asks still shows');
});

test('one click allows the whole command: a plain ask says it in full, never cut', () => {
  const long = 'npm run migrate -- --env production --dry-run=false --tables users,orders,payments,refunds,invoices';
  const t = tipOf(ag('a1', { state: 'waiting' }), base({ reqs: [{ ...bash, toolInput: { command: long } }] }));
  assert.equal(t.words, `asks: run ${long}`);
});

test('isOpen: open while something new needs you; a goal you collapsed stays shut until that changes', () => {
  const g = { id: 'i1', needSig: '[["d","asks"]]' };
  assert.equal(isOpen(g, new Map()), true);
  assert.equal(isOpen(g, new Map([['i1', '[["d","asks"]]']])), false);
  assert.equal(isOpen(g, new Map([['i1', '[["c","merge"]]']])), true);
  const calm = { id: 'i2', needSig: '[]' };
  assert.equal(isOpen(calm, new Map()), false);
  assert.equal(isOpen(calm, new Map([['i2', 'open']])), true);
});

test('reachedToday: reached goals whose last part shipped today, local time', () => {
  const day = new Date(NOW); day.setHours(0, 0, 0, 0);
  const goals = [{ title: 'A', reached: true, lastShippedAt: day.getTime() + 1000 }, { title: 'B', reached: true, lastShippedAt: day.getTime() - 1000 },
    { title: 'C', reached: false, lastShippedAt: NOW }];
  assert.deepEqual(reachedToday(goals, NOW), ['A']);
});

test('goalOf: only the current phase is ahead, and the goal says which phase it is in', () => {
  const { phaseNow } = globalThis.HomeBoard;
  const busy = ag('p1', { state: 'busy', lastTool: { tool: 'Bash', text: 'npm test', at: NOW } });
  const phases = [{ id: 'aaaaaaaa', title: 'Design' }, { id: 'bbbbbbbb', title: 'Build' }];
  const issue = { id: 'i9', title: 'Signup', phases, items: [it('a', 'working', { sessionId: busy.sessionId, phase: 'aaaaaaaa' }), it('b', 'todo', { phase: 'bbbbbbbb' })] };
  const g = goalOf(issue, ctxOf([busy]));
  assert.deepEqual(g.ahead, [], 'Build waits for Design');
  assert.equal(g.move.kind, 'moving', 'not "nobody on it" for a part that waits');
  assert.deepEqual(g.phase, { at: 1, of: 2, title: 'Design' });
  assert.equal(phaseNow(issue), 'aaaaaaaa');
  const next = { ...issue, items: [it('a', 'done', { phase: 'aaaaaaaa', doneAt: 5 }), it('b', 'todo', { phase: 'bbbbbbbb' })] };
  const h = goalOf(next, ctxOf([]));
  assert.deepEqual([h.ahead.map((x) => x.id), h.phase], [['b'], { at: 2, of: 2, title: 'Build' }]);
  assert.equal(goalOf({ id: 'f', title: 'Flat', items: [it('x', 'todo')] }, ctxOf([])).phase, null);
  assert.equal(goalOf({ ...next, items: next.items.map((x) => ({ ...x, state: 'done' })) }, ctxOf([])).phase, null, 'all done');
});

test('a running goal\'s line says running, paused or what it waits for', () => {
  const g = (run, wait = '') => goalOf({ id: 'g', title: 'G', items: [it('a', 'todo')], run, wait }, ctxOf([]));
  assert.equal(g({ on: false, at: 2, merge: false, paused: null }).run, null);
  assert.equal(g(undefined).run, null, 'an old goal has no run');
  assert.equal(g({ on: true, at: 2, merge: false, paused: null }).run.words, 'Running · 2 at once');
  assert.equal(g({ on: true, at: 2, merge: false, paused: 'pick up one part by hand first, to set where it runs' }).run.words,
    'Paused: pick up one part by hand first, to set where it runs');
  assert.equal(g({ on: true, at: 3, merge: true, paused: null }, 'Waiting on you: 1 PR to merge').run.words, 'Waiting on you: 1 PR to merge');
  const m = g({ on: true, at: 2, merge: false, paused: null }).move;
  assert.deepEqual([m.kind, m.words, m.acts], ['queued', 'Glue starts the next part', []], 'Glue starts it, not the owner');
  assert.deepEqual(g({ on: true, at: 2, merge: false, paused: 'x' }).move.acts, ['pickup'], 'paused: the owner picks up');
});

test('a part whose PR is ready shows PR #N ready with recap and merge', () => {
  const pr = { number: 12, sha: 's1', url: 'https://github.com/o/r/pull/12', ready: true, mergeNow: true, why: '' };
  const recap = { pr: 12, sha: 's1', text: 'Adds it.', hold: false, why: '', told: true };
  const part = (over = {}) => it('a', 'working', { sessionId: 'gone-0000-4000-8000-000000000000', prNow: pr, recap, ...over });
  const branch = (p) => goalOf({ id: 'g', title: 'G', items: [p] }, ctxOf([])).branches[0];
  let b = branch(part());
  assert.deepEqual([b.tip.kind, b.tip.words, b.tip.acts, b.tip.tone, b.tip.need], ['ready', 'PR #12 ready', ['recap', 'pmerge'], 'green', 's1']);
  b = branch(part({ prNow: { ...pr, mergeNow: false, why: 'waits for a review or a required check' } }));
  assert.deepEqual([b.tip.words, b.tip.acts], ['PR #12 · waits for a review or a required check', ['recap']]);
  b = branch(part({ recap: { ...recap, hold: true, why: 'Risky.' } }));
  assert.deepEqual([b.tip.words, b.tip.tone], ['PR #12 ready · held', 'amber']);
  assert.equal(branch(part({ recap: { ...recap, sha: 'old' } })).tip.kind, 'gone', 'a recap of an older head is no recap');
  assert.equal(branch(part({ prNow: { ...pr, ready: false } })).tip.kind, 'gone');
  const asking = ag('q1', { state: 'waiting' });
  const g = goalOf({ id: 'g', title: 'G', items: [part({ sessionId: asking.sessionId })] }, ctxOf([asking], { reqsOf: () => [bash] }));
  assert.equal(g.branches[0].tip.kind, 'asks', 'a request still comes first');
  const top = goalOf({ id: 'g', title: 'G', items: [part()] }, ctxOf([])).move;
  assert.deepEqual([top.kind, top.acts], ['ready', ['recap', 'pmerge']], 'the goal\'s move on its line');
});

test('a goal run by an orchestrator says what it is doing, and that it starts the next part', () => {
  const run = { on: true, at: 2, merge: false, paused: null, orch: true };
  const g = (orch, wait = '', r = run) => goalOf({ id: 'g', title: 'G', items: [it('a', 'todo')], run: r, wait, orch }, ctxOf([]));
  assert.equal(g(null).run.words, 'Starting its orchestrator');
  assert.equal(g({ sessionId: null, up: false, state: 'starting', said: '' }).run.words, 'Starting its orchestrator');
  assert.equal(g({ sessionId: 's', up: true, state: 'busy', said: 'x' }).run.words, 'Orchestrator working · 2 at once');
  assert.equal(g({ sessionId: 's', up: true, state: 'idle', said: 'x' }).run.words, 'Orchestrator waiting on its parts · 2 at once');
  assert.equal(g({ sessionId: 's', up: true, state: 'idle', said: 'x' }, 'Waiting on you: 1 PR to merge').run.words, 'Waiting on you: 1 PR to merge', 'what waits on the owner first');
  assert.equal(g({ sessionId: 's', up: false, state: 'failed', said: '' }, '', { ...run, paused: 'the orchestrator stopped. Resume starts a new one' }).run.words,
    'Paused: the orchestrator stopped. Resume starts a new one');
  const m = g({ sessionId: 's', up: true, state: 'idle', said: '' }).move;
  assert.deepEqual([m.kind, m.words], ['queued', 'The orchestrator starts the next part']);
  assert.equal(g(null, '', { ...run, orch: false }).run.words, 'Running · 2 at once', 'without one, as before');
});
