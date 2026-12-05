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

/** `git worktree list --porcelain`, as [{ path, branch, locked }]: `locked` is its reason ('' for none given), or null. */
export function parseWorktrees(text) {
  return String(text ?? '').split(/\n\s*\n/).map((block) => {
    const lines = block.split('\n'), p = lines.find((l) => l.startsWith('worktree '))?.slice(9);
    if (!p) return null;
    const b = lines.find((l) => l.startsWith('branch '))?.slice(7) ?? null;
    const lock = lines.find((l) => l === 'locked' || l.startsWith('locked '));
    return { path: p, branch: b ? b.replace(/^refs\/heads\//, '') : null, locked: lock == null ? null : lock.slice(7) };
  }).filter(Boolean);
}

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** Ignored folders and files a build or an install makes again: `git worktree remove` deletes ignored files without
 *  asking, so any other ignored file (a .env.local, notes in an ignored folder, a local database) keeps the worktree. */
const REBUILT = new Set(['node_modules', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', '.turbo', '.cache', '.parcel-cache', '.vite',
  'coverage', '.nyc_output', 'target', '.venv', 'venv', '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.tox', '.gradle',
  '.dart_tool', '.expo', 'DerivedData', 'Pods', '.DS_Store', 'next-env.d.ts']);
const rebuilt = (p) => p.replace(/\/$/, '').split('/').some((seg) => REBUILT.has(seg)) || /\.(pyc|tsbuildinfo)$/.test(p);
/** Whether an ignored file is the same as the main checkout's: a copy (Claude Code copies .env files in), so nothing
 *  is lost with it. A folder never is. */
const sameAsMain = (wtPath, top, p) => {
  if (!top || p.endsWith('/')) return false;
  try {
    const a = fs.statSync(path.join(wtPath, p)), b = fs.statSync(path.join(top, p));
    if (!a.isFile() || !b.isFile() || a.size !== b.size || a.size > 4_000_000) return false;
    return fs.readFileSync(path.join(wtPath, p)).equals(fs.readFileSync(path.join(top, p)));
  } catch { return false; }
};
/** Whether a process is alive (one we may not signal is alive too). */
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** Why a lock keeps a worktree, or null for none or a stale one: Claude Code locks a worktree for its session
 *  ("claude session <name> (pid N …)"); once that process is gone the lock is left over. Any other lock is someone's
 *  "keep this". */
function lockWhy(reason) {
  if (reason == null) return null;
  const m = reason.match(/^claude session .*\(pid (\d+)\b/);
  if (!m) return reason ? `locked: ${reason}` : 'locked';
  return alive(Number(m[1])) ? 'a Claude session holds it' : null;
}
/** A path as the file system names it (git reports /private/var where a caller may say /var). */
export const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
/** Whether a path is one of the repository's agent worktrees: a folder right under <top>/.claude/worktrees. */
export const isAgentWorktree = (top, p) => {
  const base = path.join(real(top), '.claude', 'worktrees'), r = real(p);
  return path.dirname(r) === base && !r.slice(base.length + 1).startsWith('.');
};

/**
 * Whether one worktree can go: { go, why }. `inUse(path)` (its real path) names who is in it (or null);
 * `merged(branch)` is when its pull request was merged (ms), or null: a squash merge leaves its commits on no remote, so
 * those count as saved when the merge came after its last commit.
 */
export async function checkWorktree({ git, wt, inUse, merged, top = null, now = Date.now(), freshMs = FRESH_MS }) {
  const who = inUse(wt.path);
  if (who) return { go: false, why: `${who} is in it` };
  const held = lockWhy(wt.locked);
  if (held) return { go: false, why: held };
  let made = 0;
  try { made = fs.statSync(wt.path).mtimeMs; } catch { return { go: false, why: 'its folder is gone (git prunes it)' }; }
  if (now - made < freshMs) return { go: false, why: 'made in the last 15 minutes' };
  const st = await git(wt.path, ['status', '--porcelain', '--ignored']);
  if (st.code !== 0) return { go: false, why: 'git could not read it' };
  const lines = st.stdout.split('\n').filter(Boolean), changed = lines.filter((l) => !l.startsWith('!! ')).length;
  if (changed) return { go: false, why: plural(changed, 'changed file') };
  const kept = lines.filter((l) => l.startsWith('!! ')).map((l) => l.slice(3).replace(/^"|"$/g, '')).filter((p) => !rebuilt(p) && !sameAsMain(wt.path, top, p));
  if (kept.length) return { go: false, why: `${plural(kept.length, 'ignored file')} git would delete (${kept.slice(0, 2).join(', ')}${kept.length > 2 ? ', …' : ''})` };
  const ahead = await git(wt.path, ['rev-list', '--count', 'HEAD', '--not', '--remotes']);
  const n = Number(ahead.stdout.trim());
  if (ahead.code !== 0 || !Number.isInteger(n)) return { go: false, why: 'git could not read it' };
  if (n === 0) return { go: true, why: '' };
  const at = wt.branch ? merged(wt.branch) : null;
  if (Number.isFinite(at)) {
    const last = Number((await git(wt.path, ['log', '-1', '--format=%ct', 'HEAD'])).stdout.trim()) * 1000;
    if (Number.isFinite(last) && last > 0 && last <= at) return { go: true, why: '' };
  }
  return { go: false, why: `${plural(n, 'commit')} not pushed` };
}

/** The repository's agent worktrees but the main checkout, each with { path, branch, locked, go, why }. */
export async function unusedWorktrees({ git, top, inUse, merged, now = Date.now(), freshMs = FRESH_MS }) {
  const r = await git(top, ['worktree', 'list', '--porcelain']);
  if (r.code !== 0) return [];
  const list = parseWorktrees(r.stdout).filter((w) => isAgentWorktree(top, w.path)).map((w) => ({ ...w, path: real(w.path) }));
  const out = [];
  for (const wt of list) out.push({ ...wt, ...(await checkWorktree({ git, wt, inUse, merged, top: real(top), now, freshMs })) });
  return out;
}

/** Remove one agent worktree, checked again first: unlocked when locked, then `git worktree remove` (never --force). */
export async function removeWorktree({ git, top, path: p, inUse, merged, now = Date.now(), freshMs = FRESH_MS }) {
  if (!isAgentWorktree(top, p)) return { ok: false, error: 'That is not an agent worktree of this repository.' };
  const r = await git(top, ['worktree', 'list', '--porcelain']);
  const found = parseWorktrees(r.stdout).find((w) => real(w.path) === real(p)), wt = found && { ...found, path: real(found.path) };
  if (!wt) return { ok: false, error: 'That is not an agent worktree of this repository.' };
  const c = await checkWorktree({ git, wt, inUse, merged, top: real(top), now, freshMs });
  if (!c.go) return { ok: false, error: `kept: ${c.why}` };
  if (wt.locked != null) await git(top, ['worktree', 'unlock', wt.path]); // only a stale Claude session lock gets here
  const rm = await git(top, ['worktree', 'remove', wt.path]);
  if (rm.code !== 0) return { ok: false, error: `git did not remove it: ${(rm.stderr || rm.stdout).trim().split('\n')[0].slice(0, 200)}` };
  return { ok: true };
}
