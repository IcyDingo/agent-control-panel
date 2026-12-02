// Paste a goal: how pasted text becomes one goal, its context and its parts (HomeBoard.pastedGoal), and back
// (pastedText), and when the box hands prose to Claude (looksProse).
// public/home-board.js is a plain script the page loads; here it is imported and read from globalThis. Run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
await import('../public/home-board.js');
const { pastedGoal, pastedText, looksProse } = globalThis.HomeBoard;
const part = (text, note = '') => ({ text, note });

// What was pasted on 2026-12-02, which made a part of every sentence: one goal, really.
const BPA = `Our policies and procedures allow teams flexibility in establishing what the "order" looks like under a BPA. We just need to figure out how to account for this variety in CHAI Finance.
Option 1: Purchase Order. Teams issue POs using the Pos under BPA template (found at the back of the BPA template), NOT the regular PO template. This should be the only option for Pos generated under a BPA.
Option 2: Non-traditional orders, such as:
Emails
Whatsapps

Option 2 gives teams flexibility, especially when the quantity to be ordered may be known but the actual price is not. For example, teams who establish transportation BPAs may need to place an order for a driver/car in Province X from Point A to Point B, and they've agreed to a mileage rate for that Province. But they won't know the actual mileage until after the trip is complete. The email or a screenshot of the Whatsapp is then uploaded as the PO.

If teams place a PO in the above scenario, they'll be making a guess as to the final price. Which means that the invoice from the vendor most likely will not match. Teams would then have to issue a modification to the PO to achieve a clean and matching record.`;

test('under the title, plain lines are context, marked lines parts, indented marked lines a part\'s note', () => {
  assert.deepEqual(pastedGoal('Goal\nWhy we do it.\n- Option 1\n- Option 2\n  - Emails\n  - Whatsapps\nMore context.'), {
    title: 'Goal', notes: 'Why we do it.\nMore context.', items: [part('Option 1'), part('Option 2', 'Emails\nWhatsapps')] });
  // Markers of every kind go; a heading under the title is context, not work.
  assert.deepEqual(pastedGoal('# **Faster pages**:\n- cache images\n    - lazy load\n\nship it\n1. measure\n2) [x] tell the team\n## Later\n* `cdn`'), {
    title: 'Faster pages', notes: 'ship it\nLater', items: [part('cache images', 'lazy load'), part('measure'), part('tell the team'), part('cdn')] });
  assert.deepEqual(pastedGoal('- one\n- two'), { title: 'one', notes: '', items: [part('two')] });
  assert.deepEqual(pastedGoal('Just one line'), { title: 'Just one line', notes: '', items: [] });
});

test('a list without markers still makes a part of each line', () => {
  assert.deepEqual(pastedGoal('\n\n  Launch the beta  \n\twrite the invite email\r\nfix the signup bug\n'), {
    title: 'Launch the beta', notes: '', items: [part('write the invite email'), part('fix the signup bug')] });
  // A long line among them is prose: context, not a part.
  const g = pastedGoal(`Launch\nwrite the email\n${'Some background that goes on and on. '.repeat(5)}`);
  assert.deepEqual(g.items, []);
  assert.match(g.notes, /^write the email\nSome background/);
});

test('no words, no goal', () => {
  assert.equal(pastedGoal(''), null);
  assert.equal(pastedGoal('  \n\n -  \n# \n'), null);
  assert.equal(pastedGoal(null), null);
});

test('cut to what a goal holds', () => {
  const g = pastedGoal(`${'t'.repeat(200)}\n${'c'.repeat(5000)}\n- ${'p'.repeat(400)}\n  - ${'n'.repeat(1200)}`);
  assert.equal(g.title.length, 120);
  assert.ok(g.title.endsWith('…'));
  assert.equal(g.notes.length, 4000);
  assert.ok(g.notes.endsWith('…'));
  assert.equal(g.items[0].text.length, 300);
  assert.equal(g.items[0].note.length, 1000);
  assert.ok(g.items[0].note.endsWith('…'));
  assert.equal(pastedGoal(['goal', ...Array.from({ length: 60 }, (_, i) => `- p${i}`)].join('\n')).items.length, 50);
});

test('pastedText writes a goal back so pastedGoal reads it the same', () => {
  const g = { title: 'BPA orders', notes: 'Teams pick how they order.\nThe price may come later.', items: [part('Option 1: POs'), part('Option 2: other orders', 'Emails\nWhatsapps')] };
  assert.equal(pastedText(g), 'BPA orders\n> Teams pick how they order.\n> The price may come later.\n- Option 1: POs\n- Option 2: other orders\n  - Emails\n  - Whatsapps');
  assert.deepEqual(pastedGoal(pastedText(g)), g);
  // Context written back stays context: a line of it that looks like a list item, or short lines with no parts at all.
  const bullets = { title: 'Spec', notes: '- must ship by Friday\n1. step one', items: [part('Build it')] };
  assert.deepEqual(pastedGoal(pastedText(bullets)), bullets);
  const noParts = { title: 'Just context', notes: 'short one\nshort two', items: [] };
  assert.deepEqual(pastedGoal(pastedText(noParts)), noParts);
  // A quoted line in a paste is context too; the plain list around it is still parts.
  assert.deepEqual(pastedGoal('Goal\n> from the email\nfix it\nship it'), { title: 'Goal', notes: 'from the email', items: [part('fix it'), part('ship it')] });
  assert.deepEqual(pastedGoal(pastedText({ title: 'Alone', notes: '', items: [] })), { title: 'Alone', notes: '', items: [] });
  // Parts as plain strings (an older answer) read as parts with no note.
  assert.equal(pastedText({ title: 'T', items: ['a', 'b'] }), 'T\n- a\n- b');
  assert.equal(pastedText(null), '');
});

