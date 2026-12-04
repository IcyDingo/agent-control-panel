// A goal's orchestrator end to end: the real server on a throwaway home, with a stand-in `claude` (roster, launches,
// messages to a running job) and `gh` (open pull requests, merges). Run with an orchestrator starts one Opus session in
// the goal's space (a watcher there is replaced), and Glue starts no part itself; the orchestrator starts parts with its
// key, inside the goal's limits and phase; it is woken when a part's PR turns ready and writes its recap for that head;
// Stop running retires it and its key opens nothing; one that went down pauses the run, and Resume starts a new one.
// Run with `npm test`.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

const SERVER = fileURLToPath(new URL('../server.mjs', import.meta.url));
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-orch-'));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const sidOf = (id8) => `${id8}-0000-4000-8000-000000000000`;

const checkout = (name, branch) => {
  const dir = path.join(home, 'code', name);
  fs.mkdirSync(path.join(dir, '.git'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.git', 'HEAD'), `ref: refs/heads/${branch}\n`);
  fs.writeFileSync(path.join(dir, '.git', 'config'), '[remote "origin"]\n\turl = git@github.com:o/shop.git\n');
  return dir;
};
const repoA = checkout('a', 'feat-a'), repoB = checkout('b', 'feat-b');
const projects = path.join(home, '.claude', 'projects', 'p');
fs.mkdirSync(projects, { recursive: true });
fs.writeFileSync(path.join(home, '.claude', 'settings.json'), '{}');
const line = (type, role, content, cwd) => JSON.stringify({ parentUuid: null, isSidechain: false, type, cwd, timestamp: new Date().toISOString(), message: { role, ...(role === 'assistant' ? { model: 'claude-opus-5-5' } : {}), content } });
const transcript = (sid, said, cwd) => fs.writeFileSync(path.join(projects, `${sid}.jsonl`), [line('user', 'user', 'go', cwd), line('assistant', 'assistant', [{ type: 'text', text: said }], cwd)].join('\n') + '\n');

const rosterFile = path.join(home, 'roster.json'), roster = [];
const alive = spawn('sleep', ['600'], { stdio: 'ignore' }); // a live process for jobs that rest between turns
const setRoster = (fn) => { fn(roster); fs.writeFileSync(rosterFile, JSON.stringify(roster)); };
const job = (id8, name, cwd, over = {}) => ({ pid: null, id: id8, cwd, kind: 'background', startedAt: Date.now(), sessionId: sidOf(id8), name, status: 'busy', state: 'running', ...over });
setRoster(() => {});

const calls = path.join(home, 'claude-calls.log'), ghCalls = path.join(home, 'gh-calls.log'), counter = path.join(home, 'counter'), prsFile = path.join(home, 'prs.json');
const setPrs = (v) => fs.writeFileSync(prsFile, JSON.stringify(v));
setPrs({ open: [], merged: [] });
const bin = path.join(home, 'bin');
fs.mkdirSync(bin);
fs.writeFileSync(path.join(bin, 'claude'), `#!${process.execPath}
const fs = require('fs');
const a = process.argv.slice(2);
if (a[0] === 'agents') { process.stdout.write(fs.readFileSync(${JSON.stringify(rosterFile)}, 'utf8')); process.exit(0); }
fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ cwd: process.cwd(), args: a }) + '\\n');
if (a[0] === 'auth') { console.log('{}'); process.exit(0); }
if (a[0] === 'rm' || a[0] === 'stop') process.exit(0);
if (a[0] === '--bg' && a.includes('--resume')) { console.log('backgrounded · ' + a[a.indexOf('--resume') + 1].slice(0, 8)); process.exit(0); }
if (a[0] === '--bg') {
  // As a real session does, an orchestrator's tools say hello to Glue while it is still starting, before the launch
  // has come back: what Glue answers then is all the tools it is offered.
  if (a.includes('--mcp-config')) {
    const env = JSON.parse(fs.readFileSync(a[a.indexOf('--mcp-config') + 1], 'utf8')).mcpServers.glue.env;
    let out = '';
    try { out = require('child_process').execFileSync('curl', ['-s', '-X', 'POST', '-H', 'content-type: application/json', '-H', 'x-glue-agent: ' + env.GLUE_AGENT_KEY, '-d', '{}', 'http://127.0.0.1:' + env.GLUE_PORT + '/agent/hello'], { encoding: 'utf8', timeout: 10000 }); } catch (e) { out = 'curl failed'; }
    fs.appendFileSync(${JSON.stringify(path.join(home, 'hello-at-launch.log'))}, out.replace(/\\n/g, ' ') + '\\n');
  }
  // An orchestrator takes a while to start when the slow file says so.
  if (fs.existsSync(${JSON.stringify(path.join(home, 'slow-orch'))}) && String(a.at(-1)).startsWith('Run the goal')) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000);
  let n = 0; try { n = Number(fs.readFileSync(${JSON.stringify(counter)}, 'utf8')) || 0; } catch {}
  fs.writeFileSync(${JSON.stringify(counter)}, String(++n));
  console.log('backgrounded · d' + String(n).padStart(7, '0'));
  process.exit(0);
}
if (a[0] === '--resume') setTimeout(() => process.exit(0), 20000);
else if (a[0] === '-p') { console.log(JSON.stringify({ type: 'result', is_error: true, result: 'no' })); process.exit(0); }
else process.exit(1);
`, { mode: 0o755 });
fs.writeFileSync(path.join(bin, 'gh'), `#!${process.execPath}
const fs = require('fs');
const a = process.argv.slice(2), after = (x) => a[a.indexOf(x) + 1];
fs.appendFileSync(${JSON.stringify(ghCalls)}, JSON.stringify(a) + '\\n');
const out = (v) => { process.stdout.write(typeof v === 'string' ? v : JSON.stringify(v)); process.exit(0); };
const prs = JSON.parse(fs.readFileSync(${JSON.stringify(prsFile)}, 'utf8'));
const at = new Date().toISOString();
if (a[0] === 'auth') { process.stderr.write('Logged in to github.com account me\\n'); process.exit(0); }
if (a[0] === 'repo' && a[1] === 'view') out({ defaultBranchRef: { name: 'main' }, viewerDefaultMergeMethod: 'SQUASH' });
if (a[0] === 'search') out([]);
if (a[0] === 'pr' && a[1] === 'list' && after('--state') === 'open') out(prs.open.map((p) => ({ number: p.number, title: 'x', url: 'https://github.com/o/shop/pull/' + p.number, isDraft: false,
  headRefName: p.branch, headRefOid: p.sha ?? 'abc' + p.number, baseRefName: 'main', isCrossRepository: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN',
  reviewDecision: '', statusCheckRollup: [], updatedAt: at, author: { login: 'me' } })));
if (a[0] === 'pr' && a[1] === 'list' && after('--state') === 'merged') out(prs.merged.map((p) => ({ number: p.number, title: 'x', url: 'https://github.com/o/shop/pull/' + p.number,
  headRefName: p.branch, baseRefName: 'main', mergedAt: at, mergeCommit: { oid: 'm' + p.number }, author: { login: 'me' } })));
if (a[0] === 'pr' && a[1] === 'merge') process.exit(0);
if (a[0] === 'run' && a[1] === 'list') out([]);
process.exit(1);
`, { mode: 0o755 });

const prefs = path.join(home, 'panel', 'prefs.json');
fs.mkdirSync(path.dirname(prefs));
fs.writeFileSync(prefs, JSON.stringify({ profile: 'default', glue: { notify: { requests: false, ci: false, watcher: false, ready: false }, followUps: false } }));
fs.writeFileSync(path.join(home, 'panel', 'watcher.json'), JSON.stringify({ v: 1, enabled: false }));
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CLAUDE') && !k.startsWith('ACP_')));
const server = spawn(process.execPath, [SERVER], { env: { ...env, HOME: home, PATH: `${bin}:${env.PATH}`, ACP_PORT: String(PORT), ACP_PREFS: prefs,
  ACP_NOTICE_QUIET_MS: '600', ACP_NOTICE_TICK_MS: '200' }, stdio: ['ignore', 'pipe', 'pipe'] });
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
/** A call as the orchestrator's tools make it: its key, no Origin. */
const agent = (verb, body, key) => fetch(`${BASE}/agent/${verb}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-glue-agent': key }, body: JSON.stringify(body ?? {}) })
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
  for (;;) { const { value } = await reader.read(); buf += Buffer.from(value).toString(); const m = buf.match(/^data: (.*)$/m); if (m) { c.abort(); return JSON.parse(m[1]); } }
};
const lines = (f) => { try { return fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const launches = () => lines(calls).filter((c) => c.args[0] === '--bg' && !c.args.includes('--resume'));
const orchLaunches = () => launches().filter((c) => c.args.includes('--mcp-config') && /^Run the goal/.test(String(c.args.at(-1))));
const partLaunches = () => launches().filter((c) => !c.args.includes('--mcp-config'));
const told = (sid) => lines(calls).filter((c) => c.args[0] === '--resume' && c.args[1] === sid).map((c) => String(c.args.at(-1)));
const merges = () => lines(ghCalls).filter((a) => a[0] === 'pr' && a[1] === 'merge');
const issueAt = async (id) => (await snapshot()).issues.find((x) => x.id === id);
const partOf = async (id, item) => (await issueAt(id)).items.find((x) => x.id === item);
const idOf = (n) => `d${String(n).padStart(7, '0')}`;
const keyIn = (c) => JSON.parse(fs.readFileSync(c.args[c.args.indexOf('--mcp-config') + 1], 'utf8')).mcpServers.glue.env.GLUE_AGENT_KEY;
after(async () => { try { alive.kill(); } catch {} if (server.exitCode === null && server.signalCode === null) await new Promise((r) => { server.once('exit', r); server.kill(); }); fs.rmSync(home, { recursive: true, force: true }); });

let goal, other, A, B, C, D, space, key, ORCH;

test('Run starts an orchestrator in the goal\'s space in place of its watcher, and Glue starts no part itself', async () => {
  const made = await api('/api/issue/import', { title: 'Signup', notes: 'Email signup.', phases: ['Build', 'Polish'],
    items: [{ text: 'Form', note: '', phase: 0 }, { text: 'Emails', note: '', phase: 0 }, { text: 'Tests', note: '', phase: 1 }] });
  assert.equal(made.ok, true, JSON.stringify(made));
  goal = made.id;
  other = (await api('/api/issue/import', { title: 'Other', notes: '', items: [{ text: 'Elsewhere', note: '' }] })).id;
  [A, B, C] = (await issueAt(goal)).items.map((x) => x.id);
  // Form picked up by hand: the goal gets its folder and space.
  const p = await api('/api/issue/prepare', { issue: goal, item: A });
  space = p.space;
  const r = await api('/api/launch', { prompt: p.prompt, cwd: repoA, model: 'sonnet', mode: 'default', space, issue: { issue: goal, item: A } });
  assert.equal(r.ok, true, JSON.stringify(r));
  setRoster((ro) => ro.push(job(r.id, 'Form', repoA)));
  assert.ok(await until(async () => (await partOf(goal, A)).branches.includes('feat-a')), 'A is linked: ' + log.slice(-400));
  // A watcher main agent in that space.
  const w = await api('/api/launch', { prompt: 'Watch.', cwd: repoA, model: '', mode: 'default', space, main: true });
  assert.equal(w.ok, true, JSON.stringify(w));
  setRoster((ro) => ro.push(job(w.id, 'main agent', repoA, { status: 'idle', state: 'done', pid: alive.pid })));
  assert.ok(await until(async () => (await snapshot()).sessions.find((s) => s.sessionId === sidOf(w.id))?.role === 'main'), 'the watcher leads the space');
  const before = partLaunches().length;
  assert.equal((await api('/api/issue/run', { issue: goal, on: true })).ok, true);
  assert.ok(await until(() => orchLaunches().length === 1), 'an orchestrator starts: ' + log.slice(-600));
  const o = orchLaunches()[0], a = o.args;
  assert.equal(a[a.indexOf('--model') + 1], 'opus');
  assert.match(a[a.indexOf('--disallowedTools') + 1], /^Edit,Write,NotebookEdit,/);
  assert.match(a[a.indexOf('--disallowedTools') + 1], /Bash\(gh pr merge:\*\)/, 'it cannot merge from its shell');
  assert.match(a[a.indexOf('--disallowedTools') + 1], /(^|,)Agent(,|$)/, 'no subagent of its own does a part\'s work');
  assert.match(a[a.indexOf('--disallowedTools') + 1], /Bash\(claude:\*\)/, 'and it starts no session of its own: only start_part');
  const early = JSON.parse(fs.readFileSync(path.join(home, 'hello-at-launch.log'), 'utf8').trim().split('\n').at(-1)); // the watcher's came first
  assert.equal(early.goal, true, 'its tools, saying hello while it starts, are told it is an orchestrator: ' + JSON.stringify(early));
  assert.match(a.at(-1), /^Run the goal "Signup"/);
  assert.match(a.at(-1), /write_recap/, 'it is told to recap the ready PRs it finds');
  assert.doesNotMatch(a[a.indexOf('--allowedTools') + 1], /Bash\(git/, 'git can write files (--output): not approved ahead');
  assert.ok(lines(calls).some((c) => c.args[0] === 'stop' && c.args[1] === w.id), 'the watcher is stopped');
  key = keyIn(o);
  ORCH = sidOf(idOf(Number(fs.readFileSync(counter, 'utf8'))));
  setRoster((ro) => { ro.splice(ro.findIndex((j) => j.id === w.id), 1); ro.push(job(ORCH.slice(0, 8), 'orchestrator', repoA, { status: 'idle', state: 'done', pid: alive.pid })); });
  transcript(ORCH, 'Started nothing yet: Form is under way.', repoA);
  const g = await until(async () => { const x = await issueAt(goal); return x.orch?.sessionId === ORCH && x.orch.up ? x : null; });
  assert.ok(g, 'the page shows it on the goal: ' + JSON.stringify((await issueAt(goal)).orch));
  await pause(2500);
  assert.equal(partLaunches().length, before, 'Glue starts no part: the orchestrator does');
  const hello = await agent('hello', {}, key);
  assert.equal(hello.goal, true);
  assert.match(hello.instructions, /orchestrator of the goal "Signup"/);
  const read = await agent('goal', {}, key);
  assert.equal(read.ok, true, JSON.stringify(read));
  assert.match(read.text, /Signup/);
  assert.match(read.text, new RegExp(`\\[${B}\\] Emails`));
  assert.match(read.text, /Email signup\./, 'its context');
});

test('start_part starts a part of the current phase inside the limits, and refuses the rest', async () => {
  assert.match((await agent('part', { part: C, task: 'Write the tests.' }, key)).error, /later phase/);
  const elsewhere = (await issueAt(other)).items[0].id;
  assert.match((await agent('part', { part: elsewhere, task: 'x' }, key)).error, /No such part/, 'another goal\'s part is not its');
  assert.match((await agent('part', { part: A, task: 'x' }, key)).error, /already/);
  assert.match((await agent('part', { part: B, task: '/clear' }, key)).error, /cannot start with/);
  assert.match((await agent('part', { part: B, task: 'x', model: 'fable' }, key)).error, /Pick its model/);
  const n = partLaunches().length;
  const s = await agent('part', { part: B, task: 'Build the emails on the existing mailer.' }, key);
  assert.equal(s.ok, true, JSON.stringify(s));
  assert.ok(await until(() => partLaunches().length === n + 1));
  const task = partLaunches().at(-1).args.at(-1);
  assert.match(task, /^Build the emails on the existing mailer\./);
  assert.match(task, /\nEmails\n/);
  assert.match(task, /open a pull request\. Do not merge it\./);
  setRoster((ro) => ro.push(job(idOf(Number(fs.readFileSync(counter, 'utf8'))), 'Emails', repoB)));
  assert.ok(await until(async () => (await partOf(goal, B)).branches.includes('feat-b')));
  D = (await api('/api/issue/item/add', { issue: goal, text: 'Copy', phase: (await issueAt(goal)).phases[0].id })).id;
  assert.match((await agent('part', { part: D, task: 'Write the copy.' }, key)).error, /2 at once/, 'two busy: no third');
});

test('a part\'s PR turning ready wakes the orchestrator, which recaps that head; Glue alerts and leaves the merge to the owner', async () => {
  const k = told(ORCH).length;
  setPrs({ open: [{ number: 31, branch: 'feat-a', sha: 'a31' }], merged: [] });
  setRoster((ro) => { ro.find((j) => j.name === 'Form').status = 'idle'; });
  const woke = await until(async () => { await api('/api/github/refresh', {}); return told(ORCH).slice(k).find((t) => /pull request #31 is ready at head a31/.test(t)); }, 25_000, 800);
  assert.ok(woke, 'told of the ready PR: ' + JSON.stringify(told(ORCH)) + log.slice(-600));
  assert.match(woke, /write_recap/);
  assert.match((await agent('recap', { part: A, head: 'old', text: 'x', hold: false, why: '' }, key)).error, /head/, 'not for a head it did not read');
  assert.match((await agent('recap', { part: B, head: 'abc', text: 'x', hold: false, why: '' }, key)).error, /no ready pull request/);
  const w = await agent('recap', { part: A, head: 'a31', text: 'Adds the signup form.\nCheck the error state.', hold: false, why: '' }, key);
  assert.equal(w.ok, true, JSON.stringify(w));
  const it = await partOf(goal, A);
  assert.deepEqual([it.recap.pr, it.recap.sha, it.recap.hold, it.recap.told], [31, 'a31', false, true]);
  assert.match(it.recap.text, /^Adds the signup form\./);
  const k2 = told(ORCH).length;
  await pause(2500);
  assert.equal(told(ORCH).length, k2, 'the recap is no news: no second wake-up');
  assert.equal(merges().length, 0, 'merging is off: the owner merges');
  assert.equal(lines(calls).filter((c) => c.args[0] === '-p').length, 0, 'no Sonnet recap: the orchestrator wrote it');
});

test('an orchestrator that went down pauses the run; Resume starts a new one', async () => {
  setRoster((ro) => { const j = ro.find((x) => x.sessionId === ORCH); j.state = 'failed'; j.pid = null; });
  const paused = await until(async () => (await issueAt(goal)).run.paused, 15_000, 300);
  assert.match(paused ?? '', /orchestrator stopped/);
  assert.equal(orchLaunches().length, 1, 'not restarted by itself');
  assert.equal((await agent('part', { part: D, task: 'x' }, key)).ok, false, 'its key acts no more');
  // Restarted by the owner with a reply, it keeps the orchestrator's flags.
  const rr = await api('/api/reply', { sessionId: ORCH, text: 'Carry on.', model: 'fable' });
  assert.equal(rr.ok, true, JSON.stringify(rr));
  const ra = lines(calls).findLast((c) => c.args.includes('--resume') && c.args.at(-1) === 'Carry on.').args;
  assert.match(ra[ra.indexOf('--disallowedTools') + 1] ?? '', /Bash\(gh pr merge:\*\)/, 'never the watcher\'s flags: ' + JSON.stringify(ra));
  assert.equal((await api('/api/issue/run', { issue: goal, on: true })).ok, true);
  assert.ok(await until(() => orchLaunches().length === 2), 'Resume starts another: ' + log.slice(-600));
  const k2 = keyIn(orchLaunches()[1]);
  assert.notEqual(k2, key);
  assert.equal((await agent('goal', {}, key)).status, 403, 'the old key opens nothing');
  key = k2;
  ORCH = sidOf(idOf(Number(fs.readFileSync(counter, 'utf8'))));
  setRoster((ro) => ro.push(job(ORCH.slice(0, 8), 'orchestrator', repoA, { status: 'idle', state: 'done', pid: alive.pid })));
  assert.ok(await until(async () => (await issueAt(goal)).orch?.sessionId === ORCH));
  assert.equal((await issueAt(goal)).run.paused, null);
});

test('turning its space\'s main agent off pauses the run: it is not started again by itself', async () => {
  const o = orchLaunches().length;
  assert.equal((await api('/api/main/watch', { space, on: false })).ok, true);
  const paused = await until(async () => (await issueAt(goal)).run.paused, 10_000, 300);
  assert.match(paused ?? '', /turned its orchestrator off/);
  await pause(2000);
  assert.equal(orchLaunches().length, o, 'no new one');
  assert.equal((await api('/api/issue/run', { issue: goal, on: true })).ok, true);
  assert.ok(await until(() => orchLaunches().length === o + 1), 'Resume starts one');
  key = keyIn(orchLaunches().at(-1));
  ORCH = sidOf(idOf(Number(fs.readFileSync(counter, 'utf8'))));
  setRoster((ro) => ro.push(job(ORCH.slice(0, 8), 'orchestrator', repoA, { status: 'idle', state: 'done', pid: alive.pid })));
  assert.ok(await until(async () => (await issueAt(goal)).orch?.sessionId === ORCH));
});

test('Stop running retires the orchestrator: off its slot, stopped, and its key opens nothing', async () => {
  assert.equal((await api('/api/issue/run', { issue: goal, on: false })).ok, true);
  assert.ok(await until(() => lines(calls).some((c) => c.args[0] === 'stop' && c.args[1] === ORCH.slice(0, 8))), 'stopped: ' + log.slice(-400));
  assert.equal((await agent('goal', {}, key)).status, 403);
  assert.equal((await issueAt(goal)).orch, null);
  // Without an orchestrator, Run is Glue's own loop again.
  const n = partLaunches().length, o = orchLaunches().length;
  assert.equal((await api('/api/issue/run', { issue: goal, on: true, orch: false })).ok, true);
  assert.ok(await until(() => partLaunches().length > n), 'Glue starts Copy itself');
  assert.equal(orchLaunches().length, o);
  await api('/api/issue/run', { issue: goal, on: false });
});

test('Stop running while its orchestrator is still launching: the launch is retired, and its key opens nothing', async () => {
  fs.writeFileSync(path.join(home, 'slow-orch'), '1');
  const o = orchLaunches().length, n0 = Number(fs.readFileSync(counter, 'utf8'));
  assert.equal((await api('/api/issue/run', { issue: goal, on: true, orch: true })).ok, true);
  await pause(1200);
  assert.equal((await api('/api/issue/run', { issue: goal, on: false })).ok, true);
  assert.ok(await until(() => orchLaunches().length === o + 1, 10_000), 'the launch went out');
  fs.rmSync(path.join(home, 'slow-orch'));
  const k = keyIn(orchLaunches().at(-1));
  await pause(1500);
  assert.equal((await agent('goal', {}, k)).status, 403, 'its key opens nothing');
  assert.ok(await until(() => Number(fs.readFileSync(counter, 'utf8')) === n0 + 1), 'the launch came back');
  await pause(500);
  const late = idOf(n0 + 1);
  setRoster((ro) => ro.push(job(late, 'orchestrator', repoA, { status: 'idle', state: 'done', pid: alive.pid })));
  assert.ok(await until(() => lines(calls).some((c) => c.args[0] === 'stop' && c.args[1] === late)), 'stopped once it shows: ' + log.slice(-400));
  assert.equal((await issueAt(goal)).orch, null);
});
