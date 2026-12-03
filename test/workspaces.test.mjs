// The store of workspaces and where repositories belong. Run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { COLORS, repoKey, createStore, countOnly } from '../workspaces.mjs';

const PROFILES = [{ id: 'default', dir: '/h/.claude', plain: true }, { id: 'contract', dir: '/h/.claude-contract', plain: false }];
const SID = 'aaaaaaaa-1111-4111-8111-111111111111', DAY = 86_400_000;
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'glue-ws-')), 'workspaces.json');

test('a first start makes a workspace for each profile found, with that profile as its Claude login', () => {
  const s = createStore({ file: tmp(), home: '/h', profiles: PROFILES });
  assert.deepEqual(s.list().map((w) => [w.id, w.name, w.color]), [['contract', 'claude-contract', 'blue'], ['default', 'claude', 'violet']]);
  assert.deepEqual(s.list().map((w) => w.order), [0, 1]);
  assert.deepEqual(s.logins(), [{ id: 'contract', provider: 'claude', label: 'claude-contract', dir: '/h/.claude-contract' },
    { id: 'default', provider: 'claude', label: 'claude', dir: '/h/.claude' }, { id: 'opencode', provider: 'opencode', label: 'OpenCode', dir: '' }]);
  assert.deepEqual(s.loginsOf('contract'), ['contract', 'opencode']);
  assert.equal(s.defaultOf('default', 'claude'), 'default');
  assert.equal(s.defaultOf('default', 'codex'), null);
  assert.equal(COLORS.violet, '#a98af0');
  assert.equal(COLORS.amber, undefined);
});

test('with no profile yet, one workspace on plain claude; ~/.codex is an OpenAI login on it', () => {
  const s = createStore({ file: tmp(), home: '/h', profiles: [], codex: '/h/.codex' });
  assert.deepEqual(s.list().map((w) => w.id), ['default']);
  assert.deepEqual(s.login('default'), { id: 'default', provider: 'claude', label: 'claude', dir: '/h/.claude' });
  assert.deepEqual(s.login('codex'), { id: 'codex', provider: 'codex', label: 'OpenAI', dir: '/h/.codex' });
  assert.deepEqual(s.loginsOf('default'), ['default', 'codex', 'opencode']);
  assert.equal(s.defaultOf('default', 'codex'), 'codex');
});

test('a v1 file (a workspace per profile) upgrades keeping every id, name, colour, repository, space and the focus', () => {
  const file = tmp();
  const v1 = { v: 1, workspaces: { contract: { name: 'Work', color: 'teal' }, default: { name: 'Private', color: 'rose' } }, order: ['default', 'contract'],
    repos: { 'gh:o/n': ['contract'] }, focus: 'contract', spaces: { contract: { list: [{ id: 'sp1', name: 'Billing' }], members: { [SID]: { space: 'sp1', at: 5 } } } } };
  fs.writeFileSync(file, JSON.stringify(v1));
  const s = createStore({ file, home: '/h', profiles: [...PROFILES, { id: 'new', dir: '/h/.claude-new', plain: false }], codex: '/h/.codex' });
  assert.deepEqual(s.list().map((w) => [w.id, w.name, w.color]), [['default', 'Private', 'rose'], ['contract', 'Work', 'teal'], ['new', 'claude-new', 'blue']]);
  assert.deepEqual(s.reposOf('gh:o/n'), ['contract']);
  assert.equal(s.focus(), 'contract');
  assert.equal(s.spaceOf('contract', SID), 'sp1');
  assert.deepEqual(s.login('contract'), { id: 'contract', provider: 'claude', label: 'Work', dir: '/h/.claude-contract' });
  assert.deepEqual(s.loginsOf('default'), ['default', 'codex', 'opencode'], '~/.codex goes on the workspace on plain claude');
  assert.deepEqual(s.loginsOf('new'), ['new', 'opencode'], 'a profile v1 had not listed yet still gets its workspace');
  const again = createStore({ file, home: '/h', profiles: [] });
  assert.deepEqual(again.list().map((w) => w.id), ['default', 'contract', 'new'], 'kept as v2: profiles no longer make workspaces');
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).v, 2);
});

