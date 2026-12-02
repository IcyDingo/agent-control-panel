// toolbox: what Glue's toolbox (glue-tools.mjs) proposes, checked and made the shape a goal is made from, and how
// Glue registers the toolbox in a Claude login. Run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goalFromTool, partsFromTool } from '../toolbox.mjs';

test('a proposed plan becomes one goal: phases in order, each part with its phase', () => {
  const r = goalFromTool({ title: ' Signup flow ', context: 'Why we do it.', phases: [
    { title: 'Design', parts: [{ text: 'Wireframes', note: 'mobile first' }, { text: 'Copy' }] },
    { title: 'Build', parts: [{ text: 'API endpoint' }] },
    { title: 'Later', parts: [] }] });
  assert.deepEqual(r, { ok: true, goal: { title: 'Signup flow', notes: 'Why we do it.', phases: ['Design', 'Build', 'Later'],
    items: [{ text: 'Wireframes', note: 'mobile first', phase: 0 }, { text: 'Copy', note: '', phase: 0 }, { text: 'API endpoint', note: '', phase: 1 }] } });
  assert.deepEqual(goalFromTool({ title: 'Fix', parts: [{ text: 'a' }, 'b'] }), { ok: true, goal: { title: 'Fix', notes: '', items: [{ text: 'a', note: '' }, { text: 'b', note: '' }] } });
});

test('a proposal that does not fit a goal is refused with why', () => {
  const no = (v, re) => { const r = goalFromTool(v); assert.equal(r.ok, false, JSON.stringify(v)); assert.match(r.error, re); };
  no({}, /title/);
  no({ title: 'x'.repeat(121) }, /120/);
  no({ title: 'T', context: 'c'.repeat(4001) }, /4,000/);
  no({ title: 'T', parts: Array.from({ length: 51 }, (_, k) => ({ text: `p${k}` })) }, /50/);
  no({ title: 'T', phases: Array.from({ length: 13 }, (_, k) => ({ title: `p${k}`, parts: [] })) }, /12/);
  no({ title: 'T', phases: [{ title: '', parts: [] }] }, /phase/);
  no({ title: 'T', phases: [{ title: 'x'.repeat(81), parts: [] }] }, /80/);
  no({ title: 'T', parts: [{ text: '' }] }, /part/);
  no({ title: 'T', parts: [{ text: 'x'.repeat(301) }] }, /300/);
  no({ title: 'T', parts: [{ text: 'a', note: 'n'.repeat(1001) }] }, /1,000/);
  no({ title: 'T', phases: [{ title: 'A', parts: [{ text: 'a' }] }], parts: [{ text: 'b' }] }, /phases or parts/);
});

test('proposed parts for a goal: checked the same way', () => {
  assert.deepEqual(partsFromTool([{ text: 'a', note: 'n' }, 'b']), { ok: true, parts: [{ text: 'a', note: 'n' }, { text: 'b', note: '' }] });
  assert.equal(partsFromTool([]).ok, false);
  assert.equal(partsFromTool([{ text: '' }]).ok, false);
  assert.equal(partsFromTool('a').ok, false);
});

test('the registration carries the port, the login and the key; it is current only while all of them match', async () => {
  const { toolboxEntry, toolboxCurrent, keyHash } = await import('../toolbox.mjs');
  const want = { node: '/usr/local/bin/node', script: '/app/glue-tools.mjs', port: 4747 };
  const e = toolboxEntry({ ...want, login: 'default', key: 'k1', electron: false });
  assert.deepEqual(e, { type: 'stdio', command: '/usr/local/bin/node', args: ['/app/glue-tools.mjs'], env: { GLUE_PORT: '4747', GLUE_LOGIN: 'default', GLUE_TOOLS_KEY: 'k1' } });
  assert.equal(toolboxEntry({ ...want, login: 'default', key: 'k1', electron: true }).env.ELECTRON_RUN_AS_NODE, '1', 'the desktop app runs it in its own Node');
  const cfg = (entry) => ({ projects: {}, mcpServers: { 'glue-tools': entry } });
  assert.equal(toolboxCurrent(cfg(e), want, keyHash('k1')), true);
  assert.equal(toolboxCurrent(cfg(e), { ...want, node: '/opt/homebrew/bin/node' }, keyHash('k1')), false, 'another node');
  assert.equal(toolboxCurrent(cfg(e), { ...want, script: '/Applications/Glue.app/glue-tools.mjs' }, keyHash('k1')), false, 'the app moved');
  assert.equal(toolboxCurrent(cfg(e), { ...want, port: 4800 }, keyHash('k1')), false, 'another port');
  assert.equal(toolboxCurrent(cfg(e), want, keyHash('k2')), false, 'a key Glue no longer knows');
  assert.equal(toolboxCurrent(cfg(e), want, undefined), false, 'no key kept');
  assert.equal(toolboxCurrent({}, want, keyHash('k1')), false, 'not registered');
  assert.equal(toolboxCurrent(null, want, keyHash('k1')), false);
});

test('the allow rule is added once, keeping what was there', async () => {
  const { allowToolbox } = await import('../toolbox.mjs');
  const s = { hooks: {}, permissions: { allow: ['Bash(npm test)'], deny: ['Bash(rm *)'] } };
  assert.equal(allowToolbox(s), true);
  assert.deepEqual(s.permissions, { allow: ['Bash(npm test)', 'mcp__glue-tools'], deny: ['Bash(rm *)'] });
  assert.equal(allowToolbox(s), false, 'once');
  const bare = {};
  assert.equal(allowToolbox(bare), true);
  assert.deepEqual(bare, { permissions: { allow: ['mcp__glue-tools'] } });
});
