import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classify, readCommits, analyse, toMarkdown, FIX, CLASS_NAMES, LANGUAGES, keywordSet } from '../.claude/skills/launch-review/scripts/history-scan.mjs';

test('classify: keywords map to problem classes', () => {
  assert.deepEqual(classify('Fix crash on malformed JSON body'), ['input']);
  assert.ok(classify('Fix double charge when payment provider times out').includes('concurrency'));
  assert.ok(classify('Fix double charge when payment provider times out').includes('external'));
  assert.ok(classify('fix: SALE_STARTS_AT ignored after restart; config read at startup').includes('config'));
  assert.deepEqual(classify('Tidy wording'), ['other']);
});

test('fix detection', () => {
  assert.ok(FIX.test('Fix oversell under load'));
  assert.ok(FIX.test('fix(api): handle null body'));
  assert.ok(FIX.test('Revert "Add caching"'));
  assert.ok(!FIX.test('Add checkout page'));
  assert.ok(!FIX.test('Prefix the log lines'));
});

test('readCommits and analyse on a small repository', () => {
  const dir = mkdtempSync(join(tmpdir(), 'history-scan-'));
  try {
    const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
    git('init', '-q');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    const commit = (file, content, message) => {
      writeFileSync(join(dir, file), content);
      git('add', file);
      git('commit', '-q', '-m', message);
    };
    commit('server.js', '1', 'Add checkout');
    commit('server.js', '2', 'Fix crash on malformed request path');
    commit('server.js', '3', 'Fix double charge on payment timeout\n\nCo-Authored-By: Claude <noreply@anthropic.com>');
    commit('page.js', '1', 'Fix sign-in form not hiding (CSS)');
    commit('page.js', '2', 'Revert "Fix sign-in form not hiding (CSS)"');

    const commits = readCommits(dir);
    assert.equal(commits.length, 5);
    assert.deepEqual(commits[0].files, ['page.js']);

    const issues = [
      { number: 7, title: 'Checkout crashes on empty address', labels: [{ name: 'bug' }], state: 'CLOSED', createdAt: '2026-01-02T00:00:00Z' },
      { number: 8, title: 'Add dark mode', labels: ['enhancement'], state: 'OPEN' },
    ];
    const r = analyse(commits, issues);
    assert.equal(r.totals.commits, 5);
    assert.equal(r.totals.fixes, 4);
    assert.equal(r.totals.reverts, 1);
    assert.equal(r.totals.aiAssisted, 1);
    assert.equal(r.totals.bugIssues, 1);
    const input = r.classes.find((c) => c.key === 'input');
    assert.equal(input.count, 2, 'one commit and one issue');
    assert.ok(input.recurring);
    assert.equal(r.hotspots[0].file, 'server.js');
    assert.equal(r.hotspots[0].fixes, 2);
    assert.ok(r.repeated.some((h) => h.file === 'server.js'));
    const md = toMarkdown(r, { repo: dir });
    assert.match(md, /Bad input and crashes: 2 \(recurring\)/);
    assert.match(md, /leads, not conclusions/);
    assert.equal(r.thin, false);
    assert.equal(analyse(commits.slice(-1), []).thin, true, 'one commit is too little history');
    assert.match(toMarkdown(analyse(commits.slice(-1), []), { repo: dir }), /Too little history to learn from/);

    // Tickets labelled security, performance or ui are defects too; "page" or "button" alone doesn't make a display problem.
    const tickets = [
      { number: 1, title: 'Double charge again during pilot', body: 'She clicked once and refreshed the page.', labels: [{ name: 'payments' }], state: 'OPEN' },
      { number: 2, title: "Order page shows another customer's address", labels: [{ name: 'security' }], state: 'OPEN' },
      { number: 3, title: 'Sign-in box doesn\'t go away on my phone', labels: [{ name: 'ui' }], state: 'OPEN' },
      { number: 4, title: 'Product page takes more than 5 seconds', labels: [{ name: 'performance' }], state: 'OPEN' },
      { number: 5, title: 'Add gift wrapping', labels: [{ name: 'feature request' }], state: 'OPEN' },
    ];
    const t = analyse([], tickets);
    assert.equal(t.totals.bugIssues, 4);
    const inClass = (key) => (t.classes.find((c) => c.key === key)?.issues || []).map((i) => i.ref);
    assert.ok(inClass('concurrency').includes('#1'));
    assert.ok(!inClass('ui').includes('#1'), 'a double charge is not a display problem');
    assert.ok(inClass('ui').includes('#3'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const zh = JSON.parse(readFileSync(new URL('./fixtures/history/zh-CN-commits.json', import.meta.url), 'utf8')).commits;

test('keyword files: every language covers every class, and every non-English term says what it means', () => {
  assert.ok(LANGUAGES.some((l) => l.language === 'en') && LANGUAGES.some((l) => l.language === 'zh-CN'));
  for (const l of LANGUAGES) {
    assert.ok(l.name, `${l.language}: name`);
    for (const { key } of CLASS_NAMES) assert.ok(Object.keys(l.classes[key] || {}).length, `${l.language}: terms for ${key}`);
    for (const key of Object.keys(l.classes)) assert.ok(CLASS_NAMES.some((c) => c.key === key), `${l.language}: unknown class ${key}`);
    if (l.language !== 'en') {
      for (const list of [l.fix, l.revert, l.defectWords, l.defectLabels, l.requestLabels, ...Object.values(l.classes)]) {
        assert.ok(!Array.isArray(list), `${l.language}: terms are given with their meaning in English`);
        for (const [term, meaning] of Object.entries(list || {})) assert.ok(meaning.trim(), `${l.language}: "${term}" has no meaning`);
      }
    }
  }
  assert.throws(() => keywordSet(['xx']), /No keyword file for xx/);
});

test('Chinese commit messages are found and classified (#7)', () => {
  for (const c of zh) {
    const isFix = FIX.test(c.subject);
    assert.equal(isFix, c.classes !== null, `fix or not: ${c.subject} (${c.means})`);
    if (c.classes) assert.deepEqual(classify(c.subject), c.classes, `classes: ${c.subject} (${c.means})`);
  }
  // English-only keywords miss them: what the issue reported.
  const en = keywordSet(['en']);
  assert.ok(!en.fix.test('修复：迁移脚本在生产库启动失败'));
  assert.deepEqual(classify('fix(order): 并发下单导致库存超卖', en.classes), ['other']);
});

test('a Chinese-language repository end to end, and the warning when keywords miss', () => {
  const dir = mkdtempSync(join(tmpdir(), 'history-scan-zh-'));
  try {
    const git = (...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
    git('init', '-q');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    zh.forEach((c, n) => {
      writeFileSync(join(dir, 'app.js'), String(n));
      git('add', 'app.js');
      git('commit', '-q', '-m', c.subject);
    });
    const commits = readCommits(dir);
    const expectedFixes = zh.filter((c) => c.classes).length;

    const all = analyse(commits, []);
    assert.equal(all.totals.fixes, expectedFixes);
    assert.equal(all.totals.unclassifiedFixes, 0);
    assert.equal(all.keywordsMiss, false);
    assert.ok(all.classes.find((c) => c.key === 'concurrency').recurring, 'two concurrency fixes');
    assert.match(toMarkdown(all, { repo: dir }), /Keywords: .*Chinese/);
    assert.doesNotMatch(toMarkdown(all, { repo: dir }), /keywords probably don't fit/);

    // A team that writes "fix: <Chinese>" read with English keywords only: fixes found, almost none classified.
    const prefixed = commits.filter((c) => FIX.test(c.subject)).map((c) => ({ ...c, subject: c.subject.startsWith('fix') ? c.subject : `fix: ${c.subject}` }));
    const en = analyse(prefixed, [], { languages: ['en'] });
    assert.equal(en.totals.fixes, expectedFixes);
    assert.ok(en.totals.unclassifiedFixes / en.totals.fixes > 0.5);
    assert.equal(en.keywordsMiss, true);
    assert.match(toMarkdown(en, { repo: dir }), /keywords probably don't fit this repository/);

    // Too few fix commits to judge: no warning.
    assert.equal(analyse(prefixed.slice(0, 5), [], { languages: ['en'] }).keywordsMiss, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('unlabelled Chinese tickets are read as defects, requests are not', () => {
  const r = analyse([], [
    { number: 1, title: '支付后页面报错，订单丢失', labels: [], state: 'OPEN' },
    { number: 2, title: '希望增加礼品包装', labels: [{ name: '需求' }], state: 'OPEN' },
    { number: 3, title: '同一个人买了三双', labels: [{ name: '缺陷' }], state: 'OPEN' },
  ]);
  assert.equal(r.totals.bugIssues, 2);
});