test('workspaces are made and removed by you; a profile folder never makes one', () => {
  const s = createStore({ file: tmp(), home: '/h', profiles: PROFILES });
  const r = s.createWorkspace({ name: 'Side Projects', logins: ['default'] });
  assert.deepEqual(r, { ok: true, id: 'side-projects' });
  assert.deepEqual(s.get('side-projects'), { id: 'side-projects', name: 'Side Projects', color: 'green' });
  assert.deepEqual(s.loginsOf('side-projects'), ['default']);
  assert.deepEqual(s.usersOf('default'), ['default', 'side-projects']);
  assert.equal(s.createWorkspace({ name: 'side projects' }).ok, false);
  assert.deepEqual(s.addFound([{ provider: 'claude', dir: '/h/.claude-x', id: 'x' }]), ['x']);
  assert.equal(s.get('x'), null, 'a found folder is a login, not a workspace');
  assert.deepEqual(s.usersOf('x'), []);
  s.assign('gh:o/n', ['side-projects', 'contract']);
  s.setPlaced(SID, 'side-projects');
  assert.deepEqual(s.removeWorkspace('side-projects'), { ok: true });
  assert.equal(s.get('side-projects'), null);
  assert.deepEqual(s.reposOf('gh:o/n'), ['contract']);
  assert.equal(s.placedWs(SID), null);
  assert.ok(s.login('default'), 'its logins stay');
  s.removeWorkspace('contract');
  assert.equal(s.removeWorkspace('default').ok, false, 'not the last one');
});

test('a workspace uses several logins per provider, one the default; one login serves several workspaces', () => {
  const s = createStore({ file: tmp(), home: '/h', profiles: PROFILES });
  const max = s.addLogin({ provider: 'claude', label: 'Second Max', dir: '/h/.claude-second-max' });
  assert.deepEqual(max, { ok: true, id: 'second-max' });
  const key = s.addLogin({ provider: 'codex', label: 'API key', dir: '/h/.codex-api-key' }).id;
  assert.equal(s.addLogin({ provider: 'claude', label: 'second max', dir: '/h/.claude-y' }).ok, false, 'labels are unique');
  assert.equal(s.addLogin({ provider: 'claude', label: 'Z', dir: '/h/.claude-second-max' }).ok, false, 'one login per folder');
  assert.equal(s.addLogin({ provider: 'gemini', label: 'G', dir: '/h/.g' }).ok, false);
  s.attach('contract', 'second-max');
  s.attach('contract', key);
  s.attach('default', 'second-max');
  assert.deepEqual(s.loginsOf('contract'), ['contract', 'opencode', 'second-max', key]);
  assert.equal(s.defaultOf('contract', 'claude'), 'contract', 'the first stays the default');
  assert.equal(s.defaultOf('contract', 'codex'), key);
  assert.deepEqual(s.setDefault('contract', 'second-max'), { ok: true });
  assert.equal(s.setDefault('contract', 'nope').ok, false);
  assert.deepEqual(s.usersOf('second-max'), ['contract', 'default']);
  assert.equal(s.homeOf('second-max'), 'contract');
  s.detach('contract', 'second-max');
  assert.equal(s.defaultOf('contract', 'claude'), 'contract', 'the next of its provider becomes the default');
  assert.equal(s.homeOf('second-max'), 'default', 'its home moves to the next workspace using it');
  assert.deepEqual(s.renameLogin('second-max', 'Max 2'), { ok: true });
  assert.equal(s.login('second-max').label, 'Max 2');
});

test('OpenCode is one login, used by every workspace to start with, ticked off per workspace, and never removed', () => {
  const file = tmp();
  const s = createStore({ file, home: '/h', profiles: PROFILES });
  assert.deepEqual(s.usersOf('opencode'), ['contract', 'default']);
  assert.equal(s.defaultOf('default', 'opencode'), null, 'it has no default: it picks its own model');
  s.detach('contract', 'opencode');
  assert.deepEqual(createStore({ file, home: '/h', profiles: PROFILES }).usersOf('opencode'), ['default'], 'unticked stays unticked');
  assert.equal(s.removeLogin('opencode').ok, false);
  assert.equal(s.renameLogin('opencode', 'X').ok, false);
  // A v2 file from before OpenCode was a login gets it, in every workspace, once.
  const old = tmp(), saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete saved.logins.opencode;
  for (const w of Object.values(saved.workspaces)) w.logins = w.logins.filter((l) => l !== 'opencode');
  fs.writeFileSync(old, JSON.stringify(saved));
  assert.deepEqual(createStore({ file: old, home: '/h', profiles: PROFILES }).usersOf('opencode'), ['contract', 'default']);
});

