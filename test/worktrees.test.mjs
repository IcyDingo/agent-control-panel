// Which of a repository's agent worktrees (under .claude/worktrees) can go without losing anything, on real git
// repositories in a throwaway folder: a pushed one goes (also when locked); one with changes, or with commits on no
// remote and no merged PR, stays and says why; one an agent is in, or one just made, is left alone. Run with `npm test`.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseWorktrees, unusedWorktrees, removeWorktree, gitRunner } from '../worktrees.mjs';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'acp-wt-'));
after(() => fs.rmSync(home, { recursive: true, force: true }));
const sh = (cwd, ...args) => execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', '-c', 'init.defaultBranch=main', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const origin = path.join(home, 'origin.git'), repo = path.join(home, 'shop');
sh(home, 'init', '--bare', origin);
sh(home, 'clone', origin, repo);
fs.writeFileSync(path.join(repo, 'a.txt'), 'a\n');
sh(repo, 'add', '.'); sh(repo, 'commit', '-m', 'first'); sh(repo, 'push', '-u', 'origin', 'main');
const wtDir = path.join(repo, '.claude', 'worktrees');
const make = (name, { commit = false, push = false, dirty = false, lock = null, ignored = null } = {}) => {
  const p = path.join(wtDir, name);
  sh(repo, 'worktree', 'add', '-b', `worktree-${name}`, p);
  if (commit) { fs.writeFileSync(path.join(p, `${name}.txt`), name); sh(p, 'add', '.'); sh(p, 'commit', '-m', name); }
  if (push) sh(p, 'push', '-u', 'origin', `worktree-${name}`);
  if (dirty) fs.writeFileSync(path.join(p, 'wip.txt'), 'wip');
  if (lock) sh(repo, 'worktree', 'lock', '--reason', lock, p);
  if (ignored) fs.writeFileSync(path.join(p, ignored.file), ignored.text);
  fs.mkdirSync(path.join(p, 'node_modules'), { recursive: true }); // ignored files never keep one
  fs.writeFileSync(path.join(p, 'node_modules', 'x.js'), 'x');
  return p;
};
fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules\n.env.local\n');
sh(repo, 'add', '.'); sh(repo, 'commit', '-m', 'ignore'); sh(repo, 'push');
fs.writeFileSync(path.join(repo, '.env.local'), 'KEY=main');
const pushed = make('pushed', { commit: true, push: true }), clean = make('clean'), dirty = make('dirty', { dirty: true }),
  unpushed = make('unpushed', { commit: true }), merged = make('merged', { commit: true }), reused = make('reused', { commit: true }),
  // Claude Code locks a worktree for its session: a lock whose process is gone is stale; a live one, or anyone else's, keeps it.
  locked = make('locked', { commit: true, push: true, lock: 'claude session wild-swing (pid 999999 start Fri Dec  5 10:00:00 2026)' }),
  held = make('held', { commit: true, push: true, lock: `claude session busy-one (pid ${process.pid} start Fri Dec  5 10:00:00 2026)` }),
  mine = make('mine', { commit: true, push: true, lock: 'keep this' }),
  secret = make('secret', { commit: true, push: true, ignored: { file: '.env.local', text: 'its own' } }),
  copied = make('copied', { commit: true, push: true, ignored: { file: '.env.local', text: 'KEY=main' } }), // as Claude Code copies it in
  busy = make('busy', { commit: true, push: true }), fresh = make('fresh');
const old = new Date(Date.now() - 3600_000);
for (const p of [pushed, clean, dirty, unpushed, merged, reused, locked, held, mine, secret, copied, busy]) fs.utimesSync(p, old, old);
// "merged" was merged after its last commit; "reused" has an old merged pull request under its name, then new commits.
const mergedAt = { 'worktree-merged': Date.now() + 60_000, 'worktree-reused': Date.now() - 86_400_000 };
const outside = path.join(home, 'elsewhere');
sh(repo, 'worktree', 'add', '-b', 'mine', outside); // the owner's own worktree, outside .claude/worktrees: never Glue's to touch

