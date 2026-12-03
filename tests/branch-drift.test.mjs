import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseNotReleased } from '../.claude/skills/launch-review/scripts/branch-drift.mjs';

const SCRIPT = '.claude/skills/launch-review/scripts/branch-drift.mjs';
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

// A repository with two long-lived branches: changes are tested on "test" and released from "main".
function twoBranches(body) {
  const dir = mkdtempSync(join(tmpdir(), 'branch-drift-test-'));
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const commit = (file, content, message) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), content);
    git('add', '-A');
    git('commit', '-q', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  try {
    git('init', '-q');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    git('config', 'core.autocrlf', 'false');
    commit('app.js', 'one\ntwo\nthree\nfour\nfive\n', 'Add app');
    commit('db/migrations/001.sql', 'create table a (id int);\n', 'Add first migration');
    git('branch', '-M', 'main');
    git('checkout', '-q', '-b', 'test');
    const drift = (...extra) => {
      const p = run(dir, '--tested', 'test', '--release', 'main', '--json', ...extra);
      return { code: p.status, err: p.stderr, ...(p.stdout ? JSON.parse(p.stdout) : {}) };
    };
    body({ dir, git, commit, drift });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a fix on the tested branch only is listed and fails the run; after it is released the list is empty', () => {
  twoBranches(({ dir, git, commit, drift }) => {
    commit('page.js', 'new page\n', 'Add a page');
    const fix = commit('app.js', 'one\ntwo\nTHREE\nfour\nfive\n', 'Fix double charge on retry');

    let r = drift();
    assert.equal(r.code, 1);
    assert.deepEqual(r.fixes.map((f) => f.commit), [fix], 'the fix, and not the new page');
    const text = run(dir, '--tested', 'test', '--release', 'main');
    assert.equal(text.status, 1);
    assert.match(text.stdout, /did not reach the release branch:\n {2}[0-9a-f]{9} \d{4}-\d\d-\d\d Fix double charge on retry/);

    git('checkout', '-q', 'main');
    commit('other.js', 'x\n', 'Something else on main');
    git('cherry-pick', fix);
    r = drift();
    assert.equal(r.code, 0);
    assert.deepEqual(r.fixes, []);
    assert.equal(r.missing, 0);
  });
});

test('a fix released by a squashed merge counts as released', () => {
  twoBranches(({ git, commit, drift }) => {
    commit('app.js', 'one\ntwo\nTHREE\nfour\nfive\n', 'Fix rounding');
    commit('app.js', 'one\ntwo\nTHREE\nfour\nFIVE\n', 'Fix crash on empty basket');
    assert.equal(drift().fixes.length, 2);
    git('checkout', '-q', 'main');
    git('merge', '-q', '--squash', 'test');
    git('commit', '-q', '-m', 'Release 1.2');
    const r = drift();
    assert.equal(r.fixesChecked, 2, 'no commit on main matches them one to one');
    assert.deepEqual([r.code, r.fixes], [0, []]);
  });
});

test('a fix whose files are the same on both branches is not asked for, however it got there', () => {
  twoBranches(({ git, commit, drift }) => {
    commit('app.js', 'one\ntwo\nTHREE\nfour\nfive\n', 'Fix rounding');
    commit('app.js', 'one\ntwo\n3\nfour\nfive\n', 'Use digits');
    git('checkout', '-q', 'main');
    commit('app.js', 'one\ntwo\n3\nfour\nfive\nsix\n', 'Rewrite by hand');
    commit('app.js', 'one\ntwo\n3\nfour\nfive\n', 'Drop the last line');
    assert.deepEqual(drift().fixes, []);
  });
});

test('a fix taken back on the tested branch is not asked for', () => {
  twoBranches(({ git, commit, drift }) => {
    const fix = commit('app.js', 'one\ntwo\nTHREE\nfour\nfive\n', 'Fix rounding');
    const kept = commit('db/migrations/001.sql', 'create table a (id bigint);\n', 'Fix id overflow');
    git('revert', '--no-edit', fix);
    assert.deepEqual(drift().fixes.map((f) => f.commit), [kept]);
  });
});

test('a fix that only removes code, or removes a file, is not mistaken for released', () => {
  twoBranches(({ git, commit, drift }) => {
    commit('app.js', 'one\ntwo\nthree\nfour\n', 'Fix: drop the debug line at the end');
    git('rm', '-q', 'db/migrations/001.sql');
    git('commit', '-q', '-m', 'Fix broken migration by removing it');
    assert.equal(drift().fixes.length, 2);
  });
});

