// Glue's toolbox end to end: the real server on a throwaway home with two Claude logins, each its own workspace. A
// toolbox call (what glue-tools.mjs posts) carries its login's key and its session's folder; Glue places it the way it
// places that login's sessions, keeps a proposal as a draft on Home, and never lets a login reach a workspace that
// doesn't use it. Run with `npm test`. Starts the server on a spare port.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

const SERVER = fileURLToPath(new URL('../server.mjs', import.meta.url));
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-toolbox-'));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Two checkouts: shop (unsorted: the default login's home takes it) and books (sorted into the contract workspace).
const repoAt = (name) => {
  const dir = path.join(home, 'code', name);
  fs.mkdirSync(path.join(dir, '.git'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  fs.writeFileSync(path.join(dir, '.git', 'config'), `[remote "origin"]\n\turl = git@github.com:o/${name}.git\n`);
  return dir;
};
const shop = repoAt('shop'), books = repoAt('books'), scratch = path.join(home, 'scratch');
fs.mkdirSync(scratch, { recursive: true });
// The default login is connected (its settings send this panel live updates); the contract one is not.
const wanted = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../hooks.example.json', import.meta.url)), 'utf8').replaceAll('127.0.0.1:4747/', `127.0.0.1:${PORT}/`));
for (const dir of ['.claude', '.claude-contract']) {
  fs.mkdirSync(path.join(home, dir, 'projects'), { recursive: true });
  fs.writeFileSync(path.join(home, dir, 'settings.json'), dir === '.claude' ? JSON.stringify({ hooks: wanted.hooks, permissions: { allow: ['Bash(npm test)'] } }) : '{}');
}

const calls = path.join(home, 'claude-calls.log');
const bin = path.join(home, 'bin');
fs.mkdirSync(bin);
fs.writeFileSync(path.join(bin, 'claude'), `#!${process.execPath}
const fs = require('fs'), path = require('path');
const a = process.argv.slice(2), cfg = process.env.CLAUDE_CONFIG_DIR ?? null;
if (a[0] === 'agents') { process.stdout.write('[]'); process.exit(0); }
fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ args: a, env: cfg }) + '\\n');
if (a[0] === 'auth') { console.log('{}'); process.exit(0); }
// claude mcp: user-scope servers live in the login's .claude.json, as the real one keeps them.
if (a[0] === 'mcp') {
  const file = cfg ? path.join(cfg, '.claude.json') : path.join(process.env.HOME, '.claude.json');
  let c = {}; try { c = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  c.mcpServers ??= {};
  if (a[1] === 'remove') { const had = Boolean(c.mcpServers[a[a.length - 1]]); delete c.mcpServers[a[a.length - 1]]; fs.writeFileSync(file, JSON.stringify(c)); process.exit(had ? 0 : 1); }
  if (a[1] === 'add-json' && a[2] === '--scope' && a[3] === 'user') {
    if (c.mcpServers[a[4]]) { console.error('already exists'); process.exit(1); }
    c.mcpServers[a[4]] = JSON.parse(a[5]); fs.writeFileSync(file, JSON.stringify(c)); process.exit(0);
  }
}
process.exit(1);
`, { mode: 0o755 });

const prefs = path.join(home, 'panel', 'prefs.json');
fs.mkdirSync(path.dirname(prefs));
fs.writeFileSync(prefs, JSON.stringify({ profile: 'default', glue: { notify: { requests: false, ci: false, watcher: false }, followUps: false } }));
fs.writeFileSync(path.join(home, 'panel', 'watcher.json'), JSON.stringify({ v: 1, enabled: false }));
/** The toolbox's registration in the default login, as Glue made it at start. */
const entry = () => { try { return JSON.parse(fs.readFileSync(path.join(home, '.claude.json'), 'utf8')).mcpServers?.['glue-tools'] ?? null; } catch { return null; } };
const logged = () => { try { return fs.readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };

const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CLAUDE') && !k.startsWith('ACP_')));
const server = spawn(process.execPath, [SERVER], { env: { ...env, HOME: home, PATH: `${bin}:${env.PATH}`, ACP_PORT: String(PORT), ACP_PREFS: prefs, ACP_GITHUB: 'off' }, stdio: ['ignore', 'pipe', 'pipe'] });
process.on('exit', () => { try { server.kill(); } catch {} });
let log = '';
server.stdout.on('data', (d) => { log += d; });
server.stderr.on('data', (d) => { log += d; });
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('server did not start: ' + log)), 10_000);
  server.stdout.on('data', () => { if (log.includes(BASE)) { clearTimeout(t); resolve(); } });
  server.on('exit', () => reject(new Error('server exited: ' + log)));
});
after(async () => { if (server.exitCode === null && server.signalCode === null) await new Promise((r) => { server.once('exit', r); server.kill(); }); fs.rmSync(home, { recursive: true, force: true }); });
const token = (await (await fetch(BASE + '/')).text()).match(/[0-9a-f]{48}/)[0];