test('the box sorts prose by itself once: never again after a sort, until it is emptied', () => {
  const { autoSortDue } = globalThis.HomeBoard;
  assert.equal(autoSortDue(BPA, false), true, 'a fresh paste of prose');
  assert.equal(autoSortDue(BPA, true), false, 'sorted already (by itself, by the button, or it failed): edits are left alone');
  assert.equal(autoSortDue(pastedText({ title: 'T', notes: 'One. Two sentences here.', items: [part('a')] }), true), false, 'Claude\'s answer, edited');
  assert.equal(autoSortDue('Goal\n- a\n- b', false), false, 'a list is never sent');
});

test('prose is told from a list', () => {
  assert.equal(looksProse(BPA), true);
  assert.equal(looksProse('Goal\n- a\n- b'), false);
  assert.equal(looksProse('Launch\nwrite email\nfix bug'), false);
  assert.equal(looksProse('Fix login. It fails on Safari.'), true, 'two sentences on one line');
  assert.equal(looksProse(''), false);
});

test('phase lines start phases; parts before the first go into Start; other headings stay context', () => {
  assert.deepEqual(pastedGoal('Plan\n> why\n## Phase 1: Design\n- a\n  - n\nPhase 2 - Build\n- b\n### Later\n- c'), {
    title: 'Plan', notes: 'why\nLater', phases: ['Design', 'Build'],
    items: [{ text: 'a', note: 'n', phase: 0 }, { text: 'b', note: '', phase: 1 }, { text: 'c', note: '', phase: 1 }] });
  assert.deepEqual(pastedGoal('Plan\n- x\nStage 1: Go\n- y'), {
    title: 'Plan', notes: '', phases: ['Start', 'Go'], items: [{ text: 'x', note: '', phase: 0 }, { text: 'y', note: '', phase: 1 }] });
  assert.deepEqual(pastedGoal('Plan\nStage 2: Ship\n- y\nphase 3 — Tell\n- z').phases, ['Ship', 'Tell'], 'any number, a dash, lower case');
  assert.deepEqual(pastedGoal('Plan\n**Phase 1: Design**\n- a').phases, ['Design'], 'in bold');
  const moon = pastedGoal('Plan\nPhases of the moon\n- a');
  assert.equal(moon.phases, undefined, 'not a phase line');
  assert.equal(moon.notes, 'Phases of the moon');
  // A plain list (no markers) with phase lines still makes a part of each other line, in its phase.
  assert.deepEqual(pastedGoal('Plan\nPhase 1: A\nwrite it\nPhase 2: B\nship it'), {
    title: 'Plan', notes: '', phases: ['A', 'B'], items: [{ text: 'write it', note: '', phase: 0 }, { text: 'ship it', note: '', phase: 1 }] });
});

test('a goal with phases goes back to text and reads the same', () => {
  const g = { title: 'Plan', notes: 'why', phases: ['Design', 'Build'], items: [{ text: 'a', note: 'n', phase: 0 }, { text: 'b', note: '', phase: 1 }] };
  assert.equal(pastedText(g), 'Plan\n> why\n## Phase 1: Design\n- a\n  - n\n## Phase 2: Build\n- b');
  assert.deepEqual(pastedGoal(pastedText(g)), g);
  const empty = { title: 'Plan', notes: '', phases: ['Design', 'Later'], items: [{ text: 'a', note: '', phase: 0 }] };
  assert.deepEqual(pastedGoal(pastedText(empty)), empty, 'a phase with no parts is kept');
});

test('only a numbered or colon phase line starts a phase; "Step" lines in a list of steps stay parts', () => {
  assert.deepEqual(pastedGoal('Fix login\nStep 1. reproduce\nStep 2. fix it'),
    { title: 'Fix login', notes: '', items: [part('Step 1. reproduce'), part('Step 2. fix it')] });
  assert.deepEqual(pastedGoal('Fix login\nStep 1: reproduce\nStep 2: fix it'),
    { title: 'Fix login', notes: '', items: [part('Step 1: reproduce'), part('Step 2: fix it')] });
  const notes = pastedGoal('Ship v2\nPhase-out of v1 is planned for May.\n## Step-by-step notes\n- one\n- two');
  assert.equal(notes.phases, undefined);
  assert.match(notes.notes, /Phase-out of v1 is planned for May\./);
  assert.deepEqual(notes.items.map((x) => x.text), ['one', 'two']);
  const heads = pastedGoal('Ship v2\n## Step 1: Design\n- a\n**Step 2: Build**\n- b');
  assert.deepEqual(heads.phases, ['Design', 'Build'], 'a Step heading or bold line is a phase');
});

test('phase lines with no parts under any of them are parts, not empty phases', () => {
  assert.deepEqual(pastedGoal('Launch\nPhase 1: tell sales\nPhase 2: tell support'),
    { title: 'Launch', notes: '', items: [part('tell sales'), part('tell support')] });
});

test('a paste never makes more phases than a goal holds, Start included', () => {
  const text = ['Big', '- early', ...Array.from({ length: 14 }, (_, k) => `Phase ${k + 1}: P${k + 1}\n- p${k + 1}`)].join('\n');
  const g = pastedGoal(text);
  assert.equal(g.phases.length, 12);
  assert.ok(g.items.every((x) => x.phase >= 0 && x.phase < 12));
});