test('a removed login leaves every workspace and is not picked up again until shown', () => {
  const s = createStore({ file: tmp(), home: '/h', profiles: PROFILES });
  s.attach('default', 'contract');
  assert.deepEqual(s.removeLogin('contract'), { ok: true });
  assert.deepEqual(s.loginsOf('contract'), ['opencode']);
  assert.deepEqual(s.loginsOf('default'), ['default', 'opencode']);
  assert.equal(s.defaultOf('contract', 'claude'), null);
  assert.deepEqual(s.addFound([{ provider: 'claude', dir: '/h/.claude-contract', id: 'contract' }]), [], 'kept out');
  assert.equal(s.hiddenCount(), 1);
  s.unhide();
  assert.deepEqual(s.addFound([{ provider: 'claude', dir: '/h/.claude-contract', id: 'contract' }]), ['contract']);
});

test('a session’s workspace is kept, and forgotten 14 days after it was last seen', () => {
  const file = tmp();
  const s = createStore({ file, home: '/h', profiles: PROFILES });
  s.setPlaced(SID, 'contract', Date.now());
  assert.equal(createStore({ file, home: '/h', profiles: PROFILES }).placedWs(SID), 'contract');
  const t0 = Date.now() + DAY;
  s.touchPlaced([SID], t0);
  s.touchPlaced([], t0 + 13 * DAY);
  assert.equal(s.placedWs(SID), 'contract');
  s.touchPlaced([], t0 + 15 * DAY);
  assert.equal(s.placedWs(SID), null);
});

test('a session handed over keeps the one it carries on, through a save and a later setPlaced', () => {
  const file = tmp(), FROM = '99999999-8888-4777-8666-555555555555';
  const s = createStore({ file, home: '/h', profiles: PROFILES });
  s.setFrom(SID, 'contract', FROM);
  s.setPlaced(SID, 'contract');
  const again = createStore({ file, home: '/h', profiles: PROFILES });
  assert.equal(again.fromOf(SID), FROM);
  assert.equal(again.handedTo(FROM).id, SID);
  assert.equal(again.handedTo(SID), null);
});

test('a missing, empty or corrupt file gives the defaults', () => {
  for (const body of [undefined, '', '{nope']) {
    const file = tmp();
    if (body !== undefined) fs.writeFileSync(file, body);
    const s = createStore({ file, profiles: PROFILES });
    assert.equal(s.list().length, 2);
    assert.equal(s.get('default').name, 'claude');
  }
});

test('update renames and recolours, refusing a duplicate or empty name', () => {
  const s = createStore({ file: tmp(), profiles: PROFILES });
  assert.deepEqual(s.update('contract', { name: 'Work' }), { ok: true });
  assert.equal(s.get('contract').name, 'Work');
  assert.equal(s.update('default', { name: 'work' }).ok, false);
  assert.equal(s.update('default', { name: '  ' }).ok, false);
  assert.equal(s.update('default', { name: 'x'.repeat(25) }).ok, false);
  assert.equal(s.update('default', { color: 'amber' }).ok, false);
  assert.equal(s.update('nope', { name: 'Y' }).ok, false);
  assert.deepEqual(s.update('contract', { name: 'WORK' }), { ok: true });
  assert.deepEqual(s.update('default', { name: 'Private', color: 'rose' }), { ok: true });
  assert.deepEqual(s.get('default'), { id: 'default', name: 'Private', color: 'rose' });
  assert.equal(s.get('nope'), null);
});

test('a repository can be in one, several or no workspaces', () => {
  const s = createStore({ file: tmp(), profiles: PROFILES });
  assert.deepEqual(s.reposOf('gh:o/n'), []);
  assert.deepEqual(s.assign('gh:o/n', ['contract']), { ok: true });
  assert.deepEqual(s.reposOf('gh:o/n'), ['contract']);
  assert.deepEqual(s.assign('gh:o/n', ['contract', 'default']), { ok: true });
  assert.deepEqual(s.reposOf('gh:o/n'), ['contract', 'default']);
  assert.deepEqual(s.assigned(), [{ key: 'gh:o/n', ws: ['contract', 'default'] }]);
  assert.deepEqual(s.assign('gh:o/n', []), { ok: true });
  assert.deepEqual(s.reposOf('gh:o/n'), []);
  assert.deepEqual(s.assigned(), []);
  assert.equal(s.assign('gh:o/n', ['nope']).ok, false);
  assert.deepEqual(s.reposOf('gh:o/n'), []);
});

