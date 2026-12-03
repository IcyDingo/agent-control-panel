// issues: the list of work in the Issues panel, kept per workspace. Run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createIssues, phaseNow } from '../issues.mjs';

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'glue-issues-')), 'issues.json');
const mk = () => { const file = tmp(); return { file, s: createIssues({ file }) }; };
const ids = (list) => list.map((x) => x.id);

test('an issue has a one-line title of 120 characters at most, and is kept per workspace', () => {
  const { s } = mk();
  const a = s.create('w1', '  Checkout on\nthe v2 API  ');
  assert.equal(a.ok, true);
  assert.deepEqual(s.list('w1').map((x) => x.title), ['Checkout on the v2 API']);
  assert.equal(s.create('w1', '   ').ok, false, 'a title is needed');
  assert.equal(s.create('w1', 'x'.repeat(121)).ok, false);
  assert.deepEqual(s.list('w2'), [], 'another workspace sees nothing of it');
  assert.equal(s.rename('w2', a.id, 'Hijack').ok, false);
  assert.equal(s.rename('w1', a.id, 'Checkout, v2').ok, true);
  assert.equal(s.list('w1')[0].title, 'Checkout, v2');
  const issue = s.list('w1')[0];
  assert.deepEqual({ space: issue.space, owns: issue.owns, folder: issue.folder, choices: issue.choices, items: issue.items }, { space: null, owns: false, folder: null, choices: null, items: [] });
  s.list('w1')[0].title = 'changed outside'; // a copy
  assert.equal(s.list('w1')[0].title, 'Checkout, v2');
  assert.equal(s.remove('w1', a.id).ok, true);
  assert.deepEqual(s.list('w1'), []);
});

test('items: one line of 300 characters at most, added, edited and removed', () => {
  const { s } = mk();
  const { id } = s.create('w', 'Checkout');
  const a = s.addItem('w', id, 'Cart endpoint'), b = s.addItem('w', id, 'Cart\npage');
  assert.equal(a.ok && b.ok, true);
  assert.deepEqual(s.list('w')[0].items.map((x) => [x.text, x.state]), [['Cart endpoint', 'todo'], ['Cart page', 'todo']]);
  assert.equal(s.addItem('w', id, 'x'.repeat(301)).ok, false);
  assert.equal(s.addItem('w', 'nope', 'x').ok, false);
  assert.equal(s.editItem('w', id, a.id, 'Cart API').ok, true);
  assert.equal(s.removeItem('w', id, b.id).ok, true);
  assert.deepEqual(s.list('w')[0].items.map((x) => x.text), ['Cart API']);
});

test('move: an item within its issue, an issue among issues; onto itself or an unknown id changes nothing', () => {
  const { s } = mk();
  const i1 = s.create('w', 'One').id, i2 = s.create('w', 'Two').id, i3 = s.create('w', 'Three').id;
  const a = s.addItem('w', i1, 'a').id, b = s.addItem('w', i1, 'b').id, c = s.addItem('w', i1, 'c').id;
  assert.equal(s.move('w', { issue: i1, item: c, before: a }).ok, true);
  assert.deepEqual(s.list('w')[0].items.map((x) => x.text), ['c', 'a', 'b']);
  assert.equal(s.move('w', { issue: i1, item: c }).ok, true, 'no `before`: to the end');
  assert.deepEqual(s.list('w')[0].items.map((x) => x.text), ['a', 'b', 'c']);
  assert.equal(s.move('w', { issue: i1, item: b, before: b }).ok, true);
  assert.deepEqual(s.list('w')[0].items.map((x) => x.text), ['a', 'b', 'c'], 'onto itself: nothing changes');
  assert.equal(s.move('w', { issue: i1, item: 'nope', before: a }).ok, false);
  assert.equal(s.move('w', { issue: i1, item: a, before: 'nope' }).ok, false);
  assert.equal(s.move('w', { issue: i3, before: i1 }).ok, true);
  assert.deepEqual(ids(s.list('w')), [i3, i1, i2]);
  assert.equal(s.move('w', { issue: i3 }).ok, true);
  assert.deepEqual(ids(s.list('w')), [i1, i2, i3]);
  assert.equal(s.list('w')[0].items.length, 3, 'nothing lost');
});

