// Glue's toolbox: the MCP server (glue-tools.mjs) Glue registers in every connected Claude login, so any Claude Code
// session can propose a goal or parts, and read the goals of its workspace. This file holds what the panel needs to
// check a proposal and to register the toolbox; the routes are server.mjs's. Node standard library only.

const TITLE_MAX = 120, TEXT_MAX = 300, NOTE_MAX = 1000, NOTES_MAX = 4000, PARTS_MAX = 50, PHASES_MAX = 12, PHASE_MAX = 80;
const no = (error) => ({ ok: false, error });
const line = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const notes = (v) => String(v ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
const n = (x) => x.toLocaleString('en');

/** One part as an agent gives it: a string, or `{ text, note? }`. */
function partOf(v) {
  const text = line(typeof v === 'string' ? v : v?.text), note = typeof v === 'string' ? '' : notes(v?.note);
  if (!text) return no('A part needs some text.');
  if (text.length > TEXT_MAX) return no(`A part is at most ${TEXT_MAX} characters.`);
  if (note.length > NOTE_MAX) return no(`A part's note is at most ${n(NOTE_MAX)} characters.`);
  return { ok: true, part: { text, note } };
}

/** Parts proposed for a goal that exists: `[{ text, note? }]`, 1 to 50. */
export function partsFromTool(list) {
  if (!Array.isArray(list) || !list.length) return no('Give at least one part.');
  if (list.length > PARTS_MAX) return no(`At most ${PARTS_MAX} parts at once.`);
  const parts = [];
  for (const v of list) { const p = partOf(v); if (!p.ok) return p; parts.push(p.part); }
  return { ok: true, parts };
}

/**
 * A goal as an agent proposes it, `{ title, context?, phases?: [{ title, parts }], parts? }`, as the shape a goal is
 * made from (issues.createMany, the paste box): `{ title, notes, phases?: [title], items: [{ text, note, phase? }] }`.
 */
export function goalFromTool(v) {
  const title = line(v?.title);
  if (!title) return no('A goal needs a title.');
  if (title.length > TITLE_MAX) return no(`A goal's title is at most ${TITLE_MAX} characters.`);
  const ctx = notes(v?.context);
  if (ctx.length > NOTES_MAX) return no(`The context is at most ${n(NOTES_MAX)} characters.`);
  const phases = Array.isArray(v?.phases) ? v.phases : [], loose = Array.isArray(v?.parts) ? v.parts : [];
  if (phases.length && loose.length) return no('Give phases or parts, not both: with phases, every part is in one.');
  if (phases.length > PHASES_MAX) return no(`A goal has at most ${PHASES_MAX} phases.`);
  const titles = [], items = [];
  for (const [k, ph] of phases.entries()) {
    const t = line(ph?.title);
    if (!t) return no('Each phase needs a title.');
    if (t.length > PHASE_MAX) return no(`A phase title is at most ${PHASE_MAX} characters.`);
    titles.push(t);
    for (const x of Array.isArray(ph?.parts) ? ph.parts : []) { const p = partOf(x); if (!p.ok) return p; items.push({ ...p.part, phase: k }); }
  }
  for (const x of loose) { const p = partOf(x); if (!p.ok) return p; items.push(p.part); }
  if (items.length > PARTS_MAX) return no(`A goal has at most ${PARTS_MAX} parts.`);
  return { ok: true, goal: { title, notes: ctx, ...(titles.length ? { phases: titles } : {}), items } };
}