test('repoKey prefers the GitHub slug', () => {
  assert.equal(repoKey({ slug: 'o/n', common: '/x/.git' }), 'gh:o/n');
  assert.equal(repoKey({ common: '/x/.git' }), 'git:/x/.git');
  assert.equal(repoKey({ dir: '/x' }), 'dir:/x');
});

test('it persists privately', () => {
  const file = tmp();
  const s = createStore({ file, profiles: PROFILES });
  s.update('contract', { name: 'Work', color: 'teal' });
  s.assign('gh:o/n', ['contract']);
  s.setFocus('contract');
  const again = createStore({ file, profiles: PROFILES });
  assert.deepEqual(again.get('contract'), { id: 'contract', name: 'Work', color: 'teal' });
  assert.deepEqual(again.reposOf('gh:o/n'), ['contract']);
  assert.equal(again.focus(), 'contract');
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['workspaces.json']);
});

test('names that live on every object are unknown, not found: ids, repository keys and colours', () => {
  const s = createStore({ file: tmp(), profiles: PROFILES });
  const before = JSON.stringify([s.list(), s.assigned()]);
  for (const bad of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    assert.equal(s.get(bad), null, bad);
    assert.equal(s.update(bad, { name: 'x' }).ok, false, bad);
    assert.equal(s.update('default', { color: bad }).ok, false, bad);
    assert.equal(s.assign('k', [bad]).ok, false, bad);
    assert.deepEqual(s.reposOf(bad), [], bad);
    s.setFocus(bad);
    assert.equal(s.focus(), 'contract', bad);
    // As repository keys, which are free text, they work like any other.
    assert.deepEqual(s.assign(bad, ['default']), { ok: true }, bad);
    assert.deepEqual(s.reposOf(bad), ['default'], bad);
    assert.deepEqual(s.assign(bad, []), { ok: true }, bad);
  }
  assert.equal(s.update('default', { name: 42 }).ok, false);
  assert.equal(JSON.stringify([s.list(), s.assigned()]), before);
});

test('a file with such names in it is loaded without them taking hold', () => {
  const file = tmp();
  fs.writeFileSync(file, '{"v":1,"workspaces":{"default":{"name":"Private","color":"constructor"},"contract":{"name":"Work","color":"teal"},'
    + '"__proto__":{"name":"Z","color":"toString"}},"order":["__proto__","constructor","contract"],'
    + '"repos":{"k":["constructor","__proto__","contract"],"__proto__":["constructor"],"constructor":["contract"]},"focus":"__proto__"}');
  const s = createStore({ file, profiles: PROFILES });
  // A colour that is not one drops that workspace back to its profile's defaults; unknown ids are dropped everywhere.
  assert.deepEqual(s.list().map((w) => [w.id, w.name, w.color]), [['contract', 'Work', 'teal'], ['default', 'claude', 'violet']]);
  assert.deepEqual(s.reposOf('k'), ['contract']);
  assert.deepEqual(s.reposOf('constructor'), ['contract']);
  assert.deepEqual(s.reposOf('__proto__'), []);
  assert.equal(s.get('__proto__'), null);
  assert.equal(s.focus(), 'contract');
});

test('a notification about a workspace out of focus is its name and a count, nothing else', () => {
  assert.deepEqual(countOnly('Work'), { title: 'Glue', text: 'Work: a check failed' });
  assert.deepEqual(countOnly('Work', { waits: true }), { title: 'Glue', text: 'Work: 1 needs you' });
  assert.deepEqual(countOnly('Private', { waits: false }), { title: 'Glue', text: 'Private: a check failed' });
  // The count is how many things wait there, not always one.
  assert.deepEqual(countOnly('Work', { waits: true, n: 3 }), { title: 'Glue', text: 'Work: 3 needs you' });
  assert.deepEqual(countOnly('Work', { waits: true, n: 0 }), { title: 'Glue', text: 'Work: 1 needs you' }, 'never fewer than the one being told of');
  assert.deepEqual(countOnly('Work', { waits: true, n: 'x' }), { title: 'Glue', text: 'Work: 1 needs you' });
});

