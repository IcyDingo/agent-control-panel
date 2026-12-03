// glue-tools: Glue's toolbox in any Claude Code session, as an MCP server on stdio. A fake `call` stands in for Glue's
// own server, and one test runs the real program against a stub HTTP server. Run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TOOLS, createServer, toolsCall } from '../glue-tools.mjs';

function mk(answer = () => ({ ok: true, text: 'fine' })) {
  const out = [], calls = [];
  const s = createServer({ cwd: '/code/shop', write: (line) => out.push(JSON.parse(line)), call: async (verb, args) => { calls.push({ verb, args }); return answer(verb, args); } });
  const ask = async (m) => { await s.handle(JSON.stringify({ jsonrpc: '2.0', ...m })); return out.at(-1); };
  return { ask, out, calls };
}

test('four tools: two propose (drafts the owner confirms), two only read; the brief says never to claim a goal exists', async () => {
  const k = mk();
  const init = await k.ask({ id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } });
  assert.equal(init.result.protocolVersion, '2025-11-25');
  assert.equal(init.result.serverInfo.name, 'glue-tools');
  assert.match(init.result.instructions, /only when/i);
  assert.match(init.result.instructions, /never say/i);
  const tools = (await k.ask({ id: 2, method: 'tools/list' })).result.tools;
  assert.deepEqual(tools.map((t) => t.name), ['propose_goal', 'propose_parts', 'list_goals', 'read_goal']);
  assert.deepEqual(tools.filter((t) => t.annotations?.readOnlyHint).map((t) => t.name), ['list_goals', 'read_goal']);
  for (const t of TOOLS) assert.equal(t.inputSchema.type, 'object', t.name);
  assert.deepEqual(TOOLS[0].inputSchema.required, ['title']);
  assert.ok(TOOLS[0].inputSchema.properties.phases, 'a plan\'s phases');
  assert.equal((await k.ask({ id: 3, method: 'ping' })).result && true, true);
});

test('a call goes to its verb with the session\'s folder; what Glue says comes back as text', async () => {
  const k = mk((verb) => (verb === 'read_goal' ? { ok: false, error: 'There is no such goal here.' } : { ok: true, text: `did ${verb}` }));
  const r = await k.ask({ id: 4, method: 'tools/call', params: { name: 'propose_goal', arguments: { title: 'Signup', cwd: '/elsewhere' } } });
  assert.deepEqual(k.calls.at(-1), { verb: 'propose_goal', args: { title: 'Signup', cwd: '/code/shop' } }, 'the folder is the session\'s, never one the agent names');
  assert.equal(r.result.content[0].text, 'did propose_goal');
  assert.equal(r.result.isError, undefined);
  const bad = await k.ask({ id: 5, method: 'tools/call', params: { name: 'read_goal', arguments: { goal: 'x' } } });
  assert.equal(bad.result.isError, true);
  assert.match(bad.result.content[0].text, /no such goal/);
  const none = await k.ask({ id: 6, method: 'tools/call', params: { name: 'delete_goal', arguments: {} } });
  assert.equal(none.result.isError, true);
  assert.equal(k.calls.length, 2, 'an unknown tool never reaches Glue');
});

test('Glue not running is an error the agent can read, not a crash', async () => {
  const k = mk(() => null);
  const r = await k.ask({ id: 7, method: 'tools/call', params: { name: 'list_goals', arguments: {} } });
  assert.equal(r.result.isError, true);
  assert.match(r.result.content[0].text, /Glue did not answer/);
  assert.match(r.result.content[0].text, /nothing was proposed/);
  const c = toolsCall({ port: 1, key: 'k', timeout: 500 });
  assert.equal(await c('list_goals', {}), null);
});

test('the program reads the port and key from its file at every call: a new key or port reaches a running session', async () => {
  const seen = [];
  const mkSrv = async () => { const srv = http.createServer((req, res) => { let body = ''; req.on('data', (d) => { body += d; });
    req.on('end', () => { seen.push({ port: srv.address().port, key: req.headers['x-glue-tools-key'] }); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ ok: true, text: 'ok' })); }); });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r)); return srv; };
  const a = await mkSrv(), b = await mkSrv(), aPort = a.address().port, bPort = b.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'glue-tools-file-')), file = path.join(dir, 'default.json');
  fs.writeFileSync(file, JSON.stringify({ port: a.address().port, key: 'key-one' }));
  const child = spawn(process.execPath, [fileURLToPath(new URL('../glue-tools.mjs', import.meta.url))], { cwd: dir, env: { ...process.env, GLUE_TOOLS_FILE: file, GLUE_PORT: '', GLUE_TOOLS_KEY: '' } });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  const ask = async (id) => { const before = out.split('\n').length; child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'list_goals', arguments: {} } }) + '\n');
    for (let k = 0; k < 50 && out.split('\n').length === before; k++) await new Promise((r) => setTimeout(r, 100)); };
  await ask(1);
  fs.writeFileSync(file, JSON.stringify({ port: b.address().port, key: 'key-two' }));
  await ask(2);
  child.stdin.end(); a.close(); b.close();
  assert.deepEqual(seen.map((x) => x.key), ['key-one', 'key-two']);
  assert.deepEqual(seen.map((x) => x.port), [aPort, bPort], 'the second call went to the new port');
});

test('the program posts to Glue with its key and the folder it was started in', async () => {
  let seen = null;
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => { seen = { url: req.url, key: req.headers['x-glue-tools-key'], body: JSON.parse(body) }; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ ok: true, text: 'Goals in Work:' })); });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const cwd = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '');
  const child = spawn(process.execPath, [fileURLToPath(new URL('../glue-tools.mjs', import.meta.url))], { cwd, env: { ...process.env, GLUE_PORT: String(srv.address().port), GLUE_TOOLS_KEY: 'secret-key' } });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_goals', arguments: {} } }) + '\n');
  for (let k = 0; k < 50 && !out.includes('\n'); k++) await new Promise((r) => setTimeout(r, 100));
  child.stdin.end();
  srv.close();
  assert.equal(JSON.parse(out.split('\n')[0]).result.content[0].text, 'Goals in Work:');
  assert.deepEqual(seen, { url: '/tools/list_goals', key: 'secret-key', body: { cwd } });
});
