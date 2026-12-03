// Issues: the owner's list of work, kept per workspace, that agents pick up. An issue is a one-line title with items
// under it; it may have a space (one it made, or one it was linked to), the folder its agents start in, and the launch
// choices its first pick-up made. An item is one line, to do, being worked on (by the agent a launch started), or done
// (a merged pull request from one of its agent's branches, or the owner's tick). An issue may have phases, in order:
// every item is in one, and only the current phase (the first with an item not done) hands out work. Kept in a 0600
// JSON file in Glue's own folder. Node standard library only.

import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const TITLE_MAX = 120, TEXT_MAX = 300, NOTES_MAX = 4000, NOTE_MAX = 1000, FILES_MAX = 20, PHASE_MAX = 80, PHASES_MAX = 12;
/** A file's name as kept: its last part only (never a path), without control characters, 120 characters at most. */
export const fileName = (v) => String(v ?? '').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120);
const filesIn = (v) => (Array.isArray(v) ? v : []).filter((f) => f && ID.test(f.id ?? '') && fileName(f.name) && Number.isFinite(f.size))
  .slice(0, FILES_MAX).map((f) => ({ id: f.id, name: fileName(f.name), size: Math.max(0, Math.floor(f.size)), at: Number.isFinite(f.at) ? f.at : 0 }));