test('an item is ticked done and back; started by a launch, claimed by its session, its branches kept once, done by a merge', () => {
  const { s } = mk();
  const issue = s.create('w', 'Checkout').id, item = s.addItem('w', issue, 'Cart page').id;
  const at = () => s.list('w')[0].items[0];
  assert.equal(s.tick('w', issue, item, true).ok, true);
  assert.deepEqual([at().state, at().doneBy], ['done', 'tick']);
  s.tick('w', issue, item, false);
  assert.deepEqual([at().state, at().doneBy], ['todo', null]);
  assert.equal(s.startItem('w', issue, item, 'b0000007').ok, true);
  assert.deepEqual([at().state, at().launchId, at().sessionId], ['working', 'b0000007', null]);
  assert.deepEqual(s.claimItem('w', 'b0000007', 'sid-1'), { ws: 'w', issue, item });
  assert.equal(at().sessionId, 'sid-1');
  assert.equal(s.claimItem('w', 'b0000007', 'sid-2'), null, 'claimed once');
  s.addBranch('w', issue, item, 'feat-x'); s.addBranch('w', issue, item, 'feat-x'); s.addBranch('w', issue, item, 'feat-y');
  assert.deepEqual(at().branches, ['feat-x', 'feat-y']);
  assert.deepEqual(s.openItems().map((x) => [x.ws, x.item, x.branches]), [['w', item, ['feat-x', 'feat-y']]]);
  assert.equal(s.done('w', issue, item, 91).ok, true);
  assert.deepEqual([at().state, at().doneBy, at().pr], ['done', 'merge', 91]);
  assert.deepEqual(s.openItems(), [], 'a done item is followed no more');
  s.tick('w', issue, item, false);
  s.startItem('w', issue, item, 'b0000008');
  assert.equal(s.back('w', issue, item).ok, true);
  assert.deepEqual([at().state, at().sessionId, at().launchId, at().branches], ['todo', null, null, []]);
});

test('an issue keeps its space (and whether it made it), its folder and its launch choices; a space that goes unlinks it', () => {
  const { s } = mk();
  const a = s.create('w', 'Checkout').id, b = s.create('w', 'Billing').id;
  s.setSpace('w', a, 'sp1', true);
  s.setSpace('w', b, 'sp1', false);
  s.setLaunch('w', a, { folder: '/code/shop', choices: { model: 'sonnet', login: 'default', agentKind: 'claude', bogus: 'x' } });
  const got = s.list('w')[0];
  assert.deepEqual([got.space, got.owns, got.folder, got.choices], ['sp1', true, '/code/shop', { model: 'sonnet', login: 'default', agentKind: 'claude' }]);
  assert.equal(s.setLaunch('w', a, { folder: 'relative/path' }).ok, false, 'a folder is an absolute path');
  s.unlinkSpace('w', 'sp1');
  assert.deepEqual(s.list('w').map((x) => [x.space, x.owns]), [[null, false], [null, false]]);
});

test('notes: an issue\'s (4,000 characters, lines kept) and an item\'s (1,000); empty clears them; kept across a restart', () => {
  const { file, s } = mk();
  const i = s.create('w', 'Checkout').id, it = s.addItem('w', i, 'Cart page').id;
  assert.equal(s.list('w')[0].notes, '');
  assert.equal(s.setNotes('w', i, '  Use the v2 API.\nTotals come from /api/cart/totals.\n\n  ').ok, true);
  assert.equal(s.list('w')[0].notes, 'Use the v2 API.\nTotals come from /api/cart/totals.', 'lines kept, ends trimmed');
  assert.equal(s.setNotes('w', i, 'x'.repeat(4001)).ok, false);
  assert.equal(s.setItemNote('w', i, it, 'Match the Figma frame "Cart v3".').ok, true);
  assert.equal(s.list('w')[0].items[0].note, 'Match the Figma frame "Cart v3".');
  assert.equal(s.setItemNote('w', i, it, 'x'.repeat(1001)).ok, false);
  assert.equal(s.setNotes('w', 'nope', 'x').ok, false);
  assert.equal(s.setItemNote('w', i, 'nope', 'x').ok, false);
  const again = createIssues({ file }).list('w')[0];
  assert.deepEqual([again.notes, again.items[0].note], ['Use the v2 API.\nTotals come from /api/cart/totals.', 'Match the Figma frame "Cart v3".']);
  s.setNotes('w', i, '   '); s.setItemNote('w', i, it, '');
  assert.deepEqual([s.list('w')[0].notes, s.list('w')[0].items[0].note], ['', '']);
});