test('reorder takes a permutation of the workspace ids and keeps it', () => {
  const file = tmp();
  const s = createStore({ file, profiles: PROFILES });
  assert.deepEqual(s.list().map((w) => w.id), ['contract', 'default']);
  assert.equal(s.reorder(['default']).ok, false);
  assert.equal(s.reorder(['default', 'x']).ok, false);
  assert.equal(s.reorder(['default', 'default']).ok, false);
  assert.equal(s.reorder(['default', 'contract', 'x']).ok, false);
  assert.equal(s.reorder(['__proto__', 'constructor']).ok, false);
  assert.equal(s.reorder('default,contract').ok, false);
  assert.deepEqual(s.list().map((w) => w.id), ['contract', 'default']);
  assert.equal(s.reorder(['default', 'contract']).ok, true);
  assert.deepEqual(s.list().map((w) => [w.id, w.order]), [['default', 0], ['contract', 1]]);
  assert.deepEqual(createStore({ file, profiles: PROFILES }).list().map((w) => w.id), ['default', 'contract']);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
});

// Spaces: named groups of sessions inside one workspace, for what they work on.



test('spaces are made, renamed and deleted per workspace', () => {
  const s = createStore({ file: tmp(), profiles: PROFILES });
  const r = s.createSpace('default', 'Checkout redesign');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(s.spacesOf('default'), [{ id: r.id, name: 'Checkout redesign' }]);
  assert.deepEqual(s.spacesOf('contract'), []);
  assert.equal(s.renameSpace('default', r.id, 'Checkout').ok, true);
  assert.deepEqual(s.spacesOf('default').map((x) => x.name), ['Checkout']);
  assert.equal(s.deleteSpace('default', r.id).ok, true);
  assert.deepEqual(s.spacesOf('default'), []);
});

test('a space name is checked', () => {
  const s = createStore({ file: tmp(), profiles: PROFILES });
  assert.equal(s.createSpace('default', '   ').error, 'A space needs a name.');
  assert.equal(s.createSpace('default', 'a'.repeat(41)).error, 'A name is at most 40 characters.');
  const b = s.createSpace('default', 'Billing');
  assert.equal(b.ok, true);
  assert.equal(s.createSpace('default', 'billing').error, 'Another space has that name.');
  assert.equal(s.renameSpace('default', b.id, 'BILLING').ok, true);
  assert.equal(s.createSpace('contract', 'Billing').ok, true);
  assert.equal(s.createSpace('nope', 'x').error, 'No such workspace.');
  assert.equal(s.renameSpace('default', 'nope', 'x').error, 'No such space.');
  assert.equal(s.deleteSpace('default', 'nope').error, 'No such space.');
});

test('sessions are put in a space and taken out', () => {
  const s = createStore({ file: tmp(), profiles: PROFILES });
  const { id } = s.createSpace('default', 'Billing');
  assert.equal(s.setSpace('default', SID, id).ok, true);
  assert.equal(s.spaceOf('default', SID), id);
  assert.equal(s.spaceOf('contract', SID), null);
  assert.equal(s.setSpace('default', SID, null).ok, true);
  assert.equal(s.spaceOf('default', SID), null);
  assert.equal(s.setSpace('default', SID, 'nope').error, 'No such space.');
  assert.equal(s.setSpace('contract', SID, id).error, 'No such space.', 'another workspace\'s space');
  s.setSpace('default', SID, id);
  s.deleteSpace('default', id);
  assert.equal(s.spaceOf('default', SID), null);
});

test('spaces survive a restart, and a malformed spaces part is ignored', () => {
  const file = tmp();
  const s = createStore({ file, profiles: PROFILES });
  const { id } = s.createSpace('default', 'Billing');
  s.setSpace('default', SID, id);
  const again = createStore({ file, profiles: PROFILES });
  assert.deepEqual(again.spacesOf('default'), [{ id, name: 'Billing' }]);
  assert.equal(again.spaceOf('default', SID), id);
  for (const spaces of ['nope', { default: { list: [{ id: 1 }] } }, { default: { list: 'x', members: { [SID]: { space: 'zz', at: 1 } } } }]) {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    const bad = tmp();
    fs.writeFileSync(bad, JSON.stringify({ ...saved, spaces }));
    const t = createStore({ file: bad, profiles: PROFILES });
    assert.deepEqual(t.list().map((w) => w.id).sort(), ['contract', 'default']);
    assert.deepEqual(t.spacesOf('default'), []);
    assert.equal(t.spaceOf('default', SID), null);
  }
});

