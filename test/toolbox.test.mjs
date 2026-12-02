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