test('files: an issue and an item keep a list of attached files (name, size), 20 at most each, kept across a restart', () => {
  const { file, s } = mk();
  const i = s.create('w', 'Checkout').id, it = s.addItem('w', i, 'Cart page').id;
  assert.deepEqual(s.list('w')[0].files, []);
  assert.deepEqual(s.list('w')[0].items[0].files, []);
  const a = s.addFile('w', i, null, { name: 'cart v3.png', size: 1234 });
  assert.equal(a.ok, true);
  assert.match(a.id, /^[0-9a-f]{8}$/);
  const b = s.addFile('w', i, it, { name: '../../etc/passwd', size: 10 });
  assert.equal(b.ok, true);
  assert.deepEqual(s.list('w')[0].files.map((f) => [f.name, f.size]), [['cart v3.png', 1234]]);
  assert.deepEqual(s.list('w')[0].items[0].files.map((f) => f.name), ['passwd'], 'a name, never a path');
  assert.equal(s.addFile('w', i, null, { name: '', size: 1 }).ok, false);
  assert.equal(s.addFile('w', 'nope', null, { name: 'x', size: 1 }).ok, false);
  for (let n = 1; n < 20; n++) s.addFile('w', i, null, { name: `f${n}.txt`, size: 1 });
  assert.equal(s.addFile('w', i, null, { name: 'one too many.txt', size: 1 }).ok, false);
  assert.equal(createIssues({ file }).list('w')[0].files.length, 20);
  const r = s.removeFile('w', i, it, b.id);
  assert.deepEqual([r.ok, r.file.name], [true, 'passwd']);
  assert.equal(s.removeFile('w', i, it, b.id).ok, false);
  assert.deepEqual(s.list('w')[0].items[0].files, []);
});

test('a workspace that goes takes its issues with it: a new one by the same id starts with none', () => {
  const { file, s } = mk();
  s.addItem('w', s.create('w', 'Old work').id, 'x');
  s.create('other', 'Stays');
  s.dropWorkspace('w');
  assert.deepEqual(s.list('w'), []);
  assert.deepEqual(createIssues({ file }).list('w'), [], 'gone for good');
  assert.deepEqual(s.list('other').map((x) => x.title), ['Stays']);
});

test('it survives a restart; a malformed file keeps what is valid', () => {
  const { file, s } = mk();
  const i = s.create('w', 'Checkout').id;
  s.addItem('w', i, 'Cart page');
  assert.deepEqual(createIssues({ file }).list('w').map((x) => [x.title, x.items.map((y) => y.text)]), [['Checkout', ['Cart page']]]);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  fs.writeFileSync(file, JSON.stringify({ v: 1, ws: { w: [{ id: 'aaaaaaaa', title: 'Good', items: [{ id: 'bbbbbbbb', text: 'ok', state: 'working', at: 1 }, { text: 'no id' }] }, { title: 'no id' }, 7], x: 'nope' } }));
  const t = createIssues({ file }).list('w');
  assert.deepEqual(t.map((x) => [x.title, x.items.map((y) => [y.text, y.state])]), [['Good', [['ok', 'working']]]]);
  fs.writeFileSync(file, 'not json');
  assert.deepEqual(createIssues({ file }).list('w'), []);
});

test('an item records when it was done; undone clears it', () => {
  const file = tmp();
  let t = 1000;
  const s = createIssues({ file, now: () => t });
  const issue = s.create('w', 'Checkout').id, a = s.addItem('w', issue, 'Cart').id, b = s.addItem('w', issue, 'Pay').id;
  const item = (id, st = s) => st.list('w')[0].items.find((x) => x.id === id);
  s.tick('w', issue, a, true);
  assert.equal(item(a).doneAt, 1000);
  t = 2000;
  s.done('w', issue, b, 5);
  assert.equal(item(b).doneAt, 2000);
  s.tick('w', issue, a, false);
  assert.equal(item(a).doneAt, 0);
  assert.equal(item(b, createIssues({ file })).doneAt, 2000, 'kept across a restart');
});