test('a space can have a goal: one line, 120 characters at most, set when made or later, kept across a restart', () => {
  const file = tmp();
  const s = createStore({ file, profiles: PROFILES });
  const { id } = s.createSpace('default', 'Checkout', '  Rebuild the cart\non the v2 API ');
  assert.deepEqual(s.spacesOf('default'), [{ id, name: 'Checkout', goal: 'Rebuild the cart on the v2 API' }]);
  const plain = s.createSpace('default', 'Billing').id;
  assert.deepEqual(s.spacesOf('default')[1], { id: plain, name: 'Billing' }, 'no goal, no field');
  assert.equal(s.setGoal('default', plain, 'Monthly invoices').ok, true);
  assert.equal(s.setGoal('default', plain, 'x'.repeat(121)).ok, false);
  assert.equal(s.setGoal('default', 'nope', 'x').ok, false);
  assert.equal(s.createSpace('default', 'Docs', 'x'.repeat(121)).ok, false);
  assert.deepEqual(createStore({ file, profiles: PROFILES }).spacesOf('default').map((x) => x.goal ?? ''), ['Rebuild the cart on the v2 API', 'Monthly invoices']);
  assert.equal(s.setGoal('default', plain, '  ').ok, true, 'empty clears it');
  assert.equal(s.spacesOf('default')[1].goal, undefined);
});

test('members not seen for 14 days are dropped', () => {
  const s = createStore({ file: tmp(), profiles: PROFILES });
  const { id } = s.createSpace('default', 'Billing');
  s.setSpace('default', SID, id);
  const t0 = Date.now() + DAY;
  s.touchSpaces('default', [SID], t0);
  s.touchSpaces('default', [], t0 + 13 * DAY);
  assert.equal(s.spaceOf('default', SID), id);
  s.touchSpaces('default', [], t0 + 15 * DAY);
  assert.equal(s.spaceOf('default', SID), null);
  assert.deepEqual(s.spacesOf('default').map((x) => x.id), [id], 'the space itself stays');
});

// A space's main agent: the one session that leads it, and the workers it started.

test('a space has at most one main agent: a session of its own, kept across a restart', () => {
  const file = tmp(), s = createStore({ file, profiles: PROFILES });
  const { id } = s.createSpace('default', 'Checkout'), other = s.createSpace('default', 'Billing').id;
  const SID2 = 'b2c3d4e5-0000-4000-8000-000000000002';
  assert.equal(s.roleOf('default', SID), null);
  assert.match(s.setMain('default', id, { sessionId: SID, model: 'opus' }).error, /session of its own space/, 'it has to be in the space first');
  s.setSpace('default', SID, id);
  assert.equal(s.setMain('default', id, { sessionId: SID, model: 'opus', repo: '/work/shop' }).ok, true);
  assert.equal(s.roleOf('default', SID), 'main');
  assert.deepEqual(s.spacesOf('default'), [{ id, name: 'Checkout', main: { sessionId: SID, model: 'opus', spawn: true, started: 0 } }, { id: other, name: 'Billing' }]);
  assert.equal(s.mainOf('default', id).repo, '/work/shop');
  assert.equal(s.mainOf('default', other), null);
  assert.equal(s.mainOf('contract', id), null, 'another workspace knows nothing of it');
  assert.equal(s.setMain('default', 'nope', { sessionId: SID }).ok, false);
  // Another session takes the slot: one main agent per space.
  s.setSpace('default', SID2, id);
  assert.equal(s.setMain('default', id, { sessionId: SID2, model: 'fable' }).ok, true);
  assert.equal(s.roleOf('default', SID), null);
  assert.equal(s.roleOf('default', SID2), 'main');
  const again = createStore({ file, profiles: PROFILES });
  assert.equal(again.roleOf('default', SID2), 'main', 'kept across a restart');
  assert.deepEqual(again.spacesOf('default')[0].main, { sessionId: SID2, model: 'fable', spawn: true, started: 0 });
});

test('a main agent that leaves its space, or whose space is deleted, is its main agent no more', () => {
  const s = createStore({ file: tmp(), profiles: PROFILES });
  const a = s.createSpace('default', 'Checkout').id, b = s.createSpace('default', 'Billing').id;
  s.setSpace('default', SID, a);
  s.setMain('default', a, { sessionId: SID, model: 'opus' });
  s.setSpace('default', SID, a); // put where it already is: nothing changes
  assert.equal(s.roleOf('default', SID), 'main');
  s.setSpace('default', SID, b);
  assert.equal(s.roleOf('default', SID), null);
  assert.equal(s.mainOf('default', a), null, 'moved to another space');
  s.setMain('default', b, { sessionId: SID, model: 'opus' });
  s.setSpace('default', SID, null);
  assert.equal(s.mainOf('default', b), null, 'taken out of its space');
  s.setSpace('default', SID, b);
  s.setMain('default', b, { sessionId: SID, model: 'opus' });
  assert.equal(s.deleteSpace('default', b).ok, true);
  assert.equal(s.roleOf('default', SID), null, 'its space is gone');
  // Long gone: its member record is dropped after 14 days, and the slot with it.
  s.setSpace('default', SID, a);
  s.setMain('default', a, { sessionId: SID, model: 'opus' });
  s.touchSpaces('default', [], Date.now() + 16 * DAY);
  assert.equal(s.mainOf('default', a), null);
});