test('a fix listed with its reason is accepted; one without a reason is refused; a stale entry is reported', () => {
  twoBranches(({ dir, commit, drift }) => {
    const fix = commit('app.js', 'one\ntwo\nTHREE\nfour\nfive\n', 'Fix the beta checkout');
    const list = join(dir, 'not-released.txt');
    writeFileSync(list, `# held back\n${fix.slice(0, 9)} The beta checkout isn't launched yet\nabcdef1234 Released last week\n`);
    let r = drift('--not-released', list);
    assert.equal(r.code, 0);
    assert.equal(r.fixes[0].notReleased, "The beta checkout isn't launched yet");
    assert.deepEqual(r.unusedEntries, ['abcdef1234']);

    writeFileSync(list, `${fix.slice(0, 9)}\n`);
    r = drift('--not-released', list);
    assert.equal(r.code, 2);
    assert.match(r.err, /has no reason/);
    assert.equal(drift('--not-released', join(dir, 'no-such-file.txt')).code, 2);
  });
  assert.throws(() => parseNotReleased('abc1234   '), /line 1/);
});

test('folders that must match: a changed or new file is drift whatever the commit message says', () => {
  twoBranches(({ dir, git, commit, drift }) => {
    commit('db/migrations/001.sql', 'create table a (id bigint);\n', 'Update schema');
    commit('db/migrations/002.sql', 'create table b (id int);\n', 'Add orders table');
    assert.equal(drift().code, 0, 'neither message says it is a fix');

    let r = drift('--dir', 'db/migrations');
    assert.equal(r.code, 1);
    assert.deepEqual(r.files.map((f) => [f.path, f.problem]), [['db/migrations/001.sql', 'differs'], ['db/migrations/002.sql', 'only on the tested branch']]);

    const list = join(dir, 'not-released.txt');
    writeFileSync(list, 'db/migrations/001.sql Want to skip this\ndb/migrations/002.sql Goes out with orders in March\n');
    r = drift('--dir', 'db/migrations/', '--not-released', list);
    assert.equal(r.missing, 1, 'a new file can be held back; a file that differs on both branches cannot');
    assert.equal(r.files.find((f) => !f.notReleased).path, 'db/migrations/001.sql');

    git('checkout', '-q', 'main');
    git('checkout', 'test', '--', 'db/migrations');
    git('commit', '-q', '-m', 'Release migrations');
    assert.equal(drift('--dir', 'db/migrations').code, 0);
  });
});

test('--since leaves out older fixes', () => {
  twoBranches(({ commit, drift }) => {
    commit('app.js', 'one\ntwo\nTHREE\nfour\nfive\n', 'Fix rounding');
    assert.equal(drift('--since', '2000-01-01').fixes.length, 1);
    assert.equal(drift('--since', '2999-01-01').fixesChecked, 0);
    assert.equal(drift('--since', 'last month').code, 2);
  });
});

test('what could not be compared exits with 2, never "nothing is missing"', () => {
  twoBranches(({ dir, git, commit }) => {
    commit('app.js', 'one\ntwo\nTHREE\nfour\nfive\n', 'Fix rounding');
    const refused = (pattern, ...args) => {
      const p = run(...args);
      assert.equal(p.status, 2, args.join(' '));
      assert.match(p.stderr, pattern);
      assert.equal(p.stdout, '');
    };
    refused(/--release: "origin\/main" doesn't exist/, dir, '--tested', 'test', '--release', 'origin/main');
    refused(/--tested: "staging" doesn't exist/, dir, '--tested', 'staging', '--release', 'main');
    refused(/no files on either branch/, dir, '--tested', 'test', '--release', 'main', '--dir', 'database');
    refused(/Usage/, dir, '--tested', 'test');
    refused(/Unknown argument: --dirs/, dir, '--tested', 'test', '--release', 'main', '--dirs', 'db');

    const shallow = join(dir, 'shallow');
    git('clone', '-q', '--depth', '1', '--no-single-branch', pathToFileURL(dir).href, shallow);
    refused(/shallow clone/, shallow, '--tested', 'origin/test', '--release', 'origin/main');
  });
});

test('it changes nothing in the repository', () => {
  twoBranches(({ dir, git, commit, drift }) => {
    commit('app.js', 'one\ntwo\nTHREE\nfour\nfive\n', 'Fix rounding');
    commit('page.js', 'new page\n', 'Add a page');
    git('checkout', '-q', 'main');
    commit('page.js', 'new page\nand more\n', 'Add a page, differently');
    commit('app.js', 'one\ntwo\nthree\nfour\nFIVE\n', 'Change the end');
    writeFileSync(join(dir, 'app.js'), 'work in progress\n');
    git('add', 'app.js');
    const state = () => [git('status', '--porcelain'), git('for-each-ref'), git('count-objects', '-v'), git('diff', '--cached'), readFileSync(join(dir, 'app.js'), 'utf8')];
    const before = state();
    assert.equal(drift().code, 1);
    assert.deepEqual(state(), before);
  });
});
