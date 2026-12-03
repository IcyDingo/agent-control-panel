// Drafts: goals and parts an agent proposed through Glue's toolbox (glue-tools.mjs), kept per workspace until the owner
// creates or dismisses them on Home. Nothing in here is a goal yet. At most 20 per workspace (the oldest go), each kept
// 7 days. Kept in a 0600 JSON file in Glue's own folder. Node standard library only.

import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const KEEP = 20, DAYS = 7, DAY = 86_400_000;
const blank = () => Object.create(null);

/**
 * @param {object} o `file`: where they are kept; `now`: the clock
 */
export function createDrafts({ file, now = Date.now } = {}) {
  const st = blank(); // workspace id → drafts, oldest first
  const fresh = () => now() - DAYS * DAY;
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const [ws, list] of Object.entries(saved?.ws && typeof saved.ws === 'object' ? saved.ws : {})) {
      if (!Array.isArray(list)) continue;
      const kept = list.filter((d) => d && typeof d === 'object' && /^[0-9a-f]{8}$/.test(d.id ?? '') && Number.isFinite(d.at) && d.at >= fresh());
      if (kept.length) st[ws] = kept.slice(-KEEP);
    }
  } catch {}
  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ v: 1, ws: st }), { mode: 0o600 });
    fs.renameSync(tmp, file);
    fs.chmodSync(file, 0o600);
  }
  const copy = (v) => JSON.parse(JSON.stringify(v));
  return {
    /** A workspace's drafts, oldest first (copies). */
    list: (ws) => copy((st[ws] ?? []).filter((d) => d.at >= fresh())),
    /** Keep a draft: `{ kind: 'goal' | 'parts', from: { folder, name }, goal? , issue?, phase?, parts? }`. */
    add(ws, d) {
      const list = (st[ws] ?? []).filter((x) => x.at >= fresh());
      let id;
      do id = randomBytes(4).toString('hex'); while (list.some((x) => x.id === id));
      list.push({ ...copy(d), id, at: now() });
      st[ws] = list.slice(-KEEP);
      save();
      return { ok: true, id };
    },
    /** Take one off and give it back (to create it), or null. */
    take(ws, id) {
      const list = st[ws] ?? [], at = list.findIndex((x) => x.id === id);
      if (at < 0) return null;
      const [d] = list.splice(at, 1);
      save();
      return d;
    },
    /** A workspace deleted: its drafts go with it. */
    dropWorkspace(ws) {
      if (!st[ws]) return;
      delete st[ws];
      save();
    },
    /** Take one off without making it. */
    drop(ws, id) {
      return this.take(ws, id) ? { ok: true } : { ok: false, error: 'That proposal is gone.' };
    },
  };
}
