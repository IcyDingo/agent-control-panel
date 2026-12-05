// Closing agents with their goal or space, and cleaning up the worktrees no agent uses, end to end: the real server on
// a throwaway home, a real git repository, and a stand-in `claude` whose `stop` and `rm` change the roster as Claude
// Code's do (`rm` refuses a job whose worktree has work not pushed). Close stops what runs and takes it off the board;
// one `rm` refuses stays, and says why; agents of other goals and spaces are left alone. Run with `npm test`.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

const SERVER = fileURLToPath(new URL('../server.mjs', import.meta.url));
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'acp-close-')));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const sidOf = (id8) => `${id8}-0000-4000-8000-000000000000`;

// A real repository with a remote, and three agent worktrees: one pushed, one with changes, one an agent is in.
const sh = (cwd, ...args) => execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', '-c', 'init.defaultBranch=main', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const origin = path.join(home, 'origin.git'), repo = path.join(home, 'code', 'shop');
fs.mkdirSync(path.dirname(repo), { recursive: true });
sh(home, 'init', '--bare', origin);
sh(home, 'clone', origin, repo);
fs.writeFileSync(path.join(repo, 'a.txt'), 'a\n');
sh(repo, 'add', '.'); sh(repo, 'commit', '-m', 'first'); sh(repo, 'push', '-u', 'origin', 'main');
const wt = (name, { push = false, dirty = false } = {}) => {
  const p = path.join(repo, '.claude', 'worktrees', name);
  sh(repo, 'worktree', 'add', '-b', `worktree-${name}`, p);
  fs.writeFileSync(path.join(p, `${name}.txt`), name); sh(p, 'add', '.'); sh(p, 'commit', '-m', name);
  if (push) sh(p, 'push', '-u', 'origin', `worktree-${name}`);
  if (dirty) fs.writeFileSync(path.join(p, 'wip.txt'), 'wip');
  const old = new Date(Date.now() - 3600_000); fs.utimesSync(p, old, old);
  return p;
};
const wtPushed = wt('pushed', { push: true }), wtDirty = wt('dirty', { push: true, dirty: true }), wtBusy = wt('busy', { push: true }), wtLate = wt('late', { push: true });

fs.mkdirSync(path.join(home, '.claude', 'projects', 'p'), { recursive: true });
fs.writeFileSync(path.join(home, '.claude', 'settings.json'), '{}');
const rosterFile = path.join(home, 'roster.json'), refuseFile = path.join(home, 'refuse-rm');
const alive = spawn('sleep', ['600'], { stdio: 'ignore' });
const readRoster = () => JSON.parse(fs.readFileSync(rosterFile, 'utf8'));
const setRoster = (fn) => { const r = readRoster(); fn(r); fs.writeFileSync(rosterFile + '.t', JSON.stringify(r)); fs.renameSync(rosterFile + '.t', rosterFile); };
fs.writeFileSync(rosterFile, '[]');
const job = (id8, name, cwd, over = {}) => ({ pid: alive.pid, id: id8, cwd, kind: 'background', startedAt: Date.now(), sessionId: sidOf(id8), name, status: 'busy', state: 'running', ...over });

