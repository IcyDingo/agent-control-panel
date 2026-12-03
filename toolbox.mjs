// Glue's toolbox: the MCP server (glue-tools.mjs) Glue registers in every connected Claude login, so any Claude Code
// session can propose a goal or parts, and read the goals of its workspace. This file holds what the panel needs to
// check a proposal and to register the toolbox; the routes are server.mjs's. Node standard library only.

import { createHash } from 'node:crypto';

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

// ---------------------------------------------------------------- registering the toolbox in a Claude login

/** The MCP server's name in a login's config, and the rule that lets its tools run without asking each time (none of
 *  them changes anything until the owner clicks on Home). */
export const TOOLBOX_NAME = 'glue-tools', TOOLBOX_ALLOW = 'mcp__glue-tools';
export const keyHash = (key) => createHash('sha256').update(String(key ?? '')).digest('hex');
/** What `claude mcp add-json --scope user glue-tools` is given: this node, the script, the login's id, and the path of
 *  the login's toolbox file (0600, in Glue's folder), which holds the panel's port and the login's key. Neither is in
 *  the registration: never on a command line or in `.claude.json`, and a new key or port reaches sessions already
 *  running, since glue-tools reads the file at every call. */
export function toolboxEntry({ node, script, file, login, electron }) {
  return { type: 'stdio', command: node, args: [script],
           env: { GLUE_TOOLS_FILE: String(file), GLUE_LOGIN: String(login), ...(electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}) } };
}
/** Whether a login's config (`.claude.json`) already starts this toolbox: the same node, script and toolbox file.
 *  Anything else (an upgrade moved node or the app, another data folder, a registration that carried its key) registers
 *  again. */
export function toolboxCurrent(claudeJson, { node, script, file }) {
  const e = claudeJson?.mcpServers?.[TOOLBOX_NAME];
  return Boolean(e && e.command === node && Array.isArray(e.args) && e.args[0] === script && e.env?.GLUE_TOOLS_FILE === String(file)
    && e.env?.GLUE_TOOLS_KEY === undefined);
}
/** Register `entry` in place of what is there. `claude mcp add-json` refuses a name already taken, so the old one is
 *  removed first, and put back (`old`, as `.claude.json` had it) when the new one can't be added: a working toolbox is
 *  never lost to a failed upgrade. `run(args)` runs claude with the login's config and gives `{ ok, error }`. */
export async function registerToolbox({ run, entry, old }) {
  await run(['mcp', 'remove', '--scope', 'user', TOOLBOX_NAME]); // none is fine
  const r = await run(['mcp', 'add-json', '--scope', 'user', TOOLBOX_NAME, JSON.stringify(entry)]);
  if (!r.ok && old && typeof old === 'object') await run(['mcp', 'add-json', '--scope', 'user', TOOLBOX_NAME, JSON.stringify(old)]);
  return r;
}
/** Add the toolbox's allow rule to a login's settings once. True when it changed them. */
export function allowToolbox(settings) {
  const p = settings.permissions && typeof settings.permissions === 'object' && !Array.isArray(settings.permissions) ? settings.permissions : (settings.permissions = {});
  const allow = Array.isArray(p.allow) ? p.allow : (p.allow = []);
  if (allow.includes(TOOLBOX_ALLOW)) return false;
  allow.push(TOOLBOX_ALLOW);
  return true;
}