/** A page: its stream (so it has an id), shown workspace `ws`. */
async function page(ws) {
  const client = crypto.randomBytes(8).toString('hex'), c = new AbortController();
  const r = await fetch(`${BASE}/events?t=${token}&c=${client}`, { signal: c.signal });
  const reader = r.body.getReader();
  let buf = '';
  (async () => { try { for (;;) { const { value, done } = await reader.read(); if (done) break; buf += Buffer.from(value).toString(); } } catch {} })();
  const call = (p, body) => fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE, 'x-acp-token': token, 'x-acp-client': client }, body: JSON.stringify(body ?? {}) })
    .then(async (x) => ({ status: x.status, ...(await x.json()) }));
  if (ws !== 'default') assert.equal((await call('/api/workspace/focus', { ws })).ok, true);
  const latest = () => { const all = [...buf.matchAll(/^data: (.*)$/gm)]; return all.length ? JSON.parse(all.at(-1)[1]) : null; };
  return { call, latest, close: () => c.abort() };
}
/** A toolbox call, as glue-tools.mjs makes it. */
const toolFile = () => { try { return JSON.parse(fs.readFileSync(entry()?.env?.GLUE_TOOLS_FILE, 'utf8')); } catch { return null; } };
const tool = (verb, args, { key = toolFile()?.key, origin } = {}) => fetch(`${BASE}/tools/${verb}`, { method: 'POST',
  headers: { 'content-type': 'application/json', ...(key ? { 'x-glue-tools-key': key } : {}), ...(origin ? { origin } : {}) }, body: JSON.stringify(args) })
  .then(async (x) => ({ status: x.status, ...(await x.json().catch(() => ({}))) }));
async function until(fn, ms = 8000) { for (const end = Date.now() + ms; Date.now() < end; await pause(120)) { const v = await fn(); if (v) return v; } return null; }

const D = await page('default'), C = await page('contract');
assert.ok(await until(() => entry()), 'Glue registered its toolbox: ' + log);
// books belongs to the contract workspace.
assert.equal((await C.call('/api/workspace/assign', { key: 'gh:o/books', ws: ['contract'] })).ok, true);
after(() => { D.close(); C.close(); });