test('a main agent just started holds its slot until its session shows up, for ten minutes at most', () => {
  const file = tmp(), s = createStore({ file, profiles: PROFILES });
  const { id } = s.createSpace('default', 'Checkout');
  const t0 = Date.now();
  assert.equal(s.setMain('default', id, { launchId: 'ab12cd34', model: 'opus', repo: '/work/shop' }, t0).ok, true);
  assert.deepEqual(s.spacesOf('default')[0].main, { sessionId: null, model: 'opus', spawn: true, started: 0 });
  assert.deepEqual(s.awaitedMains('default', t0 + 1000), [{ space: id, launchId: 'ab12cd34', at: t0 }]);
  assert.deepEqual(createStore({ file, profiles: PROFILES }).awaitedMains('default', t0 + 1000), [{ space: id, launchId: 'ab12cd34', at: t0 }], 'a restart does not lose it');
  assert.equal(s.claimMain('default', id, SID).ok, true);
  assert.equal(s.spaceOf('default', SID), id, 'it joins its space');
  assert.equal(s.roleOf('default', SID), 'main');
  assert.equal(s.mainOf('default', id).repo, '/work/shop');
  assert.deepEqual(s.awaitedMains('default'), []);
  assert.equal(s.claimMain('default', id, 'someone-else').ok, false, 'a slot is claimed once');
  // One that never shows up gives the slot back.
  const b = s.createSpace('default', 'Billing').id;
  s.setMain('default', b, { launchId: 'ffff0000', model: 'opus' }, t0);
  assert.deepEqual(s.awaitedMains('default', t0 + 11 * 60_000), []);
  assert.equal(s.mainOf('default', b), null);
});

test('a member a main agent started is its worker, with the model it runs on', () => {
  const file = tmp(), s = createStore({ file, profiles: PROFILES });
  const { id } = s.createSpace('default', 'Checkout'), other = s.createSpace('default', 'Billing').id;
  s.setSpace('default', SID, id, Date.now(), { worker: true, model: 'sonnet' });
  assert.equal(s.roleOf('default', SID), 'worker');
  assert.equal(s.workerModel('default', SID), 'sonnet');
  assert.equal(createStore({ file, profiles: PROFILES }).roleOf('default', SID), 'worker', 'kept across a restart');
  s.setSpace('default', SID, id);
  assert.equal(s.roleOf('default', SID), 'worker', 'put where it already is: still a worker');
  s.setSpace('default', SID, other);
  assert.equal(s.roleOf('default', SID), null, 'moved by hand to another space: an ordinary session there');
  // A malformed slot or role in the file is dropped; the space and its members stay.
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  saved.spaces.default.list[0].main = { sessionId: 'not-a-member', at: 1 };
  saved.spaces.default.members[SID].worker = 'yes';
  const bad = tmp();
  fs.writeFileSync(bad, JSON.stringify(saved));
  const t = createStore({ file: bad, profiles: PROFILES });
  assert.equal(t.mainOf('default', id), null);
  assert.equal(t.roleOf('default', SID), null);
  assert.equal(t.spaceOf('default', SID), other);
});