/** Notes: lines kept, each line's end and the whole trimmed, blank runs of lines made one. */
const notesOf = (v) => String(v ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
const CHOICES = ['agentKind', 'login', 'model', 'effort', 'mode'];
const blank = () => Object.create(null);
const newId = () => randomBytes(4).toString('hex');
/** One line: newlines and runs of space become one space, trimmed. */
const line = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const ID = /^[0-9a-f]{8}$/;
const str = (v, max) => (typeof v === 'string' && v.length <= max ? v : null);
const no = (error) => ({ ok: false, error });
const OK = { ok: true };

/** What a saved launch choice set keeps: the five a pick-up uses, strings only. */
function choicesIn(c) {
  if (!c || typeof c !== 'object') return null;
  const out = {};
  for (const k of CHOICES) if (typeof c[k] === 'string' && c[k].length <= 80) out[k] = c[k];
  return Object.keys(out).length ? out : null;
}
/** A goal's run (running a goal: Glue starts its parts): off unless turned on, 1–4 agents at once, merging off. */
const RUN_OFF = { on: false, at: 2, merge: false, paused: null, orch: true };
const atIn = (v) => Math.min(4, Math.max(1, Number.isInteger(v) ? v : 2));
function runIn(r) {
  if (!r || typeof r !== 'object') return { ...RUN_OFF };
  return { on: r.on === true, at: atIn(r.at), merge: r.merge === true, paused: r.on === true ? str(r.paused, 300) ?? null : null,
    orch: r.orch === undefined ? r.on !== true : r.orch !== false }; // a run kept from before orchestrators keeps Glue's own loop
}
/** A part's recap: Claude's read of its PR at one head, and whether the owner was told of that PR. */
function recapIn(r) {
  if (!r || typeof r !== 'object' || !Number.isInteger(r.pr) || !str(r.sha, 64) || !str(r.text, 2000)) return null;
  return { pr: r.pr, sha: r.sha, text: r.text, hold: r.hold === true, why: str(r.why, 400) ?? '', at: Number.isFinite(r.at) ? r.at : 0, told: r.told === true };
}
function itemIn(x) {
  if (!x || typeof x !== 'object' || !ID.test(x.id ?? '') || !str(x.text, TEXT_MAX)) return null;
  const state = ['todo', 'working', 'done'].includes(x.state) ? x.state : 'todo';
  return { id: x.id, text: x.text, state, sessionId: str(x.sessionId, 64), launchId: str(x.launchId, 64),
           branches: Array.isArray(x.branches) ? [...new Set(x.branches.filter((b) => str(b, 250)))] : [],
           doneBy: state === 'done' && ['merge', 'tick'].includes(x.doneBy) ? x.doneBy : null,
           pr: state === 'done' && Number.isInteger(x.pr) ? x.pr : null, doneAt: state === 'done' && Number.isFinite(x.doneAt) ? x.doneAt : 0, at: Number.isFinite(x.at) ? x.at : 0, startedAt: Number.isFinite(x.startedAt) ? x.startedAt : 0, note: str(x.note, NOTE_MAX) ?? '', files: filesIn(x.files), phase: ID.test(x.phase ?? '') ? x.phase : null, recap: recapIn(x.recap) };
}
function issueIn(x) {
  if (!x || typeof x !== 'object' || !ID.test(x.id ?? '') || !str(x.title, TITLE_MAX)) return null;
  const items = (Array.isArray(x.items) ? x.items : []).map(itemIn).filter(Boolean);
  const phases = (Array.isArray(x.phases) ? x.phases : []).filter((p) => p && ID.test(p.id ?? '') && str(p.title, PHASE_MAX))
    .map((p) => ({ id: p.id, title: p.title })).filter((p, k, a) => a.findIndex((q) => q.id === p.id) === k).slice(0, PHASES_MAX);
  // Every item is in one of its phases (the first, when it names none of them), or in none when it has none.
  for (const it of items) it.phase = !phases.length ? null : phases.some((p) => p.id === it.phase) ? it.phase : phases[0].id;
  return { id: x.id, title: x.title, phases, space: str(x.space, 64), owns: x.owns === true && Boolean(str(x.space, 64)),
           folder: typeof x.folder === 'string' && path.isAbsolute(x.folder) ? x.folder : null, choices: choicesIn(x.choices),
           notes: str(x.notes, NOTES_MAX) ?? '', files: filesIn(x.files), items: items.filter((it, i) => items.findIndex((y) => y.id === it.id) === i), run: runIn(x.run) };
}
const copy = (v) => JSON.parse(JSON.stringify(v));
/** The phase that hands out work: the first with an item not done (one with no items never holds a goal up). Null when
 *  the issue has no phases, or every item is done. */
export function phaseNow(issue) {
  for (const p of issue?.phases ?? []) if ((issue.items ?? []).some((it) => it.phase === p.id && it.state !== 'done')) return p.id;
  return null;
}

/**
 * @param {object} o `file`: where the list is kept; `now`: the clock
 */
export function createIssues({ file, now = Date.now } = {}) {
  const st = blank(); // workspace id → issues, in order
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const [ws, list] of Object.entries(saved?.ws && typeof saved.ws === 'object' ? saved.ws : {})) {
      if (!Array.isArray(list)) continue;
      const got = list.map(issueIn).filter(Boolean);
      st[ws] = got.filter((x, i) => got.findIndex((y) => y.id === x.id) === i);
    }
  } catch {}
  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmpFile = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify({ v: 1, ws: st }), { mode: 0o600 });
    fs.renameSync(tmpFile, file);
    fs.chmodSync(file, 0o600);
  }
  const issuesOf = (ws) => (st[ws] ??= []);
  const find = (ws, id) => (st[ws] ?? []).find((x) => x.id === id) ?? null;
  const findItem = (ws, issue, item) => { const i = find(ws, issue); return i ? { i, it: i.items.find((y) => y.id === item) ?? null } : { i: null, it: null }; };
  const fresh = (list) => { let id; do id = newId(); while (list.some((x) => x.id === id)); return id; };
  const titleOf = (v) => { const t = line(v); return !t ? no('A goal needs a title.') : t.length > TITLE_MAX ? no(`A title is at most ${TITLE_MAX} characters.`) : { ok: true, t }; };
  const textOf = (v) => { const t = line(v); return !t ? no('A part needs some text.') : t.length > TEXT_MAX ? no(`A part is at most ${TEXT_MAX} characters.`) : { ok: true, t }; };
  /** A part from pasted or sorted text: a string, or `{ text, note }`. */
  const partOf = (v) => {
    const p = textOf(typeof v === 'string' ? v : v?.text);
    if (!p.ok) return p;
    const note = typeof v === 'string' ? '' : notesOf(v?.note);
    return note.length > NOTE_MAX ? no(`A note is at most ${NOTE_MAX.toLocaleString('en')} characters.`) : { ok: true, t: p.t, note };
  };
  const newItem = (items, text, note = '', files = [], phase = null) => ({ id: fresh(items), text, state: 'todo', sessionId: null, launchId: null, branches: [], doneBy: null, pr: null, doneAt: 0, at: now(), note, files, phase, recap: null });
  const phaseTitleOf = (v) => { const t = line(v); return !t ? no('A phase needs a title.') : t.length > PHASE_MAX ? no(`A phase title is at most ${PHASE_MAX} characters.`) : { ok: true, t }; };
  const NOPHASE = no('That phase is gone.');
  const NOISSUE = no('That goal is gone.'), NOITEM = no('That part is gone.');

  return {
    /** A workspace's issues, in order (copies). */
    list: (ws) => copy(st[ws] ?? []),
    create(ws, title) {
      const t = titleOf(title);
      if (!t.ok) return t;
      const list = issuesOf(ws), id = fresh(list);
      list.push({ id, title: t.t, phases: [], space: null, owns: false, folder: null, choices: null, notes: '', files: [], items: [], run: { ...RUN_OFF } });
      save();
      return { ok: true, id };
    },
    /** Several goals with their parts at once (pasted text): all checked first, then made in order with one save, so
     *  one that does not fit makes none. `[{ title, notes?, phases?: [title], items: [text | { text, note, phase? }],
     *  folder? }]`, at most 30 goals and 50 parts each: a part's `phase` is an index into `phases` (the first when it
     *  names none), and `folder` (absolute) is where its agents start. */
    createMany(ws, goals) {
      if (!Array.isArray(goals) || !goals.length) return no('There are no goals to make.');
      if (goals.length > 30) return no('At most 30 goals at once.');
      const want = [];
      for (const g of goals) {
        const t = titleOf(g?.title);
        if (!t.ok) return t;
        const items = Array.isArray(g?.items) ? g.items : [];
        if (items.length > 50) return no('A goal takes at most 50 parts at once.');
        const notes = notesOf(g?.notes);
        if (notes.length > NOTES_MAX) return no(`Notes are at most ${NOTES_MAX.toLocaleString('en')} characters.`);
        const titles = Array.isArray(g?.phases) ? g.phases : [];
        if (titles.length > PHASES_MAX) return no(`A goal has at most ${PHASES_MAX} phases.`);
        const phases = [];
        for (const v of titles) { const pt = phaseTitleOf(v); if (!pt.ok) return pt; phases.push(pt.t); }
        if (g?.folder != null && !(typeof g.folder === 'string' && path.isAbsolute(g.folder))) return no('A folder is an absolute path.');
        const parts = [];
        for (const x of items) {
          const p = partOf(x);
          if (!p.ok) return p;
          const k = Number.isInteger(x?.phase) && x.phase >= 0 && x.phase < phases.length ? x.phase : 0;
          parts.push({ ...p, phase: phases.length ? k : null });
        }
        want.push({ title: t.t, notes, parts, phases, folder: g?.folder ?? null });
      }
      const list = issuesOf(ws), ids = [];
      for (const g of want) {
        const id = fresh(list), items = [], phases = [];
        for (const t of g.phases) phases.push({ id: fresh(phases), title: t });
        for (const p of g.parts) items.push(newItem(items, p.t, p.note, [], p.phase == null ? null : phases[p.phase].id));
        list.push({ id, title: g.title, phases, space: null, owns: false, folder: g.folder, choices: null, notes: g.notes, files: [], items, run: { ...RUN_OFF } });
        ids.push(id);
      }
      save();
      return { ok: true, ids };
    },
    /** Tidy a goal's parts: `items` (each `{ text, note, from: [item ids] }`) replace its to-do parts, where the first of
     *  them was, and `notes` is added to its notes. Every to-do part is in exactly one `from`, and only to-do parts are:
     *  working and done parts never change. A merged part takes the files of the parts it came from. With `phase`, only
     *  that phase's to-do parts are tidied, and the new parts are in it. */
    tidy(ws, id, { notes, items, phase } = {}) {
      const i = find(ws, id);
      if (!i) return NOISSUE;
      if (phase != null && !i.phases.some((p) => p.id === phase)) return NOPHASE;
      const inScope = (y) => y.state === 'todo' && (phase == null || y.phase === phase);
      const todo = i.items.filter(inScope), byId = new Map(todo.map((y) => [y.id, y]));
      if (!Array.isArray(items) || !items.length) return no('Tidying left no parts.');
      if (items.length > 50) return no('A goal takes at most 50 parts at once.');
      const add = notesOf(notes), joined = add ? (i.notes ? `${i.notes}\n\n${add}` : add) : i.notes;
      if (joined.length > NOTES_MAX) return no(`Notes are at most ${NOTES_MAX.toLocaleString('en')} characters.`);
      const seen = new Set(), made = [];
      for (const x of items) {
        const p = partOf(x);
        if (!p.ok) return p;
        const from = Array.isArray(x?.from) ? x.from.map(String) : [];
        if (!from.length) return no('Each tidied part must come from parts that are to do.');
        for (const f of from) {
          if (!byId.has(f)) return no('A tidied part names a part that is not to do any more. Tidy again.');
          if (seen.has(f)) return no('A part was tidied into two parts.');
          seen.add(f);
        }
        // Every file of the parts it comes from goes with it: more than a part may keep would lose some.
        if (new Set(from.flatMap((f) => byId.get(f).files.map((g) => g.id))).size > FILES_MAX)
          return no(`Those parts have more than ${FILES_MAX} files together. Take some off first, then tidy again.`);
        made.push({ ...p, from });
      }
      const left = todo.find((y) => !seen.has(y.id));
      if (left) return no(`Tidying left out "${left.text.slice(0, 60)}".`);
      const out = [];
      let placed = false;
      for (const y of i.items) {
        if (!inScope(y)) { out.push(y); continue; }
        if (placed) continue;
        placed = true;
        for (const p of made) {
          const files = [];
          for (const f of p.from.flatMap((x) => byId.get(x).files)) if (files.length < FILES_MAX && !files.some((g) => g.id === f.id)) files.push(f);
          out.push(newItem([...i.items, ...out], p.t, p.note, files, phase ?? byId.get(p.from[0]).phase));
        }
      }
      i.items = out;
      i.notes = joined;
      save();
      return OK;
    },
    rename(ws, id, title) {
      const i = find(ws, id), t = titleOf(title);
      if (!i) return NOISSUE;
      if (!t.ok) return t;
      i.title = t.t; save(); return OK;
    },
    remove(ws, id) {
      const list = st[ws] ?? [], at = list.findIndex((x) => x.id === id);
      if (at < 0) return NOISSUE;
      list.splice(at, 1); save(); return OK;
    },
    /** A new part: in the phase named, else the current one, else the last (when every phase is done). */
    addItem(ws, issue, text, { note = '', phase } = {}) {
      const i = find(ws, issue), t = textOf(text);
      if (!i) return NOISSUE;
      if (!t.ok) return t;
      const n = notesOf(note);
      if (n.length > NOTE_MAX) return no(`A note is at most ${NOTE_MAX.toLocaleString('en')} characters.`);
      if (phase != null && !i.phases.some((p) => p.id === phase)) return NOPHASE;
      const at = !i.phases.length ? null : phase ?? phaseNow(i) ?? i.phases.at(-1).id;
      const it = newItem(i.items, t.t, n, [], at);
      i.items.push(it);
      save();
      return { ok: true, id: it.id };
    },
    /** A phase at the end. The first phase of a goal without any takes every part it has. */
    addPhase(ws, issue, title) {
      const i = find(ws, issue), t = phaseTitleOf(title);
      if (!i) return NOISSUE;
      if (!t.ok) return t;
      if (i.phases.length >= PHASES_MAX) return no(`A goal has at most ${PHASES_MAX} phases.`);
      const id = fresh(i.phases);
      if (!i.phases.length) for (const it of i.items) it.phase = id;
      i.phases.push({ id, title: t.t });
      save();
      return { ok: true, id };
    },
    renamePhase(ws, issue, phase, title) {
      const i = find(ws, issue), p = i?.phases.find((x) => x.id === phase), t = phaseTitleOf(title);
      if (!i) return NOISSUE;
      if (!p) return NOPHASE;
      if (!t.ok) return t;
      p.title = t.t; save(); return OK;
    },
    /** Take a phase off: only an empty one, or the only one (the goal is then without phases again). */
    removePhase(ws, issue, phase) {
      const i = find(ws, issue), at = i ? i.phases.findIndex((x) => x.id === phase) : -1;
      if (!i) return NOISSUE;
      if (at < 0) return NOPHASE;
      if (i.phases.length > 1 && i.items.some((it) => it.phase === phase)) return no('Move its parts to another phase first.');
      i.phases.splice(at, 1);
      if (!i.phases.length) for (const it of i.items) it.phase = null;
      save();
      return OK;
    },
    setItemPhase(ws, issue, item, phase) {
      const { i, it } = findItem(ws, issue, item);
      if (!i) return NOISSUE;
      if (!it) return NOITEM;
      if (!i.phases.some((p) => p.id === phase)) return NOPHASE;
      it.phase = phase; save(); return OK;
    },
    editItem(ws, issue, item, text) {
      const { i, it } = findItem(ws, issue, item), t = textOf(text);
      if (!i) return NOISSUE;
      if (!it) return NOITEM;
      if (!t.ok) return t;
      it.text = t.t; save(); return OK;
    },
    removeItem(ws, issue, item) {
      const i = find(ws, issue);
      if (!i) return NOISSUE;
      const at = i.items.findIndex((y) => y.id === item);
      if (at < 0) return NOITEM;
      i.items.splice(at, 1); save(); return OK;
    },
    /** Move an item before another of its issue (or to the end), or an issue before another (or to the end). */
    move(ws, { issue, item, before } = {}) {
      const list = st[ws] ?? [];
      const arr = item == null ? list : find(ws, issue)?.items;
      if (!arr) return NOISSUE;
      const id = item == null ? issue : item, from = arr.findIndex((x) => x.id === id);
      if (from < 0) return item == null ? NOISSUE : NOITEM;
      if (before != null && !arr.some((x) => x.id === before)) return no('There is nothing to put it before.');
      if (before === id) return OK;
      const [x] = arr.splice(from, 1);
      const to = before == null ? arr.length : arr.findIndex((y) => y.id === before);
      arr.splice(to, 0, x);
      save();
      return OK;
    },
    /** Done by the owner's tick, or back to to do. */
    tick(ws, issue, item, on) {
      const { i, it } = findItem(ws, issue, item);
      if (!i) return NOISSUE;
      if (!it) return NOITEM;
      if (on) Object.assign(it, { state: 'done', doneBy: 'tick', pr: null, doneAt: now() });
      else Object.assign(it, { state: 'todo', doneBy: null, pr: null, doneAt: 0, sessionId: null, launchId: null, branches: [] });
      save();
      return OK;
    },
    /** Back to to do, its agent left as it is. */
    back(ws, issue, item) {
      const { i, it } = findItem(ws, issue, item);
      if (!i) return NOISSUE;
      if (!it) return NOITEM;
      Object.assign(it, { state: 'todo', doneBy: null, pr: null, doneAt: 0, sessionId: null, launchId: null, branches: [] });
      save();
      return OK;
    },
    /** Its space, and whether the issue made it. */
    setSpace(ws, issue, space, owns) {
      const i = find(ws, issue);
      if (!i) return NOISSUE;
      i.space = str(space, 64); i.owns = Boolean(owns && i.space); save(); return OK;
    },
    /** A space went: every issue of it is unlinked. */
    unlinkSpace(ws, space) {
      let changed = false;
      for (const i of st[ws] ?? []) if (i.space === space) { i.space = null; i.owns = false; changed = true; }
      if (changed) save();
      return OK;
    },
    /** The folder its agents start in, and the launch choices a pick-up uses. */
    setLaunch(ws, issue, { folder, choices } = {}) {
      const i = find(ws, issue);
      if (!i) return NOISSUE;
      if (folder !== undefined && !(typeof folder === 'string' && path.isAbsolute(folder))) return no('A folder is an absolute path.');
      if (folder !== undefined) i.folder = folder;
      if (choices !== undefined) i.choices = choicesIn(choices);
      save();
      return OK;
    },
    /** Run the goal or not, and how: `on`, `at` (1–4 at once), `merge` (Glue merges green PRs). Turning it on resumes
     *  a paused run. */
    setRun(ws, issue, { on, at, merge, orch } = {}) {
      const i = find(ws, issue);
      if (!i) return NOISSUE;
      const r = i.run ?? { ...RUN_OFF };
      if (on !== undefined) { r.on = on === true; r.paused = null; }
      if (at !== undefined) r.at = atIn(Number(at));
      if (merge !== undefined) r.merge = merge === true;
      if (orch !== undefined) r.orch = orch !== false;
      i.run = r;
      save();
      return OK;
    },
    /** A run that can't start its next part waits, with why, until it is turned on again. */
    pauseRun(ws, issue, why) {
      const i = find(ws, issue);
      if (!i) return NOISSUE;
      if (!i.run?.on) return OK;
      i.run.paused = String(why ?? '').slice(0, 300) || 'paused';
      save();
      return OK;
    },
    /** Every part done: the run is over. */
    endRun(ws, issue) {
      const i = find(ws, issue);
      if (!i) return NOISSUE;
      i.run = { ...(i.run ?? RUN_OFF), on: false, paused: null };
      save();
      return OK;
    },
    /** Claude's recap of a part's PR at a head. Told stays while it is the same PR. */
    setRecap(ws, issue, item, r) {
      const { i, it } = findItem(ws, issue, item);
      if (!i) return NOISSUE;
      if (!it) return NOITEM;
      const v = recapIn({ ...r, at: now(), told: it.recap?.pr === r?.pr && it.recap?.told === true });
      if (!v) return no('That recap is not one a part keeps.');
      it.recap = v;
      save();
      return OK;
    },
    /** The owner was told its PR is ready. */
    markTold(ws, issue, item) {
      const { it } = findItem(ws, issue, item);
      if (!it?.recap) return NOITEM;
      it.recap.told = true;
      save();
      return OK;
    },
    /** A launch started an agent on it. */
    startItem(ws, issue, item, launchId) {
      const { i, it } = findItem(ws, issue, item);
      if (!i) return NOISSUE;
      if (!it) return NOITEM;
      Object.assign(it, { state: 'working', launchId: str(String(launchId ?? ''), 64) || null, sessionId: null, branches: [], doneBy: null, pr: null, startedAt: now(), recap: null });
      save();
      return OK;
    },
    /** The session a launch turned out to be: the item it was for, once, or null. */
    claimItem(ws, launchId, sessionId) {
      for (const i of st[ws] ?? []) for (const it of i.items) {
        if (it.state === 'working' && it.launchId === launchId && !it.sessionId) { it.sessionId = String(sessionId); save(); return { ws, issue: i.id, item: it.id }; }
      }
      return null;
    },
    /** A branch its agent was seen on: kept once. */
    addBranch(ws, issue, item, branch) {
      const { it } = findItem(ws, issue, item);
      if (!it || !str(branch, 250) || it.branches.includes(branch)) return;
      it.branches.push(branch); save();
    },
    /** Done by a merged pull request. */
    done(ws, issue, item, pr) {
      const { i, it } = findItem(ws, issue, item);
      if (!i) return NOISSUE;
      if (!it) return NOITEM;
      Object.assign(it, { state: 'done', doneBy: 'merge', pr: Number.isInteger(pr) ? pr : null, doneAt: now() });
      save();
      return OK;
    },
    /** An issue's notes: the context every pick-up from it is given. Empty clears them. */
    setNotes(ws, issue, text) {
      const i = find(ws, issue), t = notesOf(text);
      if (!i) return NOISSUE;
      if (t.length > NOTES_MAX) return no(`Notes are at most ${NOTES_MAX.toLocaleString('en')} characters.`);
      i.notes = t; save(); return OK;
    },
    /** An item's own note, given with it when it is picked up. Empty clears it. */
    setItemNote(ws, issue, item, text) {
      const { i, it } = findItem(ws, issue, item), t = notesOf(text);
      if (!i) return NOISSUE;
      if (!it) return NOITEM;
      if (t.length > NOTE_MAX) return no(`A note is at most ${NOTE_MAX.toLocaleString('en')} characters.`);
      it.note = t; save(); return OK;
    },
    /** A file attached to an issue (`item` null) or to one of its items: its name and size; the bytes are the server's
     *  to keep. Returns its id. */
    addFile(ws, issue, item, { name, size } = {}) {
      const i = find(ws, issue), it = item == null ? null : i?.items.find((y) => y.id === item), n = fileName(name);
      if (!i) return NOISSUE;
      if (item != null && !it) return NOITEM;
      if (!n) return no('A file needs a name.');
      const list = (it ?? i).files;
      if (list.length >= FILES_MAX) return no(`At most ${FILES_MAX} files each.`);
      const id = fresh(list);
      list.push({ id, name: n, size: Number.isFinite(size) ? Math.max(0, Math.floor(size)) : 0, at: now() });
      save();
      return { ok: true, id, name: n };
    },
    /** Take a file off; returns it, so its bytes can go too. */
    removeFile(ws, issue, item, file) {
      const i = find(ws, issue), it = item == null ? null : i?.items.find((y) => y.id === item);
      if (!i) return NOISSUE;
      if (item != null && !it) return NOITEM;
      const list = (it ?? i).files, at = list.findIndex((f) => f.id === file);
      if (at < 0) return no('That file is gone.');
      const [f] = list.splice(at, 1);
      save();
      return { ok: true, file: f };
    },
    /** A workspace that goes takes its issues with it, so a new one by the same id never sees them. */
    dropWorkspace(ws) {
      if (!(ws in st)) return OK;
      delete st[ws]; save(); return OK;
    },
    /** Every item not done that an agent was started on, across workspaces: for linking, branches and merges. */
    openItems() {
      const out = [];
      for (const [ws, list] of Object.entries(st)) for (const i of list) for (const it of i.items) {
        if (it.state === 'working') out.push({ ws, issue: i.id, item: it.id, sessionId: it.sessionId, launchId: it.launchId, branches: [...it.branches], folder: i.folder, startedAt: it.startedAt ?? 0 });
      }
      return out;
    },
  };
}