test('createMany: pasted goals with their parts, all or none, kept across a restart', () => {
  const { file, s } = mk();
  s.create('w', 'Already here');
  const r = s.createMany('w', [{ title: ' Faster\npages ', items: ['cache images', 'lazy load'] }, { title: 'Better login' }]);
  assert.equal(r.ok, true);
  assert.equal(r.ids.length, 2);
  const list = createIssues({ file }).list('w');
  assert.deepEqual(list.map((x) => [x.title, x.items.map((y) => [y.text, y.state])]), [
    ['Already here', []], ['Faster pages', [['cache images', 'todo'], ['lazy load', 'todo']]], ['Better login', []]]);
  assert.deepEqual(ids(list).slice(1), r.ids);
  assert.equal(new Set(list[1].items.map((y) => y.id)).size, 2);
  // One that does not fit makes none.
  assert.equal(s.createMany('w', [{ title: 'ok' }, { title: '  ' }]).ok, false);
  assert.equal(s.createMany('w', [{ title: 'ok', items: ['x'.repeat(301)] }]).ok, false);
  assert.equal(s.createMany('w', [{ title: 'ok', items: Array(51).fill('p') }]).ok, false);
  assert.equal(s.createMany('w', Array.from({ length: 31 }, (_, i) => ({ title: `g${i}` }))).ok, false);
  assert.equal(s.createMany('w', []).ok, false);
  assert.equal(s.createMany('w', 'nope').ok, false);
  assert.equal(s.list('w').length, 3);
});

test('createMany keeps a goal\'s notes and each part\'s note', () => {
  const { file, s } = mk();
  const r = s.createMany('w', [{ title: 'BPA', notes: 'why', items: [{ text: 'Option 1', note: 'template' }, 'Option 2'] }]);
  assert.equal(r.ok, true, JSON.stringify(r));
  const g = createIssues({ file }).list('w')[0];
  assert.equal(g.notes, 'why');
  assert.deepEqual(g.items.map((y) => [y.text, y.note]), [['Option 1', 'template'], ['Option 2', '']]);
  assert.equal(s.createMany('w', [{ title: 'x', notes: 'n'.repeat(4001) }]).ok, false, 'notes are 4000 at most');
  assert.equal(s.createMany('w', [{ title: 'x', items: [{ text: 'p', note: 'n'.repeat(1001) }] }]).ok, false, 'a part note is 1000 at most');
  assert.equal(s.createMany('w', [{ title: 'x', items: [{ note: 'no text' }] }]).ok, false);
  assert.equal(s.list('w').length, 1);
});