const calls = path.join(home, 'claude-calls.log'), counter = path.join(home, 'counter');
const bin = path.join(home, 'bin');
fs.mkdirSync(bin);
fs.writeFileSync(path.join(bin, 'claude'), `#!${process.execPath}
const fs = require('fs');
const a = process.argv.slice(2), R = ${JSON.stringify(rosterFile)};
if (a[0] === 'agents') { process.stdout.write(fs.readFileSync(R, 'utf8')); process.exit(0); }
fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ args: a }) + '\\n');
const roster = () => JSON.parse(fs.readFileSync(R, 'utf8')), save = (r) => { const t = R + '.' + process.pid; fs.writeFileSync(t, JSON.stringify(r)); fs.renameSync(t, R); };
if (a[0] === 'auth') { console.log('{}'); process.exit(0); }
// Closes run side by side: each change to the roster is made under a lock (a folder made atomically), so none is lost.
const until = (done, apply) => {
  const lock = R + '.lock', wait = new Int32Array(new SharedArrayBuffer(4));
  for (let i = 0; ; i++) { try { fs.mkdirSync(lock); break; } catch { if (i > 2000) process.exit(3); Atomics.wait(wait, 0, 0, 5); } }
  try { const r = roster(); if (!done(r)) save(apply(r)); } finally { fs.rmdirSync(lock); }
};
if (a[0] === 'stop') { until((r) => r.find((x) => x.id === a[1])?.pid == null, (r) => { const j = r.find((x) => x.id === a[1]); if (j) { j.state = 'done'; j.status = 'idle'; j.pid = null; } return r; }); process.exit(0); }
if (a[0] === 'rm') {
  if (fs.existsSync(${JSON.stringify(refuseFile)}) && fs.readFileSync(${JSON.stringify(refuseFile)}, 'utf8').includes(a[1])) { process.stderr.write('Refusing to remove: its worktree has 2 commits not pushed\\n'); process.exit(1); }
  until((r) => !r.some((x) => x.id === a[1]), (r) => r.filter((x) => x.id !== a[1])); process.exit(0);
}
if (a[0] === '--bg') {
  let n = 0; try { n = Number(fs.readFileSync(${JSON.stringify(counter)}, 'utf8')) || 0; } catch {}
  fs.writeFileSync(${JSON.stringify(counter)}, String(++n));
  console.log('backgrounded · e' + String(n).padStart(7, '0'));
  process.exit(0);
}
process.exit(1);
`, { mode: 0o755 });

const prefs = path.join(home, 'panel', 'prefs.json');
fs.mkdirSync(path.dirname(prefs));
fs.writeFileSync(prefs, JSON.stringify({ profile: 'default', glue: { notify: { requests: false, ci: false, watcher: false, ready: false }, followUps: false } }));
fs.writeFileSync(path.join(home, 'panel', 'watcher.json'), JSON.stringify({ v: 1, enabled: false }));
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CLAUDE') && !k.startsWith('ACP_')));
const server = spawn(process.execPath, [SERVER], { env: { ...env, HOME: home, PATH: `${bin}:${env.PATH}`, ACP_PORT: String(PORT), ACP_PREFS: prefs, ACP_GITHUB: 'off' }, stdio: ['ignore', 'pipe', 'pipe'] });
process.on('exit', () => { try { server.kill(); } catch {} try { alive.kill(); } catch {} });
let log = '';
server.stdout.on('data', (d) => { log += d; });
server.stderr.on('data', (d) => { log += d; });
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('server did not start: ' + log)), 10_000);
  server.stdout.on('data', () => { if (log.includes(BASE)) { clearTimeout(t); resolve(); } });
  server.on('exit', () => reject(new Error('server exited: ' + log)));
});
const token = (await (await fetch(BASE + '/')).text()).match(/[0-9a-f]{48}/)[0];
const api = (p, body) => fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'x-acp-token': token }, body: JSON.stringify(body ?? {}) })
  .then(async (r) => ({ status: r.status, ...(await r.json()) }));