test('a main agent\'s key, switch and count are kept with its slot, and its key finds only its own space', () => {
  const file = tmp(), s = createStore({ file, profiles: PROFILES });
  const a = s.createSpace('default', 'Checkout').id, b = s.createSpace('contract', 'Checkout').id;
  const h1 = 'a'.repeat(64), h2 = 'b'.repeat(64);
  s.setSpace('default', SID, a);
  assert.equal(s.setMain('default', a, { sessionId: SID, model: 'opus', repo: '/work/shop', keyHash: h1, login: 'default' }).ok, true);
  s.setMain('contract', b, { launchId: 'ab12cd34', model: 'opus', keyHash: h2 });
  assert.deepEqual(s.mainByKey(h1), { ws: 'default', space: a });
  assert.deepEqual(s.mainByKey(h2), { ws: 'contract', space: b });
  for (const bad of ['c'.repeat(64), '', null, undefined, 'a'.repeat(63), '__proto__']) assert.equal(s.mainByKey(bad), null, String(bad));
  assert.equal(JSON.stringify(s.spacesOf('default')).includes(h1), false, 'the page is never given the hash');
  assert.equal(s.noteStarted('default', a), 1);
  assert.equal(s.noteStarted('default', a), 2);
  assert.equal(s.setMainSpawn('default', a, false).ok, true);
  const again = createStore({ file, profiles: PROFILES });
  assert.deepEqual(again.spacesOf('default')[0].main, { sessionId: SID, model: 'opus', spawn: false, started: 2 }, 'kept across a restart');
  assert.deepEqual(again.mainByKey(h1), { ws: 'default', space: a });
  assert.equal(again.mainOf('default', a).login, 'default');
  assert.equal(again.setMainSpawn('default', a, true).spawn, true);
  assert.equal(again.setMainSpawn('default', 'nope', true).ok, false);
  // What its main agent was told of an agent in its space, and its workers.
  const W1 = 'b2c3d4e5-0000-4000-8000-000000000002';
  again.setSpace('default', W1, a, Date.now(), { worker: true, model: 'haiku' });
  assert.deepEqual(again.workersOf('default', a), [W1]);
  assert.equal(again.toldOf('default', W1), '');
  again.setTold('default', W1, 'k1');
  again.setTold('default', SID, 'k9'); // any member of a space: a main agent watches them all
  again.setTold('default', 'f0f0f0f0-0000-4000-8000-00000000000f', 'k8'); // in no space: nothing is kept
  assert.equal(createStore({ file, profiles: PROFILES }).toldOf('default', W1), 'k1');
  assert.equal(createStore({ file, profiles: PROFILES }).toldOf('default', SID), 'k9', 'kept across a restart, for any member');
  assert.equal(again.toldOf('default', 'f0f0f0f0-0000-4000-8000-00000000000f'), '');
  // A new main agent takes the slot with a new key: the old key finds nothing.
  again.setMain('default', a, { sessionId: SID, model: 'opus', keyHash: 'c'.repeat(64) });
  assert.equal(again.mainByKey(h1), null);
  // Deleting the space takes the key with it.
  again.deleteSpace('default', a);
  assert.equal(again.mainByKey('c'.repeat(64)), null);
});

test('a workspace keeps the GitHub account it uses: none (gh\'s own) until picked, kept across a restart', () => {
  const file = tmp(), s = createStore({ file, home: '/h', profiles: PROFILES });
  assert.equal(s.githubOf('default'), null);
  assert.deepEqual(s.setGithub('default', 'work-user'), { ok: true });
  assert.equal(s.githubOf('default'), 'work-user');
  assert.equal(s.githubOf('contract'), null, 'each workspace its own');
  assert.equal(createStore({ file, home: '/h', profiles: PROFILES }).githubOf('default'), 'work-user');
  assert.equal(s.setGithub('default', 'not a login!').ok, false, 'a GitHub login is letters, digits, dashes and underscores');
  assert.deepEqual(s.setGithub('default', 'rjensen-ic_chaigit'), { ok: true }, 'an enterprise-managed login (handle_shortcode)');
  assert.equal(s.githubOf('default'), 'rjensen-ic_chaigit');
  assert.deepEqual(s.setGithub('default', null), { ok: true });
  assert.equal(s.githubOf('default'), null);
  assert.equal(s.setGithub('nope', 'x').ok, false);
});

test('a main agent\'s slot can be a goal\'s orchestrator: the goal it runs is kept, and shown', () => {
  const file = tmp(), s = createStore({ file, profiles: PROFILES });
  const { id } = s.createSpace('default', 'Signup');
  assert.equal(s.setMain('default', id, { launchId: 'c0000001', model: 'opus', goal: 'g1a2b3c4' }).ok, true);
  assert.equal(s.mainOf('default', id).goal, 'g1a2b3c4');
  assert.equal(s.spacesOf('default')[0].main.goal, 'g1a2b3c4');
  assert.equal(createStore({ file, profiles: PROFILES }).mainOf('default', id).goal, 'g1a2b3c4', 'kept across a restart');
  s.setMain('default', id, { launchId: 'c0000002', model: 'opus' });
  assert.equal(s.mainOf('default', id).goal, undefined, 'a watcher has none');
  assert.equal(s.setMain('default', id, { launchId: 'c0000003', goal: 'x'.repeat(65) }).ok, true);
  assert.equal(s.mainOf('default', id).goal, undefined, 'a goal id is short');
});