test('a connected login gets the toolbox and the allow rule at start, once; a login not connected gets nothing', async () => {
  const e = entry();
  assert.equal(e.type, 'stdio');
  assert.equal(e.args[0], fileURLToPath(new URL('../glue-tools.mjs', import.meta.url)));
  assert.equal(e.env.GLUE_LOGIN, 'default');
  assert.equal(e.env.GLUE_TOOLS_KEY, undefined, 'the key is not in the registration');
  assert.equal(e.env.GLUE_PORT, undefined);
  assert.ok(e.env.GLUE_TOOLS_FILE.startsWith(path.join(home, 'panel') + path.sep), 'a file in Glue\'s folder');
  const f = toolFile();
  assert.equal(f.port, PORT);
  assert.match(f.key, /^[0-9a-f]{64}$/);
  assert.equal((fs.statSync(e.env.GLUE_TOOLS_FILE).mode & 0o777).toString(8), '600');
  assert.ok(!logged().some((c) => c.args.join(' ').includes(f.key)), 'the key never on claude\'s command line');
  const kept = JSON.parse(fs.readFileSync(path.join(home, 'panel', 'toolbox.json'), 'utf8'));
  assert.equal(kept.keys.default, crypto.createHash('sha256').update(f.key).digest('hex'), 'Glue checks calls by its hash');
  assert.ok(!JSON.stringify(kept).includes(f.key));
  assert.equal((fs.statSync(path.join(home, 'panel', 'toolbox.json')).mode & 0o777).toString(8), '600');
  const settings = JSON.parse(fs.readFileSync(path.join(home, '.claude', 'settings.json'), 'utf8'));
  assert.deepEqual(settings.permissions.allow, ['Bash(npm test)', 'mcp__glue-tools']);
  assert.ok(settings.hooks.Stop, 'its hooks are kept');
  await pause(1500);
  const adds = logged().filter((c) => c.args[0] === 'mcp' && c.args[1] === 'add-json');
  assert.equal(adds.length, 1, 'registered once, not on every refresh');
  assert.equal(adds[0].env, null, 'in the default login');
  assert.ok(!logged().some((c) => c.args[0] === 'mcp' && c.env?.endsWith('.claude-contract')), 'not in a login that is not connected');
  assert.equal(fs.existsSync(path.join(home, '.claude-contract', '.claude.json')), false);
});