async function until(fn, ms = 15_000, every = 150) {
  for (const end = Date.now() + ms; Date.now() < end; await pause(every)) { const v = await fn(); if (v) return v; }
  return null;
}
const snapshot = async () => {
  const c = new AbortController();
  const r = await fetch(`${BASE}/events?t=${token}`, { signal: c.signal });
  const reader = r.body.getReader();
  let buf = '';
  for (;;) { const { value } = await reader.read(); buf += Buffer.from(value).toString(); const m = buf.match(/^data: (.*)\n/m); if (m) { c.abort(); return JSON.parse(m[1]); } }
};
const lines = (f) => { try { return fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const did = (verb, id) => lines(calls).some((c) => c.args[0] === verb && c.args[1] === id);
const onBoard = async (id8) => (await snapshot()).sessions.some((s) => s.sessionId === sidOf(id8));
const idOf = (n) => `e${String(n).padStart(7, '0')}`;
after(async () => { try { alive.kill(); } catch {} if (server.exitCode === null && server.signalCode === null) await new Promise((r) => { server.once('exit', r); server.kill(); }); fs.rmSync(home, { recursive: true, force: true }); });

let goal, A, B, gSpace, otherGoal, loose;

test('Close agents on a goal stops its working agents and takes them off the board; one rm refuses stays, with why', async () => {
  goal = (await api('/api/issue/import', { title: 'Signup', notes: '', items: [{ text: 'Form', note: '' }, { text: 'Emails', note: '' }] })).id;
  [A, B] = (await snapshot()).issues.find((x) => x.id === goal).items.map((x) => x.id);
  const p = await api('/api/issue/prepare', { issue: goal, item: A });
  gSpace = p.space;
  const r = await api('/api/launch', { prompt: p.prompt, cwd: repo, model: 'sonnet', mode: 'default', space: gSpace, issue: { issue: goal, item: A } });
  assert.equal(r.ok, true, JSON.stringify(r));
  setRoster((ro) => ro.push(job(r.id, 'Form', repo)));
  const r2 = await api('/api/issue/pickup', { issue: goal, item: B });
  assert.equal(r2.ok, true, JSON.stringify(r2));
  setRoster((ro) => ro.push(job(r2.id, 'Emails', repo, { state: 'done', status: 'idle' }))); // resting between turns: still up
  // Another space's agent, and the one in the busy worktree: neither is the goal's.
  const other = (await api('/api/space/create', { name: 'Billing' })).id;
  const r3 = await api('/api/launch', { prompt: 'Bill.', cwd: wtBusy, model: 'sonnet', mode: 'default', space: other });
  setRoster((ro) => ro.push(job(r3.id, 'Billing', wtBusy)));
  assert.ok(await until(async () => { const g = (await snapshot()).issues.find((x) => x.id === goal); return g.items.every((x) => x.sessionId); }), 'both parts linked: ' + log.slice(-400));
  // A second goal shares the space, and an agent that is no part of either works in it: it is not this goal's to close.
  otherGoal = (await api('/api/issue/import', { title: 'Other', notes: '', items: [{ text: 'X', note: '' }] })).id;
  assert.equal((await api('/api/issue/link', { issue: otherGoal, space: gSpace })).ok, true);
  loose = await api('/api/launch', { prompt: 'Loose.', cwd: repo, model: 'sonnet', mode: 'default', space: gSpace });
  setRoster((ro) => ro.push(job(loose.id, 'Loose', repo)));
  assert.ok(await until(async () => (await snapshot()).sessions.find((s) => s.sessionId === sidOf(loose.id))?.space === gSpace));
  fs.writeFileSync(refuseFile, r2.id);
  const c = await api('/api/issue/close', { issue: goal });
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(c.closed, 1, JSON.stringify(c));
  assert.deepEqual(c.kept, [{ name: 'Emails', why: 'Refusing to remove: its worktree has 2 commits not pushed' }]);
  assert.ok(did('stop', r.id) && did('rm', r.id), 'the working one is stopped, then removed');
  assert.ok(did('stop', r2.id), 'one resting between turns is stopped too');
  assert.equal(await onBoard(r.id), false);
  assert.equal(await onBoard(r2.id), true, 'kept: rm refused');
  assert.equal(did('stop', r3.id), false, 'another space\'s agent is left alone');
  assert.equal(did('stop', loose.id), false, 'a shared space\'s other agents are left alone');
  assert.ok((await snapshot()).issues.some((x) => x.id === goal), 'the goal stays');
});

test('Delete space with its agents: they are closed; the space stays while one of them had to be kept', async () => {
  const sp = (await api('/api/space/create', { name: 'Spikes' })).id;
  const r = await api('/api/launch', { prompt: 'Spike.', cwd: repo, model: 'sonnet', mode: 'default', space: sp });
  setRoster((ro) => ro.push(job(r.id, 'Spike', repo)));
  // One in the worktree another space's agent works in: `claude rm` would take that worktree, so it is stopped only.
  const r2 = await api('/api/launch', { prompt: 'Spike there.', cwd: wtBusy, model: 'sonnet', mode: 'default', space: sp });
  setRoster((ro) => ro.push(job(r2.id, 'Spike there', wtBusy)));
  assert.ok(await until(async () => (await snapshot()).sessions.filter((s) => s.space === sp).length === 2));
  const c = await api('/api/space/close', { id: sp, delete: true });
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(c.closed, 1);
  assert.ok(did('stop', r.id) && did('rm', r.id));
  assert.deepEqual(c.kept, [{ name: 'Spike there', why: 'Billing works in its worktree too, so it was stopped but kept' }]);
  assert.ok(did('stop', r2.id) && !did('rm', r2.id), 'stopped, never rm');
  assert.equal(c.deleted, false);
  assert.ok((await snapshot()).spaces.some((x) => x.id === sp), 'kept with the agent it still holds');
  assert.equal((await snapshot()).sessions.find((s) => s.sessionId === sidOf(r2.id))?.space, sp);
  // Once nothing is kept, Delete takes the space.
  const empty = (await api('/api/space/create', { name: 'Empty' })).id;
  const r3 = await api('/api/launch', { prompt: 'Brief.', cwd: repo, model: 'sonnet', mode: 'default', space: empty });
  setRoster((ro) => ro.push(job(r3.id, 'Brief', repo)));
  assert.ok(await until(async () => (await snapshot()).sessions.find((s) => s.sessionId === sidOf(r3.id))?.space === empty));
  const d = await api('/api/space/close', { id: empty, delete: true });
  assert.deepEqual([d.ok, d.closed, d.deleted], [true, 1, true]);
  assert.equal((await snapshot()).spaces.some((x) => x.id === empty), false);
});

test('Delete goal with its agents: the goal goes, and its own space once nothing is left in it', async () => {
  fs.rmSync(refuseFile);
  assert.equal((await api('/api/issue/delete', { id: otherGoal })).ok, true); // the space is the goal's alone again
  const c = await api('/api/issue/close', { issue: goal, delete: true });
  assert.ok(did('stop', loose.id) && did('rm', loose.id), 'now its space\'s agents are its own');
  assert.equal(c.ok, true, JSON.stringify(c));
  const s = await snapshot();
  assert.equal(s.issues.some((x) => x.id === goal), false);
  assert.equal(s.spaces.some((x) => x.id === gSpace), false, 'its own space, now empty');
});

test('Delete goal with its agents never deletes a space of yours it only used', async () => {
  const mine = (await api('/api/space/create', { name: 'Mine' })).id;
  const g = (await api('/api/issue/import', { title: 'Linked', notes: '', items: [{ text: 'Y', note: '' }] })).id;
  assert.equal((await api('/api/issue/link', { issue: g, space: mine })).ok, true);
  const c = await api('/api/issue/close', { issue: g, delete: true });
  assert.equal(c.ok, true, JSON.stringify(c));
  const s = await snapshot();
  assert.equal(s.issues.some((x) => x.id === g), false);
  assert.ok(s.spaces.some((x) => x.id === mine), 'your space stays');
});

test('unused worktrees: listed with why each stays, and only the safe ones removed', async () => {
  const w = await api('/api/worktrees', {});
  assert.equal(w.ok, true, JSON.stringify(w));
  const shop = w.repos.find((x) => x.label === 'shop');
  assert.ok(shop, JSON.stringify(w.repos));
  const by = Object.fromEntries(shop.items.map((x) => [x.name, x]));
  assert.equal(by.pushed.go, true);
  assert.deepEqual([by.dirty.go, by.dirty.why], [false, '1 changed file']);
  assert.deepEqual([by.busy.go, by.busy.why], [false, 'Billing is in it']);
  assert.equal(by.late.go, true);
  // An agent starts in one after the list was read, before the poller has seen it: removing reads the rosters again.
  const lateId = 'e0000099';
  setRoster((ro) => ro.push(job(lateId, 'Late', wtLate)));
  const c = await api('/api/worktrees/clean', { repo: shop.repo, paths: shop.items.map((x) => x.path) });
  assert.ok(c.kept.some((k) => k.name === 'late' && k.why === 'Late is in it'), JSON.stringify(c.kept));
  assert.ok(fs.existsSync(wtLate));
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(c.removed, 1);
  assert.equal(fs.existsSync(wtPushed), false);
  assert.ok(fs.existsSync(wtDirty) && fs.existsSync(wtBusy), 'the others stay');
  assert.equal((await api('/api/worktrees/clean', { repo: '/etc', paths: ['/etc/x'] })).ok, false, 'only a repository of this workspace');
});
