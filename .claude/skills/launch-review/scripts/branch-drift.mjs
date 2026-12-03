#!/usr/bin/env node
// Find fixes that never reached the branch customers get. Teams that test on one branch and release from another lose
// fixes between the two: the fix is merged where it is tested, and the next release fails the same way.
//
//   node branch-drift.mjs <repo-dir> --tested origin/test --release origin/main
//        [--since 2026-01-01] [--dir db/migrations]... [--not-released not-released.txt] [--lang en,zh-CN] [--json]
//
// It reads git only: it changes no file and no branch. Fetch first (git fetch --all --prune); it needs the full history.
//
// 1. Fixes. Every fix commit on the tested branch whose change is not on the release branch. A change counts as there when
//    the release branch has a commit with the same patch (git cherry), when every file it touched is now the same on both
//    branches, or when the change can be cleanly taken back out of the release branch (newest change first, on a temporary
//    copy), which is how a squashed merge shows up. Fix commits are recognised by their message, with the same
//    keywords as history-scan.mjs. The list is of leads: a fix whose lines were changed again on the release branch can be on
//    it although it arrived. Read it, then list it in --not-released. Changes made inside a merge commit are not read.
// 2. Folders that must match (--dir, for example the database migrations; can be repeated). A file that differs between the
//    two branches, or exists only on the tested branch, is drift, whatever its commit message says.
//
// --not-released: what is held back on purpose, one per line, with the reason: "<commit or file path> <why>". Lines starting
// with # are comments. A file that exists on both branches and differs can't be listed: make it the same.
//
// Run it when a release is made, with --release naming the commit about to be released. As a check on every pull request
// it would block changes that have nothing to do with the drift.
//
// Exit code: 0 nothing is missing; 1 something is; 2 it could not check (a branch that doesn't exist, a shallow clone, …).
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { keywordSet } from './history-scan.mjs';

const MAX = 256 * 1024 * 1024;
const runGit = (dir, args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', maxBuffer: MAX, stdio: ['ignore', 'pipe', 'pipe'] });

function commitOf(dir, ref, name) {
  try {
    return runGit(dir, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`]).trim();
  } catch {
    throw new Error(`${name}: "${ref}" doesn't exist in this repository. Run git fetch --all --prune and check the name. Nothing was compared.`);
  }
}

// "<commit or file path> <why>" per line. The reason is required: without it nobody can tell a decision from a slip.
export function parseNotReleased(text) {
  const list = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const l = line.trim();
    if (!l || l.startsWith('#')) return;
    const [, what, why] = l.match(/^(\S+)(?:\s+(.+))?$/);
    if (!why) throw new Error(`--not-released, line ${i + 1}: "${what}" has no reason. Write "<commit or file path> <why it is not released>".`);
    list.push({ what, why, used: false });
  });
  return list;
}

// Takes a commit's change back out of the copy of the release branch. True when it came out cleanly, so it was there.
function takeOut(dir, commit, env) {
  const patch = execFileSync('git', ['-C', dir, 'diff-tree', '--root', '--no-commit-id', '-r', '-p', '--binary', '--full-index', '--no-renames',
    '--no-ext-diff', '--no-textconv', '--no-color', '--src-prefix=a/', '--dst-prefix=b/', commit], { maxBuffer: MAX });
  if (!patch.length) return true; // an empty commit has nothing to release
  return spawnSync('git', ['-C', dir, 'apply', '--cached', '--reverse', '--whitespace=nowarn'], { input: patch, env, maxBuffer: MAX }).status === 0;
}

const filesIn = (dir, commit, folder) => new Map(runGit(dir, ['ls-tree', '-r', '-z', '--full-tree', commit, '--', folder])
  .split('\0').filter(Boolean).map((l) => { const [meta, path] = l.split('\t'); return [path, meta.split(' ')[2]]; }));

