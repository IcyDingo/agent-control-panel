// The worktrees agents leave behind: Claude Code makes one per background agent under <repo>/.claude/worktrees, and
// removes it only when its agent is removed from the board. This decides which of them can go without losing anything,
// and removes those. Never forced: a worktree with changes, or with commits on no remote and no merged pull request,
// stays and says why; one an agent is in, or one made in the last few minutes, is left alone. Only worktrees under
// .claude/worktrees are ever touched, never the owner's own.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** How recently made a worktree is left alone: its agent may be starting in it. */
export const FRESH_MS = 15 * 60_000;

/** `git` as `(cwd, args) => Promise<{ code, stdout, stderr }>`, never rejecting. */
export function gitRunner({ env, bin = 'git', timeout = 30_000 }) {
  return (cwd, args) => new Promise((resolve) => {
    execFile(bin, args, { cwd, env, timeout, maxBuffer: 16_000_000 }, (err, stdout, stderr) =>
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') }));
  });
}

/** `git worktree list --porcelain`, as [{ path, branch, locked }]. */
export function parseWorktrees(text) {
  return String(text ?? '').split(/\n\s*\n/).map((block) => {
    const lines = block.split('\n'), p = lines.find((l) => l.startsWith('worktree '))?.slice(9);
    if (!p) return null;
    const b = lines.find((l) => l.startsWith('branch '))?.slice(7) ?? null;
    return { path: p, branch: b ? b.replace(/^refs\/heads\//, '') : null, locked: lines.some((l) => l === 'locked' || l.startsWith('locked ')) };
  }).filter(Boolean);
}

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** A path as the file system names it (git reports /private/var where a caller may say /var). */
export const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
/** Whether a path is one of the repository's agent worktrees: a folder right under <top>/.claude/worktrees. */
export const isAgentWorktree = (top, p) => {
  const base = path.join(real(top), '.claude', 'worktrees'), r = real(p);
  return path.dirname(r) === base && !r.slice(base.length + 1).startsWith('.');
};

/**
 * Whether one worktree can go: { go, why }. `inUse(path)` (its real path) names who is in it (or null); `merged(branch)` says whether
 * its pull request was merged (a squash merge leaves its commits on no remote).
 */
export async function checkWorktree({ git, wt, inUse, merged, now = Date.now(), freshMs = FRESH_MS }) {
  const who = inUse(wt.path);
  if (who) return { go: false, why: `${who} is in it` };
  let made = 0;
  try { made = fs.statSync(wt.path).mtimeMs; } catch { return { go: false, why: 'its folder is gone (git prunes it)' }; }
  if (now - made < freshMs) return { go: false, why: 'made in the last 15 minutes' };
  const st = await git(wt.path, ['status', '--porcelain']);
  if (st.code !== 0) return { go: false, why: 'git could not read it' };
  const changed = st.stdout.split('\n').filter(Boolean).length;
  if (changed) return { go: false, why: plural(changed, 'changed file') };
  const ahead = await git(wt.path, ['rev-list', '--count', 'HEAD', '--not', '--remotes']);
  const n = Number(ahead.stdout.trim());
  if (ahead.code !== 0 || !Number.isInteger(n)) return { go: false, why: 'git could not read it' };
  if (n === 0) return { go: true, why: '' };
  if (wt.branch && merged(wt.branch)) return { go: true, why: '' };
  return { go: false, why: `${plural(n, 'commit')} not pushed` };
}

/** The repository's agent worktrees but the main checkout, each with { path, branch, locked, go, why }. */
export async function unusedWorktrees({ git, top, inUse, merged, now = Date.now(), freshMs = FRESH_MS }) {
  const r = await git(top, ['worktree', 'list', '--porcelain']);
  if (r.code !== 0) return [];
  const list = parseWorktrees(r.stdout).filter((w) => isAgentWorktree(top, w.path)).map((w) => ({ ...w, path: real(w.path) }));
  const out = [];
  for (const wt of list) out.push({ ...wt, ...(await checkWorktree({ git, wt, inUse, merged, now, freshMs })) });
  return out;
}

/** Remove one agent worktree, checked again first: unlocked when locked, then `git worktree remove` (never --force). */
export async function removeWorktree({ git, top, path: p, inUse, merged, now = Date.now(), freshMs = FRESH_MS }) {
  if (!isAgentWorktree(top, p)) return { ok: false, error: 'That is not an agent worktree of this repository.' };
  const r = await git(top, ['worktree', 'list', '--porcelain']);
  const found = parseWorktrees(r.stdout).find((w) => real(w.path) === real(p)), wt = found && { ...found, path: real(found.path) };
  if (!wt) return { ok: false, error: 'That is not an agent worktree of this repository.' };
  const c = await checkWorktree({ git, wt, inUse, merged, now, freshMs });
  if (!c.go) return { ok: false, error: `kept: ${c.why}` };
  if (wt.locked) await git(top, ['worktree', 'unlock', wt.path]);
  const rm = await git(top, ['worktree', 'remove', wt.path]);
  if (rm.code !== 0) return { ok: false, error: `git did not remove it: ${(rm.stderr || rm.stdout).trim().split('\n')[0].slice(0, 200)}` };
  return { ok: true };
}