test('a porcelain worktree list is read: path, branch, lock', () => {
  const list = parseWorktrees('worktree /r\nHEAD abc\nbranch refs/heads/main\n\nworktree /r/.claude/worktrees/x\nHEAD def\nbranch refs/heads/worktree-x\nlocked claude agent\n\nworktree /r/.claude/worktrees/y\nHEAD 123\ndetached\n');
  assert.deepEqual(list, [{ path: '/r', branch: 'main', locked: null }, { path: '/r/.claude/worktrees/x', branch: 'worktree-x', locked: 'claude agent' }, { path: '/r/.claude/worktrees/y', branch: null, locked: null }]);
});

test('each agent worktree no agent is in says whether it can go, and why not', async () => {
  const git = gitRunner({ env: process.env });
  const list = await unusedWorktrees({ git, top: repo, inUse: (p) => (p === fs.realpathSync(busy) ? 'cart-agent' : null), merged: (b) => mergedAt[b] ?? null });
  const by = Object.fromEntries(list.map((w) => [path.basename(w.path), w]));
  assert.deepEqual(Object.keys(by).sort(), ['busy', 'clean', 'copied', 'dirty', 'fresh', 'held', 'locked', 'merged', 'mine', 'pushed', 'reused', 'secret', 'unpushed'], 'only those under .claude/worktrees');
  assert.equal(by.pushed.go, true, 'ignored node_modules never keeps one');
  assert.equal(by.clean.go, true, 'nothing of its own');
  assert.equal(by.locked.go, true, 'a Claude session lock whose process is gone is stale');
  assert.deepEqual([by.held.go, by.held.why], [false, 'a Claude session holds it']);
  assert.deepEqual([by.mine.go, by.mine.why], [false, 'locked: keep this']);
  assert.deepEqual([by.secret.go, by.secret.why], [false, '1 ignored file git would delete (.env.local)']);
  assert.equal(by.copied.go, true, 'an ignored file the same as the main checkout\'s is a copy');
  assert.equal(by.merged.go, true, 'its PR was merged after its last commit');
  assert.deepEqual([by.reused.go, by.reused.why], [false, '1 commit not pushed'], 'a merged PR older than its commits does not count');
  assert.deepEqual([by.dirty.go, by.dirty.why], [false, '1 changed file']);
  assert.deepEqual([by.unpushed.go, by.unpushed.why], [false, '1 commit not pushed']);
  assert.deepEqual([by.busy.go, by.busy.why], [false, 'cart-agent is in it']);
  assert.deepEqual([by.fresh.go, by.fresh.why], [false, 'made in the last 15 minutes']);
  assert.equal(by.pushed.branch, 'worktree-pushed');
});

test('removing one checks it again first, and never forces', async () => {
  const git = gitRunner({ env: process.env });
  assert.equal((await removeWorktree({ git, top: repo, path: pushed, inUse: () => null, merged: () => false })).ok, true);
  assert.equal(fs.existsSync(pushed), false);
  assert.equal((await removeWorktree({ git, top: repo, path: locked, inUse: () => null, merged: () => false })).ok, true, 'a stale lock: unlocked, then removed');
  assert.equal(fs.existsSync(locked), false);
  assert.equal((await removeWorktree({ git, top: repo, path: held, inUse: () => null, merged: () => false })).ok, false);
  assert.equal((await removeWorktree({ git, top: repo, path: secret, inUse: () => null, merged: () => false })).ok, false);
  assert.ok(fs.existsSync(path.join(secret, '.env.local')));
  const d = await removeWorktree({ git, top: repo, path: dirty, inUse: () => null, merged: () => false });
  assert.deepEqual([d.ok, d.error], [false, 'kept: 1 changed file']);
  assert.ok(fs.existsSync(dirty));
  const b = await removeWorktree({ git, top: repo, path: busy, inUse: () => 'cart-agent', merged: () => false });
  assert.equal(b.ok, false);
  assert.match((await removeWorktree({ git, top: repo, path: outside, inUse: () => null, merged: () => false })).error, /not an agent worktree/);
  assert.ok(fs.existsSync(outside));
  assert.match((await removeWorktree({ git, top: repo, path: path.join(wtDir, '..', '..', 'a.txt'), inUse: () => null, merged: () => false })).error, /not an agent worktree/);
});