test('tidy replaces only the to-do parts, where the first one was, and keeps everything else', () => {
  const { file, s } = mk();
  const id = s.createMany('w', [{ title: 'Goal', notes: 'old', items: ['d', 'a', 'w', 'b', 'c'] }]).ids[0];
  const [d, a, w, b, c] = s.list('w')[0].items.map((y) => y.id);
  s.tick('w', id, d, true);
  s.startItem('w', id, w, 'b0000001');
  const fa = s.addFile('w', id, a, { name: 'a.png', size: 1 }).id, fb = s.addFile('w', id, b, { name: 'b.png', size: 2 }).id;
  const before = createIssues({ file }).list('w')[0]; // as read back from disk, like the one it is compared with
  const r = s.tidy('w', id, { notes: 'new', items: [{ text: 'AB', note: 'n', from: [a, b] }, { text: 'C', note: '', from: [c] }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  const g = createIssues({ file }).list('w')[0];
  assert.deepEqual(g.items.map((y) => y.text), ['d', 'AB', 'C', 'w'], 'the tidied parts together, where the first to-do part was');
  const ab = g.items[1];
  assert.deepEqual([ab.state, ab.note, ab.files.map((f) => f.id)], ['todo', 'n', [fa, fb]]);
  assert.deepEqual(g.items[0], before.items[0], 'a done part is untouched');
  assert.deepEqual(g.items[3], before.items[2], 'a working part is untouched');
  assert.equal(g.notes, 'old\n\nnew');
  assert.equal(s.tidy('w', id, { notes: '', items: [{ text: 'All', note: '', from: [ab.id, g.items[2].id] }] }).ok, true);
  assert.equal(s.list('w')[0].notes, 'old\n\nnew', 'no new context leaves the notes as they were');
});

test('tidy refuses what would lose a part or touch one that is not to do, and changes nothing then', () => {
  const { s } = mk();
  const id = s.createMany('w', [{ title: 'Goal', items: ['a', 'b', 'w'] }]).ids[0];
  const [a, b, w] = s.list('w')[0].items.map((y) => y.id);
  s.startItem('w', id, w, 'b0000002');
  const before = JSON.stringify(s.list('w'));
  const no = (items) => { const r = s.tidy('w', id, { notes: 'x', items }); assert.equal(r.ok, false, JSON.stringify(items)); assert.equal(JSON.stringify(s.list('w')), before); return r; };
  assert.match(no([{ text: 'A', note: '', from: [a] }]).error, /left out/);
  no([{ text: 'AW', note: '', from: [a, w] }, { text: 'B', note: '', from: [b] }]);
  no([{ text: 'A', note: '', from: [a, 'zzzzzzzz'] }, { text: 'B', note: '', from: [b] }]);
  no([{ text: 'A', note: '', from: [a, b] }, { text: 'B', note: '', from: [b] }]);
  no([]);
  no([{ text: 'x'.repeat(301), note: '', from: [a, b] }]);
  no([{ text: 'AB', note: '', from: [] }, { text: 'C', note: '', from: [a, b] }]);
  assert.equal(s.tidy('w', 'nope', { notes: '', items: [] }).ok, false);
});

test('tidy refuses a merge whose parts hold more files together than a part may keep, rather than losing some', () => {
  const { s } = mk();
  const id = s.createMany('w', [{ title: 'Goal', items: ['a', 'b'] }]).ids[0];
  const [a, b] = s.list('w')[0].items.map((y) => y.id);
  for (let k = 0; k < 15; k++) { s.addFile('w', id, a, { name: `a${k}.png`, size: 1 }); s.addFile('w', id, b, { name: `b${k}.png`, size: 1 }); }
  const before = JSON.stringify(s.list('w'));
  const r = s.tidy('w', id, { notes: '', items: [{ text: 'AB', note: '', from: [a, b] }] });
  assert.equal(r.ok, false);
  assert.match(r.error, /more than 20 files/);
  assert.equal(JSON.stringify(s.list('w')), before);
});

// ---------- phases: a plan's stages; only the current one hands out work

const phased = (s, ws = 'w') => {
  const id = s.createMany(ws, [{ title: 'G', phases: ['Design', 'Build'], items: [{ text: 'a', phase: 0 }, { text: 'b', phase: 1 }, { text: 'c' }] }]).ids[0];
  const i = s.list(ws)[0], by = Object.fromEntries(i.items.map((x) => [x.text, x.id]));
  return { id, i, by, design: i.phases[0].id, build: i.phases[1].id };
};

test('phases: createMany makes them, parts land in theirs, phaseNow is the first not done', () => {
  const { s } = mk();
  const { id, i, by, design, build } = phased(s);
  assert.deepEqual(i.phases.map((p) => p.title), ['Design', 'Build']);
  assert.match(design, /^[0-9a-f]{8}$/);
  assert.deepEqual(i.items.map((x) => [x.text, x.phase]), [['a', design], ['b', build], ['c', design]], 'a part without a phase goes into the first');
  assert.equal(phaseNow(i), design);
  s.tick('w', id, by.a, true); s.tick('w', id, by.c, true);
  assert.equal(phaseNow(s.list('w')[0]), build);
  s.tick('w', id, by.b, true);
  assert.equal(phaseNow(s.list('w')[0]), null);
});

test('an empty phase never blocks, and old goals have no phases', () => {
  const { s, file } = mk();
  const { id, by, build } = phased(s);
  const empty = s.addPhase('w', id, 'Later').id;
  s.tick('w', id, by.a, true); s.tick('w', id, by.c, true); s.tick('w', id, by.b, true);
  assert.equal(phaseNow(s.list('w')[0]), null, 'Later has no parts: it does not hold the goal open');
  assert.ok(empty && build);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  saved.ws.old = [{ id: 'aaaaaaaa', title: 'Old', items: [{ id: 'bbbbbbbb', text: 'x', state: 'todo' }] }];
  fs.writeFileSync(file, JSON.stringify(saved));
  const old = createIssues({ file }).list('old')[0];
  assert.deepEqual(old.phases, []);
  assert.equal(old.items[0].phase, null);
  assert.equal(phaseNow(old), null);
  assert.equal(createIssues({ file }).list('w')[0].phases.length, 3, 'phases are kept');
});

test('addItem goes to the current phase; addPhase on a flat goal takes every part; the only phase removed makes it flat', () => {
  const { s } = mk();
  const { id, by, design, build } = phased(s);
  const n = s.addItem('w', id, 'd', { note: 'why' }).id;
  const it = s.list('w')[0].items.find((x) => x.id === n);
  assert.deepEqual([it.phase, it.note], [design, 'why']);
  s.tick('w', id, by.a, true); s.tick('w', id, by.c, true); s.tick('w', id, n, true);
  const e = s.addItem('w', id, 'e').id;
  assert.equal(s.list('w')[0].items.find((x) => x.id === e).phase, build);
  const p = s.addItem('w', id, 'f', { phase: design }).id;
  assert.equal(s.list('w')[0].items.find((x) => x.id === p).phase, design, 'a phase named is used');
  assert.equal(s.removePhase('w', id, build).ok, false, 'a phase with parts stays');
  const flat = s.createMany('w', [{ title: 'Flat', items: ['x', 'y'] }]).ids[0];
  const first = s.addPhase('w', flat, 'One');
  assert.equal(first.ok, true);
  const f = s.list('w').find((x) => x.id === flat);
  assert.deepEqual(f.items.map((x) => x.phase), [first.id, first.id]);
  assert.equal(s.removePhase('w', flat, first.id).ok, true, 'the only phase can go');
  const g = s.list('w').find((x) => x.id === flat);
  assert.deepEqual([g.phases, g.items.map((x) => x.phase)], [[], [null, null]]);
  assert.equal(s.renamePhase('w', id, design, '  Sketch ').ok, true);
  assert.equal(s.list('w')[0].phases[0].title, 'Sketch');
  assert.equal(s.renamePhase('w', id, 'zzzzzzzz', 'x').ok, false);
});

test('setItemPhase moves a part; an unknown phase is refused', () => {
  const { s } = mk();
  const { id, by, build } = phased(s);
  assert.equal(s.setItemPhase('w', id, by.a, build).ok, true);
  assert.equal(s.list('w')[0].items.find((x) => x.id === by.a).phase, build);
  assert.equal(s.setItemPhase('w', id, by.a, 'zzzzzzzz').ok, false);
  const flat = s.createMany('w', [{ title: 'Flat', items: ['x'] }]).ids[0];
  assert.equal(s.setItemPhase('w', flat, s.list('w')[1].items[0].id, build).ok, false, 'another goal\'s phase');
});

test('phase limits: 12 phases, 80-character titles', () => {
  const { s } = mk();
  const id = s.create('w', 'G').id;
  for (let k = 0; k < 12; k++) assert.equal(s.addPhase('w', id, `P${k}`).ok, true);
  assert.equal(s.addPhase('w', id, 'P13').ok, false);
  const id2 = s.create('w', 'H').id;
  assert.equal(s.addPhase('w', id2, 'x'.repeat(81)).ok, false);
  assert.equal(s.addPhase('w', id2, ' ').ok, false);
  assert.equal(s.createMany('w', [{ title: 'T', phases: Array.from({ length: 13 }, (_, k) => `p${k}`), items: [] }]).ok, false);
});

test('tidy with a phase touches only that phase', () => {
  const { s } = mk();
  const id = s.createMany('w', [{ title: 'G', phases: ['One', 'Two'], items: [{ text: 'a', phase: 0 }, { text: 'b', phase: 0 }, { text: 'c', phase: 1 }, { text: 'd', phase: 1 }] }]).ids[0];
  const i = s.list('w')[0], [one, two] = i.phases.map((p) => p.id), [a, b, c, d] = i.items.map((x) => x.id);
  assert.equal(s.tidy('w', id, { phase: one, notes: '', items: [{ text: 'AC', note: '', from: [a, b, c] }] }).ok, false, 'a part of another phase');
  assert.equal(s.tidy('w', id, { phase: one, notes: '', items: [{ text: 'AB', note: '', from: [a, b] }] }).ok, true);
  const after = s.list('w')[0].items;
  assert.deepEqual(after.map((x) => [x.text, x.phase]), [['AB', one], ['c', two], ['d', two]]);
  assert.deepEqual([after[1].id, after[2].id], [c, d]);
});

test('createMany keeps a folder', () => {
  const { s } = mk();
  s.createMany('w', [{ title: 'G', items: [], folder: '/code/shop' }]);
  assert.equal(s.list('w')[0].folder, '/code/shop');
  assert.equal(s.createMany('w', [{ title: 'G', items: [], folder: 'code/shop' }]).ok, false);
});

test('a goal grows by hand past 50 parts, as before phases', () => {
  const { s } = mk();
  const { id } = s.create('w', 'Big');
  for (let k = 0; k < 55; k++) assert.equal(s.addItem('w', id, `part ${k}`).ok, true, `part ${k}`);
  assert.equal(s.list('w')[0].items.length, 55);
});

test('a goal carries its run: off by default, at clamped, paused cleared by Run again, kept across a restart', () => {
  const { file, s } = mk();
  const { id } = s.create('w', 'Run me');
  assert.deepEqual(s.list('w')[0].run, { on: false, at: 2, merge: false, paused: null, orch: true });
  assert.equal(s.setRun('w', id, { on: true, at: 9 }).ok, true);
  assert.deepEqual(s.list('w')[0].run, { on: true, at: 4, merge: false, paused: null, orch: true });
  s.setRun('w', id, { at: 0, merge: true });
  assert.deepEqual(s.list('w')[0].run, { on: true, at: 1, merge: true, paused: null, orch: true });
  s.pauseRun('w', id, 'no folder yet');
  assert.equal(s.list('w')[0].run.paused, 'no folder yet');
  s.setRun('w', id, { on: true });
  assert.equal(s.list('w')[0].run.paused, null, 'Run again resumes');
  assert.deepEqual(createIssues({ file }).list('w')[0].run, { on: true, at: 1, merge: true, paused: null, orch: true });
  s.endRun('w', id);
  assert.deepEqual(s.list('w')[0].run, { on: false, at: 1, merge: true, paused: null, orch: true });
  assert.equal(s.setRun('w', 'nope', { on: true }).ok, false);
});

test('a part keeps its recap per PR head, and whether it was told', () => {
  const { file, s } = mk();
  const { id } = s.create('w', 'Recaps');
  const it = s.addItem('w', id, 'A part').id;
  assert.equal(s.list('w')[0].items[0].recap, null);
  s.setRecap('w', id, it, { pr: 12, sha: 'abc', text: 'Adds the form.', hold: false, why: '' });
  const r = s.list('w')[0].items[0].recap;
  assert.deepEqual({ ...r, at: 0 }, { pr: 12, sha: 'abc', text: 'Adds the form.', hold: false, why: '', at: 0, told: false });
  s.markTold('w', id, it);
  assert.equal(createIssues({ file }).list('w')[0].items[0].recap.told, true);
  s.setRecap('w', id, it, { pr: 12, sha: 'def', text: 'Now with tests.', hold: true, why: 'No tests for the error path.' });
  assert.equal(s.list('w')[0].items[0].recap.told, true, 'told is per PR: a new head of the same PR keeps it');
  s.setRecap('w', id, it, { pr: 13, sha: 'x', text: 'Again.', hold: false, why: '' });
  assert.equal(s.list('w')[0].items[0].recap.told, false, 'another PR is told again');
});

test('a run is with an orchestrator unless turned off, also for a goal kept before there were orchestrators', () => {
  const { file, s } = mk();
  const { id } = s.create('w', 'Orchestrated');
  assert.equal(s.list('w')[0].run.orch, true);
  s.setRun('w', id, { orch: false });
  assert.equal(s.list('w')[0].run.orch, false);
  assert.equal(createIssues({ file }).list('w')[0].run.orch, false, 'kept');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete raw.ws.w[0].run.orch;
  fs.writeFileSync(file, JSON.stringify(raw));
  assert.equal(createIssues({ file }).list('w')[0].run.orch, true, 'an old goal not running gets one at its next Run');
  raw.ws.w[0].run.on = true;
  fs.writeFileSync(file, JSON.stringify(raw));
  assert.equal(createIssues({ file }).list('w')[0].run.orch, false, 'one already running keeps Glue\'s own loop: an upgrade starts no Opus session');
});