test('propose_goal keeps a draft on Home; Create from it makes the goal in its folder and drops the draft', async () => {
  const r = await tool('propose_goal', { cwd: shop, title: 'Signup flow', context: 'Why.', phases: [{ title: 'Design', parts: [{ text: 'Wireframes' }] }, { title: 'Build', parts: [{ text: 'API' }] }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(r.text, /Home/);
  assert.doesNotMatch(r.text, /created|made the goal/i, 'it never says the goal exists');
  const snap = await until(() => (D.latest()?.drafts ?? []).length && D.latest());
  const d = snap.drafts[0];
  assert.deepEqual([d.kind, d.goal.title, d.goal.phases, d.from.folder, d.from.name], ['goal', 'Signup flow', ['Design', 'Build'], shop, 'shop']);
  assert.deepEqual(C.latest()?.drafts ?? [], [], 'not in the other workspace');
  const made = await D.call('/api/issue/import', { ...d.goal, draft: d.id });
  assert.equal(made.ok, true, JSON.stringify(made));
  const g = await until(() => D.latest()?.issues?.find((x) => x.id === made.id));
  assert.equal(g.folder, shop, 'its first pick-up starts where it was planned');
  assert.deepEqual(g.phases.map((p) => p.title), ['Design', 'Build']);
  assert.ok(await until(() => !(D.latest()?.drafts ?? []).some((x) => x.id === d.id)), 'the draft is gone');
});

test('a call without the key, with another key, or from a browser is refused', async () => {
  assert.equal((await tool('list_goals', { cwd: shop }, { key: null })).status, 403);
  assert.equal((await tool('list_goals', { cwd: shop }, { key: 'f'.repeat(64) })).status, 403);
  assert.equal((await tool('list_goals', { cwd: shop }, { origin: BASE })).status, 403);
  assert.equal((await tool('nope', { cwd: shop })).status, 404);
});

test('the seal: a login\'s call never reaches a workspace that does not use it, whatever folder it names', async () => {
  const theirs = await C.call('/api/issue/create', { title: 'Contract secret goal' });
  assert.equal(theirs.ok, true);
  const listed = await tool('list_goals', { cwd: books });
  assert.equal(listed.ok, true);
  assert.match(listed.text, /Signup flow/, 'its own workspace: the login\'s home');
  assert.doesNotMatch(listed.text, /Contract secret goal/);
  assert.equal((await tool('read_goal', { cwd: books, goal: theirs.id })).ok, false);
  const p = await tool('propose_goal', { cwd: books, title: 'From books', parts: [{ text: 'x' }] });
  assert.equal(p.ok, true);
  assert.ok(await until(() => (D.latest()?.drafts ?? []).some((x) => x.goal?.title === 'From books')), 'lands in the login\'s home');
  assert.ok(!(C.latest()?.drafts ?? []).some((x) => x.goal?.title === 'From books'));
  const fromBooks = D.latest().drafts.find((x) => x.goal?.title === 'From books');
  assert.equal(fromBooks.from.folder, null, 'a repository of a workspace that does not use the login is not carried along');
  assert.equal(fromBooks.from.name, '');
  const s = await tool('list_goals', { cwd: scratch });
  assert.equal(s.ok, true, 'a folder in no repository works too');
});

test('read_goal and propose_parts: parts land on their goal as a draft, and Add puts them in the current phase', async () => {
  const g = D.latest().issues.find((x) => x.title === 'Signup flow');
  const read = await tool('read_goal', { cwd: shop, goal: 'signup flow' });
  assert.equal(read.ok, true, JSON.stringify(read));
  assert.match(read.text, /Why\./);
  assert.match(read.text, /Design/);
  assert.match(read.text, /Wireframes/);
  assert.equal((await tool('propose_parts', { cwd: shop, goal: g.id, phase: 'Nope', parts: [{ text: 'x' }] })).ok, false, 'an unknown phase');
  const r = await tool('propose_parts', { cwd: shop, goal: g.id, parts: [{ text: 'Copy', note: 'short' }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  const d = (await until(() => (D.latest()?.drafts ?? []).find((x) => x.kind === 'parts')));
  assert.equal(d.issue, g.id);
  assert.equal((await D.call('/api/issue/draft/parts', { id: d.id })).ok, true);
  const after = await until(() => { const x = D.latest()?.issues?.find((y) => y.id === g.id); return x?.items.some((y) => y.text === 'Copy') && x; });
  assert.equal(after.items.find((y) => y.text === 'Copy').phase, after.phases[0].id, 'the current phase');
  assert.equal(after.items.find((y) => y.text === 'Copy').note, 'short');
  const other = (D.latest().drafts ?? []).find((x) => x.goal?.title === 'From books');
  assert.equal((await D.call('/api/issue/draft/dismiss', { id: other.id })).ok, true);
  assert.equal((await C.call('/api/issue/draft/dismiss', { id: other.id })).ok, false, 'another workspace\'s');
});

test('a proposal names the session it came from, when Glue knows it', async () => {
  const SID = 'abababab-1111-4111-8111-111111111111';
  const hook = (e) => fetch(BASE + '/hook/event', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(e) });
  assert.equal((await hook({ session_id: SID, transcript_path: path.join(home, '.claude', 'projects', 'p', `${SID}.jsonl`), cwd: shop,
    hook_event_name: 'PreToolUse', tool_name: 'mcp__glue-tools__propose_goal', tool_input: {}, permission_mode: 'default' })).status, 200);
  assert.ok(await until(() => D.latest()?.sessions?.some((s) => s.sessionId === SID)), 'Glue sees the session');
  assert.equal((await tool('propose_goal', { cwd: shop, title: 'Named', parts: [{ text: 'x' }] })).ok, true);
  const d = await until(() => (D.latest()?.drafts ?? []).find((x) => x.goal?.title === 'Named'));
  assert.equal(d.from.session, SID);
  assert.equal(d.from.name, 'shop', 'its name as Glue shows it');
  assert.equal((await tool('propose_goal', { cwd: scratch, title: 'Unnamed', parts: [{ text: 'x' }] })).ok, true);
  const u = await until(() => (D.latest()?.drafts ?? []).find((x) => x.goal?.title === 'Unnamed'));
  assert.equal(u.from.session, null, 'no session of that login in that folder');
});
