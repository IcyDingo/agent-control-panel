// drafts: goals and parts an agent proposed through Glue's toolbox, kept per workspace until the owner creates or
// dismisses them on Home. Run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDrafts } from '../drafts.mjs';

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'glue-drafts-')), 'drafts.json');
const goal = (title) => ({ kind: 'goal', from: { folder: '/code/shop', name: 'shop' }, goal: { title, notes: '', items: [{ text: 'a', note: '' }] } });
const DAY = 86_400_000;

test('drafts are kept per workspace, newest last, at most 20 (the oldest go)', () => {
  const file = tmp(), d = createDrafts({ file });
  const first = d.add('w', goal('G0'));
  assert.equal(first.ok, true);
  assert.match(first.id, /^[0-9a-f]{8}$/);
  for (let k = 1; k < 22; k++) d.add('w', goal(`G${k}`));
  assert.equal(d.list('w').length, 20);
  assert.equal(d.list('w')[0].goal.title, 'G2');
  assert.deepEqual(d.list('other'), []);
  assert.equal(typeof d.list('w')[0].at, 'number');
});

test('take removes and returns one; drop removes; both refuse another workspace\'s', () => {
  const d = createDrafts({ file: tmp() });
  const { id } = d.add('w', goal('G'));
  assert.equal(d.take('x', id), null);
  assert.equal(d.take('w', id).goal.title, 'G');
  assert.equal(d.take('w', id), null, 'once');
  const two = d.add('w', goal('H')).id;
  assert.equal(d.drop('x', two).ok, false);
  assert.equal(d.drop('w', two).ok, true);
  assert.deepEqual(d.list('w'), []);
});

test('drafts survive a reload, and go after 7 days', () => {
  let t = 1_000 * DAY;
  const file = tmp(), d = createDrafts({ file, now: () => t });
  d.add('w', goal('Old'));
  t += 3 * DAY;
  d.add('w', goal('New'));
  assert.deepEqual(createDrafts({ file, now: () => t }).list('w').map((x) => x.goal.title), ['Old', 'New']);
  t += 5 * DAY;
  assert.deepEqual(createDrafts({ file, now: () => t }).list('w').map((x) => x.goal.title), ['New'], 'Old is 8 days old');
  assert.equal((fs.statSync(file).mode & 0o777).toString(8), '600');
  fs.writeFileSync(file, 'not json');
  assert.deepEqual(createDrafts({ file }).list('w'), [], 'a broken file is an empty list');
});

test('a deleted workspace\'s drafts go with it, and stay gone after a restart', () => {
  const file = tmp();
  const d = createDrafts({ file });
  d.add('w1', goal('a')); d.add('w2', goal('b'));
  d.dropWorkspace('w1');
  assert.deepEqual(d.list('w1'), []);
  assert.equal(d.list('w2').length, 1);
  assert.deepEqual(createDrafts({ file }).list('w1'), []);
});