export function findDrift(repo, { tested, release, since, dirs = [], notReleased = [], languages } = {}) {
  let dir = resolve(repo);
  try {
    dir = runGit(dir, ['rev-parse', '--show-toplevel']).trim() || dir;
  } catch {
    runGit(dir, ['rev-parse', '--git-dir']); // a bare repository has no top level; anything else stops here
  }
  const from = commitOf(dir, tested, '--tested');
  const to = commitOf(dir, release, '--release');
  if (runGit(dir, ['rev-parse', '--is-shallow-repository']).trim() === 'true') {
    throw new Error('This is a shallow clone, so part of the history is missing. Run git fetch --unshallow (in GitHub Actions, check out with fetch-depth: 0). Nothing was compared.');
  }
  const kw = keywordSet(languages);
  const listed = notReleased.map((n) => ({ ...n, used: false }));
  const listedCommit = (hash) => listed.find((n) => /^[0-9a-f]{7,40}$/i.test(n.what) && hash.startsWith(n.what.toLowerCase()));

  // 1. Fix commits whose change is not on the release branch.
  const only = new Set(runGit(dir, ['cherry', to, from]).split('\n').filter((l) => l.startsWith('+ ')).map((l) => l.slice(2).trim()));
  const differing = new Set(runGit(dir, ['diff', '--no-ext-diff', '--no-renames', '--name-only', to, from]).split('\n').map((f) => f.trim()).filter(Boolean));
  const commits = runGit(dir, ['log', '--no-merges', '--topo-order', '--no-renames', '--name-only', '--format=%x1e%H%x1f%cs%x1f%s%x1f%b%x1f', `${to}..${from}`])
    .split('\x1e').filter((x) => x.trim()).map((rec) => {
      const [hash, date, subject, body, files] = rec.split('\x1f');
      const isFix = kw.fix.test(subject) || kw.fix.test((body || '').trim().split('\n')[0]);
      const same = !(files || '').split('\n').some((f) => f.trim() && differing.has(f.trim()));
      return { hash, date, subject, fix: isFix && (!since || date >= since), there: !only.has(hash) || same };
    });
  const fixes = [];
  let left = commits.filter((c) => c.fix && !c.there).length; // older commits than the last of these don't matter
  const tmp = mkdtempSync(join(tmpdir(), 'branch-drift-'));
  try {
    // Git writes what it works out into the temporary folder, not into the project's repository.
    const objects = resolve(dir, runGit(dir, ['rev-parse', '--git-path', 'objects']).trim());
    mkdirSync(join(tmp, 'objects'));
    const env = { ...process.env, GIT_INDEX_FILE: join(tmp, 'index'), GIT_OBJECT_DIRECTORY: join(tmp, 'objects'), GIT_ALTERNATE_OBJECT_DIRECTORIES: objects };
    execFileSync('git', ['-C', dir, 'read-tree', to], { env });
    for (const c of commits) {
      if (!left) break;
      const there = takeOut(dir, c.hash, env);
      if (!c.fix || c.there) continue;
      left--;
      if (there) continue;
      const n = listedCommit(c.hash);
      if (n) n.used = true;
      fixes.push({ commit: c.hash, date: c.date, subject: c.subject, notReleased: n ? n.why : null });
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  // 2. Folders that must be the same on both branches.
  const files = [];
  for (const d of dirs) {
    const a = filesIn(dir, from, d);
    const b = filesIn(dir, to, d);
    if (!a.size && !b.size) throw new Error(`--dir: "${d}" has no files on either branch. Give the path from the top of the repository. Nothing was compared.`);
    for (const [path, blob] of a) {
      if (b.get(path) === blob) continue;
      const n = b.has(path) ? undefined : listed.find((x) => x.what === path);
      if (n) n.used = true;
      files.push({ path, problem: b.has(path) ? 'differs' : 'only on the tested branch', notReleased: n ? n.why : null });
    }
  }

  const missing = fixes.filter((f) => !f.notReleased).length + files.filter((f) => !f.notReleased).length;
  return {
    tested: { ref: tested, commit: from }, release: { ref: release, commit: to }, since: since || null, dirs,
    fixesChecked: commits.filter((c) => c.fix).length, missing, fixes, files,
    unusedEntries: listed.filter((n) => !n.used).map((n) => n.what),
  };
}

export function toText(r) {
  const at = (x) => `${x.ref} (${x.commit.slice(0, 7)})`;
  const lines = [`Tested on ${at(r.tested)}, released from ${at(r.release)}${r.since ? `, commits since ${r.since}` : ''}.`,
    `${r.fixesChecked} fix commits on the tested branch are not on the release branch as the same commit. For ${r.fixes.length} of them, the change was not found there either.`];
  const show = (title, rows) => { if (rows.length) lines.push('', title, ...rows.map((x) => `  ${x}`)); };
  show('Fixes that did not reach the release branch:', r.fixes.filter((f) => !f.notReleased).map((f) => `${f.commit.slice(0, 9)} ${f.date} ${f.subject}`));
  show('Files that must match and do not:', r.files.filter((f) => !f.notReleased).map((f) => `${f.path}: ${f.problem}`));
  show('Held back on purpose:', [...r.fixes.map((f) => [f.commit.slice(0, 9), f]), ...r.files.map((f) => [f.path, f])].filter(([, f]) => f.notReleased).map(([n, f]) => `${n}: ${f.notReleased}`));
  show('Listed as not released, but not missing any more (remove them from the list):', r.unusedEntries);
  lines.push('', r.missing ? `${r.missing} missing. Bring each one to the release branch, or list it with the reason (--not-released).` : 'Nothing is missing.');
  return lines.join('\n');
}

const USAGE = 'Usage: branch-drift.mjs <repo-dir> --tested <branch> --release <branch> [--since YYYY-MM-DD] [--dir path]... [--not-released file] [--lang en,zh-CN] [--json]';

// A mistyped option must not turn into "nothing is missing", so anything unknown is refused.
export function parseArgs(argv) {
  const o = { dirs: [], json: false };
  const names = { '--tested': 'tested', '--release': 'release', '--since': 'since', '--not-released': 'list', '--lang': 'lang', '--dir': 'dir' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (names[a]) {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error(`${a} needs a value.\n${USAGE}`);
      if (a === '--dir') o.dirs.push(v.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, ''));
      else o[names[a]] = v;
    } else if (a.startsWith('--') || o.repo) throw new Error(`Unknown argument: ${a}\n${USAGE}`);
    else o.repo = a;
  }
  if (!o.repo || !o.tested || !o.release) throw new Error(USAGE);
  if (o.since && !/^\d{4}-\d{2}-\d{2}$/.test(o.since)) throw new Error(`--since needs a date like 2026-01-31, got "${o.since}".`);
  return o;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const o = parseArgs(process.argv.slice(2));
    const result = findDrift(o.repo, {
      tested: o.tested, release: o.release, since: o.since, dirs: o.dirs,
      notReleased: o.list ? parseNotReleased(readFileSync(o.list, 'utf8')) : [],
      languages: o.lang ? o.lang.split(',').map((l) => l.trim()).filter(Boolean) : undefined,
    });
    console.log(o.json ? JSON.stringify(result, null, 2) : toText(result));
    process.exitCode = result.missing ? 1 : 0;
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
