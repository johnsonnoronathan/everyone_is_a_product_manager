import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  loadCatalogue, applicability, validatePack, verdictCeiling, renderPage, templatePack, criteriaMarkdown,
  gate, worksheetStatus, mergeWorksheet, readmeItems, README_ITEMS, scannerHits, personalDataIn,
  inspection, conclusions, reportMarkdown, SECTION_ORDER, rowOutcome, checklistPoints, comparePacks,
  compareMarkdown, catalogueAt, checkVersions, loadReleased, snapshot, fingerprint, scoreOf, withReleased, sameJudging,
  rubricMarkdown, selfCheckLayout, selfCheckResult, selfCheckMarkdown, selfCheckAgreement, selfCheckCatalogue, selfCheckPack,
} from '../.claude/skills/launch-review/scripts/review-pack.mjs';

const catalogue = loadCatalogue();
const EXAMPLE = 'demo/flash-sale/review/review-pack.json';

test('catalogue: unique ids, known areas and features, valid tiers and grades', () => {
  const ids = catalogue.criteria.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  const areas = new Set(catalogue.areas.map((a) => a.code));
  for (const c of catalogue.criteria) {
    assert.match(c.id, /^[A-Z]-\d\d$/);
    assert.ok(areas.has(c.id[0]), c.id);
    assert.ok([1, 2, 3].includes(c.tier), c.id);
    assert.ok(['A', 'B', 'C'].includes(c.minGrade), c.id);
    assert.ok(c.title && c.standard && c.evidence, c.id);
    for (const f of c.when || []) assert.ok(catalogue.features[f], `${c.id}: ${f}`);
  }
  // The lists behind the three questions point only at things that exist.
  const kinds = new Set(catalogue.testKinds.map((k) => k.id));
  for (const list of [catalogue.performanceTests, catalogue.hiddenIssueAreas, catalogue.testKinds, catalogue.evidenceSources]) {
    assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  }
  for (const k of catalogue.performanceTests) {
    assert.ok([1, 2, 3].includes(k.tier), k.id);
    for (const r of k.criteria) assert.ok(ids.includes(r), `${k.id}: ${r}`);
    for (const f of k.when || []) assert.ok(catalogue.features[f], `${k.id}: ${f}`);
  }
  for (const a of catalogue.hiddenIssueAreas) for (const r of a.criteria) assert.ok(ids.includes(r), `${a.id}: ${r}`);
  for (const t of catalogue.toolbox) for (const k of t.kinds) assert.ok(kinds.has(k), `${t.name}: ${k}`);
});

test('applicability: tier and feature conditions', () => {
  const s04 = catalogue.criteria.find((c) => c.id === 'S-04'); // browserDatabase, tier 1
  const p08 = catalogue.criteria.find((c) => c.id === 'P-08'); // tier 3
  assert.equal(applicability(s04, { riskTier: 3, features: [] }), 'off');
  assert.equal(applicability(s04, { riskTier: 1, features: ['browserDatabase'] }), 'mandatory');
  assert.equal(applicability(p08, { riskTier: 2, features: [] }), 'recommended');
  assert.equal(applicability(p08, { riskTier: 3, features: [] }), 'mandatory');
});

test('a fresh template is not a complete submission', () => {
  const pack = templatePack(catalogue, { tier: 2, features: ['money'] });
  const errors = validatePack(pack, catalogue, { stage: 'submission' }).filter((p) => p.level === 'error');
  assert.ok(errors.some((e) => e.where === 'project.name'));
  assert.ok(errors.some((e) => e.where === 'rules'), 'money requires business rules');
  assert.ok(pack.worksheet.every((r) => applicability(catalogue.criteria.find((c) => c.id === r.id), pack.project) === 'mandatory'));
});

function reviewedPack(rows, extra = {}) {
  const pack = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  pack.project.riskTier = extra.tier ?? 2;
  pack.worksheet = rows;
  pack.verdict = { decision: extra.decision ?? 'GO', reason: 'r', ifLaunchedNow: 'x', blockers: [], conditions: extra.conditions ?? [] };
  pack.findings = extra.findings ?? [];
  pack.scans = { output: '../sample-reports/fixed-round2/launch-review/scans', triage: [] };
  pack.architecture = { ...pack.architecture, hiddenChecks: [] };
  return pack;
}
const allMeet = (pack) => catalogueAt(catalogue, pack.standard).criteria
  .filter((c) => applicability(c, pack.project) === 'mandatory')
  .map((c) => ({ id: c.id, answers: Object.fromEntries(c.checks.map((q) => [q.id, 'yes'])), grade: 'A', evidence: 'run' }));

test('verdict ceiling follows the severity rules', () => {
  let pack = reviewedPack([]);
  pack.worksheet = allMeet(pack);
  assert.equal(verdictCeiling(pack, catalogue).ceiling, 'GO');

  const first = pack.worksheet[0];
  first.answers[Object.keys(first.answers)[0]] = 'unknown';
  first.needed = 'x';
  assert.equal(verdictCeiling(pack, catalogue).ceiling, 'GO WITH CONDITIONS', 'one question not known: cannot verify');

  pack.worksheet[1] = { id: pack.worksheet[1].id, result: 'does-not-meet', severity: 'High', evidence: 'x' };
  assert.equal(verdictCeiling(pack, catalogue).ceiling, 'NO-GO');
  pack.worksheet[1].accepted = { by: 'Owner', until: '2026-12-01' };
  assert.equal(verdictCeiling(pack, catalogue).ceiling, 'GO WITH CONDITIONS', 'tier 2 may accept a High in writing');
  pack.project.riskTier = 3;
  assert.equal(verdictCeiling(pack, catalogue).ceiling, 'NO-GO', 'tier 3 never accepts a High');
});

test('a failing row takes the severity of a more serious open finding linked to it', () => {
  const finding = { id: 'HAR-01', severity: 'Critical', status: 'Open', title: 't', fix: 'f', who: 'Developer', doneWhen: 'd' };
  const pack = reviewedPack([], { tier: 2, findings: [finding] });
  pack.worksheet = allMeet(pack);
  const row = pack.worksheet.find((r) => r.id === 'H-06');
  const q = catalogue.criteria.find((c) => c.id === 'H-06').checks[0];
  assert.notEqual(q.ifNo, 'Critical', 'the answers alone make the row less than Critical');
  row.answers[q.id] = 'no';
  delete row.grade;
  row.finding = 'HAR-01';
  assert.equal(verdictCeiling(pack, catalogue).ceiling, 'NO-GO', 'the linked open Critical still forces NO-GO');
  finding.status = 'Fixed: verified on 2026-11-30';
  assert.notEqual(verdictCeiling(pack, catalogue).ceiling, 'NO-GO', 'a fixed finding no longer raises the row');
});

test('the page shows errors in the pack as written, before the answers fill in result and severity', () => {
  const pack = JSON.parse(readFileSync('demo/flash-sale/review/review-pack.json', 'utf8'));
  const row = pack.worksheet.find((r) => r.answers && Object.values(r.answers).includes('no'));
  row.result = 'meets';
  const cli = validatePack(pack, catalogue, { stage: 'review' }).filter((e) => e.level === 'error' && e.where.includes(row.id));
  assert.ok(cli.length, 'the checker refuses a result that contradicts the answers');
  const html = renderPage(pack, { baseDir: 'demo/flash-sale/review', catalogue });
  assert.match(html, /This review is incomplete/);
  for (const e of cli) assert.ok(html.includes(`<code>${e.where}</code>`), `the page lists the error at ${e.where}`);
});

test('an open serious finding limits the verdict even without a failing worksheet row', () => {
  const finding = { id: 'SEC-01', severity: 'Critical', status: 'Open', title: 't', fix: 'f', who: 'Developer', doneWhen: 'd' };
  const pack = reviewedPack([], { tier: 3, findings: [finding] });
  pack.worksheet = allMeet(pack);
  pack.verdict.blockers = [{ text: 'Fix it', who: 'Developer', refs: ['SEC-01'] }];
  assert.equal(verdictCeiling(pack, catalogue).ceiling, 'NO-GO');
  assert.ok(validatePack(pack, catalogue, { stage: 'review' }).some((e) => e.level === 'error' && e.where === 'verdict.decision'), 'GO is refused');
  assert.equal(gate('review', pack, catalogue, { baseDir: 'demo/flash-sale/review' }).ok, false);

  finding.status = 'Fixed: verified on 2026-10-27';
  assert.equal(verdictCeiling(pack, catalogue).ceiling, 'GO', 'a fixed finding no longer counts');
  Object.assign(finding, { status: 'Open', severity: 'High' });
  pack.project.riskTier = 2;
  assert.equal(verdictCeiling(pack, catalogue).ceiling, 'NO-GO');
  finding.accepted = { by: 'Owner', until: '2026-12-01' };
  assert.equal(verdictCeiling(pack, catalogue).ceiling, 'GO WITH CONDITIONS', 'tier 2 may accept a High in writing');
});

test('validator rejects a verdict the worksheet does not allow, and weak evidence', () => {
  const pack = reviewedPack([]);
  pack.worksheet = allMeet(pack);
  pack.worksheet[0] = { id: pack.worksheet[0].id, result: 'does-not-meet', severity: 'Critical', evidence: 'x' };
  pack.worksheet[1] = { id: 'R-02', result: 'meets', grade: 'C', evidence: 'the README says so' };
  const errors = validatePack(pack, catalogue, { stage: 'review' }).filter((p) => p.level === 'error');
  assert.ok(errors.some((e) => e.where === 'verdict.decision' && /at most NO-GO/.test(e.message)));
  assert.ok(errors.some((e) => /Grade C evidence can't support/.test(e.message)));
});

test('GO WITH CONDITIONS must list every mandatory criterion that could not be verified', () => {
  const pack = reviewedPack([], { decision: 'GO WITH CONDITIONS' });
  pack.worksheet = allMeet(pack);
  pack.worksheet[0] = { id: pack.worksheet[0].id, result: 'cannot-verify', needed: 'staging access' };
  let errors = validatePack(pack, catalogue, { stage: 'review' }).filter((p) => p.level === 'error');
  assert.ok(errors.some((e) => e.where === 'verdict.conditions'));
  pack.verdict.conditions = [{ text: 'Get staging access', who: 'Product owner', refs: [pack.worksheet[0].id] }];
  errors = validatePack(pack, catalogue, { stage: 'review' }).filter((p) => p.level === 'error');
  assert.deepEqual(errors, []);
});

test('the worked example is a complete review, and its NO-GO is allowed', () => {
  const pack = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  assert.deepEqual(validatePack(pack, catalogue, { stage: 'review' }).filter((p) => p.level === 'error'), []);
  assert.equal(verdictCeiling(pack, catalogue).ceiling, 'NO-GO');
});

test('the three questions are counted from the record, not written by hand', () => {
  const pack = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const ins = inspection(pack, catalogue);
  assert.equal(ins.harness.answer, 'No');
  assert.equal(ins.harness.met, worksheetStatus(pack, catalogue).find((x) => x.code === 'H').counts.meets);
  assert.equal(ins.harness.yes, checklistPoints(pack, catalogue).areas.find((a) => a.code === 'H').yes, 'the answer is counted on the questions');
  assert.deepEqual(ins.harness.recommend.map((k) => k.id).sort(), ['integration', 'scan', 'self-check', 'unit', 'visual']);
  assert.equal(ins.harness.recommend.find((k) => k.id === 'unit').verb, 'Add', 'no unit test suite in the project');
  assert.equal(ins.harness.recommend.find((k) => k.id === 'integration').verb, 'Run in CI and extend', 'the review scripts exist but CI does not run them');
  const weights = ins.harness.recommend.map((k) => k.weight);
  assert.deepEqual(weights, [...weights].sort((a, b) => b - a), 'most needed first');
  assert.equal(ins.harness.notMet + ins.harness.unverified + ins.harness.met, ins.harness.total);
  assert.equal(ins.performance.answer, 'Partly');
  assert.equal(ins.performance.run, pack.performance.coverage.filter((e) => e.result !== 'not-run').length);
  assert.equal(ins.hidden.answer, 'Yes');
  assert.equal(ins.hidden.found[0].severity, 'High', 'most serious first');
  const said = conclusions(ins);
  assert.match(said.performance, /not run \(beyond capacity, long run, page speed on phones, on a production-like setup\)/);

  // Nothing required is said in words, never as "0 of 0".
  const small = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  small.project.riskTier = 1;
  small.project.features = [];
  const none = inspection(small, catalogue);
  assert.equal(none.performance.answer, 'Not applicable');
  assert.match(conclusions(none).performance, /^No performance test is required for this product at its risk tier/);
  const md = reportMarkdown({ ...small, stage: 'review' }, catalogue);
  assert.ok(!/0 of 0|\(\)/.test(conclusions(none).performance) && !md.includes('0 of 0 kinds'), 'no empty counts');

  // The answer follows the counts: drop places and kinds, and Yes becomes Partly or No.
  pack.architecture.hiddenChecks = pack.architecture.hiddenChecks.slice(0, 4);
  assert.equal(inspection(pack, catalogue).hidden.answer, 'No');
  pack.performance.coverage = pack.performance.coverage.map((e) => ({ ...e, result: 'pass' }));
  assert.equal(inspection(pack, catalogue).performance.answer, 'Yes');
});

test('the review gate counts the records behind the three questions', () => {
  const base = 'demo/flash-sale/review';
  const pack = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  pack.architecture.hiddenChecks = pack.architecture.hiddenChecks.filter((h) => h.area !== 'time');
  pack.performance.coverage = pack.performance.coverage.filter((e) => e.kind !== 'long-run');
  pack.method.sources = pack.method.sources.filter((x) => x.source !== 'issues');
  delete pack.history.classes[0].catchWith;
  delete pack.harness.suites[0].type;
  const g = gate('review', pack, catalogue, { baseDir: base });
  const missing = (prefix) => g.checks.find((c) => c.name.startsWith(prefix)).missing;
  assert.deepEqual(missing('Places hidden problems'), ['time: Time and dates']);
  assert.deepEqual(missing('Kinds of performance test'), ['long-run: Long run']);
  assert.deepEqual(missing('Sources of evidence'), ['issues: Issue tracker or tickets']);
  assert.equal(missing('Recurring problems').length, 1);
  assert.deepEqual(missing('Test suites with a type'), ['Acceptance tests']);
  // The performance lens alone is held to its part.
  const w = gate('worksheet', pack, catalogue, { baseDir: base, areas: ['P'] });
  assert.ok(w.checks.some((c) => c.name.startsWith('Kinds of performance test') && !c.ok));
  assert.ok(!w.checks.some((c) => c.name.startsWith('Places hidden problems')));

  // A place recorded as "found" must point at real problems.
  const bad = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  bad.architecture.hiddenChecks[1].refs = ['ARC-99'];
  assert.ok(validatePack(bad, catalogue, { stage: 'review' }).some((e) => e.where.startsWith('architecture.hiddenChecks') && e.message.includes('ARC-99')));
});

test('the written report follows the inspection order: summary, method, results, recommendations, limits', () => {
  const md = reportMarkdown(JSON.parse(readFileSync(EXAMPLE, 'utf8')), catalogue);
  const at = (h) => { const i = md.indexOf(h); assert.ok(i >= 0, h); return i; };
  const order = ['## 1. Summary: evidence and conclusions', '## 2. How the inspection was done', '## 3. Results', '### 3.1 Is the test harness properly set up? No', '### 3.2 Are the performance tests comprehensive? Partly', '### 3.3 Does the architecture review cover hidden problems? Yes', '## 4. Recommendations', '### Strengthen the test harness', '### Skills and tools the team can use', '## 5. Limits', '## Appendix A. Every open problem'];
  order.reduce((prev, h) => { const i = at(h); assert.ok(i > prev, `${h} comes later`); return i; }, -1);
  assert.match(md, /\*\*Add visual tests\.\*\* Would catch: Screen behaviour no test looked at closely\./);
  assert.match(md, /\*These answers measure how complete the testing and the inspection are, not whether the app is ready/);
  assert.match(md, /- \*\*Done when:\*\* /, 'the developer appendix says how to tell a fix is done');
  assert.match(md, /\| Issue tracker or tickets \| No \| None exists/);
});

test('yes/no questions: the software works out result, severity and points', () => {
  const c = catalogue.criteria.find((x) => x.id === 'S-03'); // admin role (no = Critical), personal accounts (Medium), test routes (Critical)
  const [q1, q2, q3] = c.checks.map((q) => q.id);
  const out = (answers, extra = {}) => rowOutcome({ answers, ...extra }, c);
  assert.equal(out({ [q1]: 'yes', [q2]: 'yes', [q3]: 'yes' }).result, 'meets');
  assert.deepEqual([out({ [q1]: 'yes', [q2]: 'no', [q3]: 'yes' }).result, out({ [q1]: 'yes', [q2]: 'no', [q3]: 'yes' }).severity], ['does-not-meet', 'Medium']);
  assert.equal(out({ [q1]: 'no', [q2]: 'no', [q3]: 'yes' }).severity, 'Critical', 'the most serious no decides');
  assert.equal(out({ [q1]: 'yes', [q2]: 'unknown', [q3]: 'yes' }).result, 'cannot-verify');
  assert.equal(out({ [q1]: 'n/a', [q2]: 'n/a', [q3]: 'n/a' }).result, 'not-applicable');
  assert.equal(out({ [q1]: 'yes' }).result, undefined, 'an unanswered question leaves no result');

  // The reviewer can't overrule the answers: a contradicting result or an unexplained severity is refused.
  const pack = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const row = pack.worksheet.find((r) => r.id === 'S-03');
  const errs = () => validatePack(pack, catalogue, { stage: 'review' }).filter((e) => e.level === 'error' && e.where.includes('S-03'));
  row.result = 'meets';
  assert.match(errs()[0].message, /The answers make this "does-not-meet"/);
  delete row.result;
  row.severity = 'Low';
  assert.match(errs()[0].message, /To move it one level for this product, give the reason/);
  row.severityReason = 'one shared token, but only two admins';
  assert.equal(errs().length, 0, 'one level with a reason is allowed');
  row.severity = 'Critical';
  assert.match(errs()[0].message, /can move one level/, 'two levels is not');

  // Points: unanswered questions count against the total, questions that don't apply are left out.
  const p0 = checklistPoints(JSON.parse(readFileSync(EXAMPLE, 'utf8')), catalogue);
  const skip = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  delete skip.worksheet.find((r) => r.id === 'H-06').answers['H-06.2'];
  const p1 = checklistPoints(skip, catalogue);
  assert.deepEqual([p1.yes, p1.total], [p0.yes, p0.total], 'skipping a "no" does not raise the score');
});

test('contributors\' asks: baseline, report revision, database tests, the three-way control check', () => {
  // #11: without the main branch and its commit the review is incomplete; the report header shows both.
  const pack = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const md = reportMarkdown(pack, catalogue);
  assert.match(md, /Main branch: `origin\/main` at `fa296a2`/);
  assert.match(md, /this report: version 4, updated 2026-11-24/, '#12: the revision is in the header');
  delete pack.baseline;
  assert.equal(gate('review', pack, catalogue, { baseDir: 'demo/flash-sale/review' }).ok, false);
  assert.ok(validatePack(pack, catalogue, { stage: 'review' }).some((e) => e.where === 'baseline.ref'));

  // #10: SQL that passes only on an in-memory stand-in makes H-14 "not met".
  const h14 = catalogue.criteria.find((c) => c.id === 'H-14');
  assert.deepEqual(
    [rowOutcome({ answers: { 'H-14.1': 'no', 'H-14.2': 'yes' } }, h14).result, rowOutcome({ answers: { 'H-14.1': 'no', 'H-14.2': 'yes' } }, h14).severity],
    ['does-not-meet', 'Medium'],
  );

  // #9: Q-04 asks for the three checks of a control, not only the known example.
  const q4 = catalogue.criteria.find((c) => c.id === 'Q-04').checks.map((q) => q.q).join(' ');
  for (const words of [/fail with it in place/, /with it removed/, /correct code, including near-misses/]) assert.match(q4, words);
});

test('dependent questions: when the thing is missing, the software answers the rest n/a', () => {
  // No agent instruction file: every question about its content becomes n/a, whatever the reviewer wrote, so two
  // reviewers can't treat the same absence differently.
  const pack = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const h02 = pack.worksheet.find((r) => r.id === 'H-02');
  h02.answers = { 'H-02.1': 'no', 'H-02.2': 'yes' };
  const resolved = new Map(validatePack(pack, catalogue, { stage: 'review' }).filter((e) => e.level === 'error').map((e) => [e.where, e]));
  assert.equal(resolved.size, 0);
  assert.equal(worksheetStatus(pack, catalogue).find((x) => x.code === 'H').counts['not-applicable'] >= 4, true);
  const other = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  other.worksheet.find((r) => r.id === 'H-02').answers = { 'H-02.1': 'n/a', 'H-02.2': 'n/a' };
  const cmp = comparePacks(pack, other, catalogue);
  assert.equal(cmp.differences.filter((d) => d.id.startsWith('H-02')).length, 0, 'both read as n/a');
});

test('compare: two inspections agree question by question', () => {
  const a = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const b = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  let cmp = comparePacks(a, b, catalogue);
  assert.equal(cmp.questions.same, cmp.questions.both);
  assert.equal(cmp.differences.length, 0);
  b.worksheet.find((r) => r.id === 'H-06').answers['H-06.2'] = 'yes';
  cmp = comparePacks(a, b, catalogue);
  assert.equal(cmp.questions.both - cmp.questions.same, 1);
  assert.deepEqual(cmp.differences.map((d) => [d.id, d.a, d.b]), [['H-06.2', 'no', 'yes']]);
  assert.equal(cmp.criteria.both - cmp.criteria.same, 1, 'H-06 now meets in the second');
});

test('render: all sections, escaped text, embedded screenshots, fragment mode', () => {
  const pack = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  pack.project.summary = 'A <script>alert(1)</script> shop with `code`';
  const html = renderPage(pack, { baseDir: 'demo/flash-sale/review', catalogue });
  const positions = SECTION_ORDER.review.map((id) => html.indexOf(`<section id="${id}">`));
  positions.forEach((pos, i) => assert.ok(pos > (positions[i - 1] ?? -1), `${SECTION_ORDER.review[i]} in its place`));
  assert.ok(html.includes('Pre-delivery inspection'));
  for (const id of ['q-harness', 'q-performance', 'q-hidden']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('<code>code</code>'));
  assert.ok(html.includes('data:image/png;base64,'), 'screenshots are embedded');
  assert.ok(html.startsWith('<!doctype html>'));
  const fragment = renderPage(pack, { baseDir: 'demo/flash-sale/review', catalogue, fragment: true });
  assert.ok(fragment.startsWith('<title>'));
  assert.ok(!fragment.includes('mermaid.min.js'));
});

test('gates count what is missing instead of trusting a summary', () => {
  const pack = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const base = 'demo/flash-sale/review';
  assert.equal(gate('review', pack, catalogue, { baseDir: base }).ok, true);

  // Drop two security rows: the worksheet gate names exactly their questions.
  const dropped = pack.worksheet.filter((r) => r.id.startsWith('S-')).slice(0, 2).map((r) => r.id);
  const droppedQs = catalogue.criteria.filter((c) => dropped.includes(c.id)).flatMap((c) => c.checks.map((q) => q.id));
  const short = { ...pack, worksheet: pack.worksheet.filter((r) => !dropped.includes(r.id)) };
  const g = gate('worksheet', short, catalogue, { baseDir: base, areas: ['S'] });
  assert.equal(g.ok, false);
  const s = g.checks.find((c) => c.name.startsWith('S:'));
  assert.equal(s.expected - s.found, droppedQs.length);
  assert.deepEqual(s.missing, droppedQs);
  assert.equal(gate('worksheet', short, catalogue, { baseDir: base, areas: ['A'] }).ok, true, 'other areas unaffected');

  // A screenshot that doesn't exist fails the submission gate.
  const missingFile = structuredClone(pack);
  missingFile.product.journeys[0].evidence[0].path = 'evidence/nope.png';
  const ev = gate('submission', missingFile, catalogue, { baseDir: base }).checks.find((c) => c.name === 'Evidence files that exist');
  assert.deepEqual(ev.missing, ['evidence/nope.png']);

  // A blocker without a card under What to fix fails the review gate.
  const noCard = structuredClone(pack);
  noCard.verdict.blockers[0].refs = ['A-09'];
  const card = gate('review', noCard, catalogue, { baseDir: base }).checks.find((c) => c.name === 'Blockers with a card in What to fix');
  assert.equal(card.ok, false);
  assert.equal(card.missing.length, 1);

  // An open High that isn't a blocker fails the review gate.
  const noBlocker = structuredClone(pack);
  noBlocker.verdict.blockers = noBlocker.verdict.blockers.filter((b) => !b.refs.includes('ARC-11'));
  const bl = gate('review', noBlocker, catalogue, { baseDir: base }).checks.find((c) => c.name.startsWith('Open Critical'));
  assert.deepEqual(bl.missing, ['ARC-11']);
});

test('hand-in gate: saved text evidence holds test data only', () => {
  assert.deepEqual(personalDataIn('{"email":"shopper@example.com","b":"x@shop.test","c":"admin@localhost"}'), []);
  assert.deepEqual(personalDataIn('{"logo":"/img/logo@2x.png","help":"support@shop.com"}'), [], 'image names and role addresses are not personal data');
  const found = personalDataIn('{"email":"Jane.Doe@Gmail.com","key":"sk_live_abcdefghijklmnop"}');
  assert.equal(found.length, 2);
  assert.ok(found[0].includes('gmail.com') && !found.join(' ').includes('Jane.Doe'), 'describes the find without printing it');
  assert.ok(!found.join(' ').includes('sk_live_abcdef'), 'never prints the key');

  const dir = mkdtempSync(join(tmpdir(), 'handin-'));
  try {
    writeFileSync(join(dir, 'answer.json'), '{"customer":"jane@gmail.com"}');
    writeFileSync(join(dir, 'clean.json'), '{"customer":"buyer1@example.com"}');
    const pack = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
    pack.product.journeys = [{ id: 'J1', name: 'Buy', evidence: [{ path: 'answer.json' }, { path: 'clean.json' }] }];
    pack.acceptance.rows = [];
    const c = gate('submission', pack, catalogue, { baseDir: dir }).checks.find((x) => x.name.startsWith('Saved text evidence'));
    assert.equal(c.ok, false);
    assert.deepEqual(c.missing, ['answer.json: an email address at gmail.com (use example.com or a .test domain)']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('scanner gate: every rule that fired is reported or dismissed', () => {
  const pack = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const base = 'demo/flash-sale/review';
  const dir = mkdtempSync(join(tmpdir(), 'scans-'));
  try {
    // A real review once saw a blocking file read in Semgrep's output and the system map, and never reported it.
    writeFileSync(join(dir, 'semgrep.json'), JSON.stringify({ results: [
      { check_id: 'rules.sql-built-from-strings-js', path: '/w/app/server.mjs', start: { line: 98 } },
      { check_id: 'rules.sync-io-in-request-handler', path: '/w/app/server.mjs', start: { line: 68 } },
      { check_id: 'rules.sync-io-in-request-handler', path: '/w/app/server.mjs', start: { line: 72 } },
    ] }));
    writeFileSync(join(dir, 'gitleaks-files.json'), JSON.stringify([{ RuleID: 'generic-api-key', File: 'app/server.mjs', StartLine: 10 }]));
    writeFileSync(join(dir, 'osv.json'), JSON.stringify({ results: [] }));
    writeFileSync(join(dir, 'data-access-rules.json'), JSON.stringify({ findings: [{ severity: 'Critical', rule: 'firebase-public-write', file: 'firestore.rules', line: 4, issue: 'open' }] }));
    const hits = scannerHits(dir);
    assert.equal(hits.length, 4, 'grouped by tool and rule');
    assert.deepEqual(hits.find((h) => h.tool === 'data-access-rules').where, ['firestore.rules:4']);
    assert.deepEqual(hits.find((h) => h.rule === 'sync-io-in-request-handler').where, ['app/server.mjs:68', 'app/server.mjs:72']);

    const p = structuredClone(pack);
    p.scans.triage = [
      { tool: 'semgrep', rule: 'sql-built-from-strings-js', outcome: 'reported', ref: 'SEC-06' },
      { tool: 'gitleaks', rule: 'generic-api-key', outcome: 'dismissed', reason: 'test fixture' },
      { tool: 'data-access-rules', rule: 'firebase-public-write', outcome: 'reported', ref: 'SEC-06' },
    ];
    const c = gate('review', p, catalogue, { baseDir: base, scans: dir }).checks.find((x) => x.name.startsWith('Scanner rules'));
    assert.equal(c.ok, false);
    assert.deepEqual(c.missing, ['semgrep sync-io-in-request-handler (app/server.mjs:68, app/server.mjs:72)']);

    p.scans.triage.push({ tool: 'semgrep', rule: 'sync-io-in-request-handler', outcome: 'reported', ref: 'P-07' });
    assert.equal(gate('review', p, catalogue, { baseDir: base, scans: dir }).ok, true);

    // No scanner output at all fails too.
    const none = gate('review', pack, catalogue, { baseDir: base, scans: join(dir, 'nope') }).checks.find((x) => x.name === 'Scanner output found');
    assert.equal(none.ok, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  // A triage entry must point at something real, or say why the hit is harmless.
  const bad = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  bad.scans.triage = [{ tool: 'semgrep', rule: 'x', outcome: 'reported', ref: 'SEC-99' }, { tool: 'semgrep', rule: 'y', outcome: 'dismissed' }];
  const errs = validatePack(bad, catalogue, { stage: 'review' }).filter((e) => e.where.startsWith('scans.triage'));
  assert.equal(errs.length, 2);
});

test('README check: the nine items by label, and the link to the review page', () => {
  const full = README_ITEMS.map((l, i) => (i % 2 ? `**${l}:** x` : `## ${l}`)).join('\n') + '\n[page](review/index.html)';
  assert.deepEqual(readmeItems(full).missing, []);
  assert.equal(readmeItems(full).linksPage, true);
  const partial = '# App\n**What it is:** x\n## Quick start\nTests are fun\n';
  const r = readmeItems(partial);
  assert.deepEqual(r.present, ['What it is', 'Quick start']);
  assert.ok(r.missing.includes('Tests'), 'the word "Tests" in a sentence is not the Tests item');
  assert.equal(r.linksPage, false);
});

test('status and merge: worksheet split across lenses', () => {
  const pack = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const rows = pack.worksheet;
  const empty = { ...pack, worksheet: [] };
  const before = worksheetStatus(empty, catalogue);
  const mandatory = catalogueAt(catalogue, pack.standard).criteria.filter((c) => applicability(c, pack.project) === 'mandatory').length;
  assert.equal(before.reduce((n, a) => n + a.missing.length, 0), mandatory);
  const security = rows.filter((r) => r.id.startsWith('S-'));
  const rest = rows.filter((r) => !r.id.startsWith('S-'));
  const merged = mergeWorksheet(structuredClone(empty), [rest, security]);
  assert.equal(merged.worksheet.length, rows.length);
  assert.deepEqual(merged.worksheet.map((r) => r.id), rows.map((r) => r.id), 'merged rows come back in standard order');
  assert.equal(worksheetStatus(merged, catalogue).every((a) => a.missing.length === 0), true);
  // A later file replaces an earlier row for the same criterion.
  const again = mergeWorksheet(structuredClone(merged), [[{ id: 'S-01', result: 'cannot-verify', needed: 'x' }]]);
  assert.equal(again.worksheet.find((r) => r.id === 'S-01').result, 'cannot-verify');
});

test('numbers in the documents match the catalogue (software counts, not prose)', () => {
  const total = catalogueAt(catalogue).criteria.length; // retired criteria don't count
  const example = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const applicable = catalogue.criteria.filter((c) => applicability(c, example.project) !== 'off').length;
  const files = ['README.md', 'CHANGELOG.md', 'docs/hand-in-guide.md', '.claude/skills/launch-review/SKILL.md', '.claude/skills/launch-review/standard/review-standard.md', '.claude-plugin/marketplace.json'];
  const patterns = [/(\d+) criteria in nine areas/g, /all (\d+) criteria\]/g, /(\d+)-criterion/g, /review standard \((\d+) criteria\)/g, /through: (\d+) in all/g, /up to (\d+) criteria/g];
  let checked = 0;
  for (const f of files) {
    // Released changelog sections are history (0.2.0 had 99 criteria): only the unreleased part is checked.
    const raw = readFileSync(f, 'utf8');
    const text = f === 'CHANGELOG.md' ? raw.split(/\n## \d+\.\d+\.\d+/)[0] : raw;
    for (const re of patterns) for (const m of text.matchAll(re)) { checked++; assert.equal(Number(m[1]), total, `${f}: "${m[0]}" but the catalogue has ${total}`); }
    for (const m of text.matchAll(/All (\d+) criteria that apply/g)) { checked++; assert.equal(Number(m[1]), applicable, `${f}: "${m[0]}" but ${applicable} apply to the example`); }
  }
  assert.ok(checked >= 6, 'the count mentions were found');
});

test('the generated criteria list is up to date', () => {
  // Line endings don't count: a Windows checkout may carry CRLF (#15).
  const md = readFileSync(join('.claude/skills/launch-review/standard/criteria.md'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(md, criteriaMarkdown(catalogue) + '\n', 'run: node .claude/skills/launch-review/scripts/review-pack.mjs criteria .claude/skills/launch-review/standard/criteria.md');
});

// ---------- versions of the standard ----------

const clone = (x) => JSON.parse(JSON.stringify(x));
const example = () => JSON.parse(readFileSync('demo/flash-sale/review/review-pack.json', 'utf8'));

test('versions: the catalogue keeps the rules and the current standard is recorded as released', () => {
  assert.deepEqual(checkVersions(catalogue, loadReleased()), []);
  assert.ok(sameJudging(loadReleased()[catalogue.standard], snapshot(catalogue)), 'review-pack.mjs freeze has recorded the current standard');
  for (const c of catalogue.criteria) for (const x of [c, ...c.checks]) assert.ok(x.since, `${x.id} records the version it was added in`);
});

test('versions: a change in meaning or wording, a missing ID and a reused ID are all caught', () => {
  const released = loadReleased();
  const q = (cat, id) => cat.criteria.flatMap((c) => c.checks).find((x) => x.id === id);
  const bump = (cat) => { cat.standard = '1.3'; cat.versions.push({ version: '1.3', date: '2026-12-01', changes: 'test' }); return cat; };

  let cat = clone(catalogue);
  q(cat, 'H-06.1').q = 'Reworded without saying so?';
  assert.ok(checkVersions(cat, released).some((p) => /H-06\.1 has changed since standard 1\.2/.test(p)), 'silent rewording');
  q(cat, 'H-06.1').revisions = [{ in: '1.3', was: fingerprint(q(catalogue, 'H-06.1')), why: 'clearer' }];
  assert.ok(checkVersions(cat, released).some((p) => /raise "standard"/.test(p)), 'a recorded rewording still needs a new version');
  assert.deepEqual(checkVersions(bump(cat), released), [], 'recorded and versioned: accepted');

  cat = clone(catalogue);
  q(cat, 'H-06.1').ifNo = 'Critical';
  assert.ok(checkVersions(cat, released).some((p) => /H-06\.1 has changed/.test(p)), 'a new severity changes how it is judged');

  cat = clone(catalogue);
  let h06 = cat.criteria.find((c) => c.id === 'H-06');
  h06.checks = h06.checks.filter((x) => x.id !== 'H-06.2');
  assert.ok(checkVersions(cat, released).some((p) => /H-06\.2 \(in released standard 1\.2\) is missing/.test(p)), 'deleted without a record');
  cat.removed.push({ id: 'H-06.2', in: '1.3', why: 'test' });
  assert.ok(checkVersions(bump(cat), released).some((p) => /H-06\.2 must be retired in a released version before it is removed/.test(p)), 'removed without being retired first');

  // Retire, then remove: retired in 1.3 (released), removed in 1.4.
  cat = bump(clone(catalogue));
  q(cat, 'H-06.2').deprecated = { in: '1.3', why: 'test' };
  assert.deepEqual(checkVersions(cat, released), []);
  const released2 = { ...released, '1.3': snapshot(cat) };
  cat.standard = '1.4';
  cat.versions.push({ version: '1.4', date: '2026-12-02', changes: 'test' });
  h06 = cat.criteria.find((c) => c.id === 'H-06');
  h06.checks = h06.checks.filter((x) => x.id !== 'H-06.2');
  cat.removed.push({ id: 'H-06.2', in: '1.4', why: 'test' });
  assert.deepEqual(checkVersions(cat, released2), [], 'retired in a released version, then removed: accepted');
  h06.checks.push({ id: 'H-06.2', since: '1.4', q: 'A new question under an old ID?', ifNo: 'Low' });
  assert.ok(checkVersions(cat, released2).some((p) => /H-06\.2 was removed in 1\.4 and its ID can't be used again/.test(p)), 'reused ID');
  h06.checks.pop();
  const pack = example();
  assert.deepEqual(checklistPoints(pack, withReleased(cat, released2)), checklistPoints(pack, catalogue), 'a 1.1 review keeps its score after a later removal');

  // A released version's dates can't be rewritten: no backdated retirement, no new "since".
  cat = clone(catalogue);
  cat.criteria.find((c) => c.id === 'R-01').deprecated = { in: '1.1', why: 'retire test' };
  assert.ok(checkVersions(cat, released).some((p) => /R-01 can't be retired in 1\.1: standard 1\.2 is already released/.test(p)), 'backdated retirement');
  cat = clone(catalogue);
  cat.criteria.find((c) => c.id === 'H-14').since = '1.0';
  assert.ok(checkVersions(cat, released).some((p) => /H-14: "since" was 1\.1 in released standard 1\.2 and can't change/.test(p)), 'rewritten "since"');

  cat = clone(catalogue);
  cat.criteria.find((c) => c.id === 'H-06').checks.push({ id: 'H-06.9', since: '1.1', q: 'New?', ifNo: 'Low' });
  assert.ok(checkVersions(cat, released).some((p) => /H-06\.9 is new since standard 1\.2 was released/.test(p)), 'a new question must carry a new version');

  cat = clone(catalogue);
  q(cat, 'H-06.1').deprecated = { in: '1.3', why: 'test', replacedBy: ['H-06.8'] };
  assert.ok(checkVersions(bump(cat), released).some((p) => /replaced by H-06\.8, which doesn't exist/.test(p)));
});

// Standard 1.3 for the tests: one question of the example's S-03 retired and replaced by a new one.
function nextVersion() {
  const cat = clone(catalogue);
  cat.standard = '1.3';
  cat.versions.push({ version: '1.3', date: '2026-12-01', changes: 'test' });
  const s03 = cat.criteria.find((c) => c.id === 'S-03');
  const old = s03.checks[0];
  old.deprecated = { in: '1.3', why: 'Split into a clearer question.', replacedBy: ['S-03.9'] };
  s03.checks.push({ id: 'S-03.9', since: '1.3', q: 'A clearer question?', ifNo: old.ifNo });
  return { cat, old: old.id };
}

test('versions: a review is worked out from its own version, even after a later change of severity', () => {
  const cat = clone(catalogue);
  cat.standard = '1.3';
  cat.versions.push({ version: '1.3', date: '2026-12-01', changes: 'test' });
  const pack = example();
  const row = pack.worksheet.find((r) => r.answers && Object.values(r.answers).includes('no'));
  const qid = Object.keys(row.answers).find((k) => row.answers[k] === 'no');
  const item = cat.criteria.flatMap((c) => c.checks).find((x) => x.id === qid);
  const was = fingerprint(item);
  item.ifNo = item.ifNo === 'Critical' ? 'Low' : 'Critical';
  item.revisions = [{ in: '1.3', was, why: 'test' }];
  assert.deepEqual(checkVersions(cat, loadReleased()), []);
  const at11 = catalogueAt(cat, '1.1').criteria.flatMap((c) => c.checks).find((x) => x.id === qid);
  assert.equal(fingerprint(at11), was, '1.1 is read as it was released');
  assert.deepEqual(checklistPoints(pack, cat), checklistPoints(pack, catalogue));
  assert.equal(verdictCeiling(pack, cat).ceiling, verdictCeiling(pack, catalogue).ceiling);
  assert.deepEqual(validatePack(pack, cat, { stage: 'review' }).filter((e) => e.level === 'error'), []);
});

test('versions: a review keeps the score of the version it records; a new review is told what replaced a retired question', () => {
  const { cat, old } = nextVersion();
  assert.deepEqual(checkVersions(cat, loadReleased()), []);
  assert.ok(catalogueAt(cat, '1.1').criteria.find((c) => c.id === 'S-03').checks.some((x) => x.id === old));
  assert.ok(!catalogueAt(cat, '1.3').criteria.find((c) => c.id === 'S-03').checks.some((x) => x.id === old));
  assert.ok(!catalogueAt(cat, '1.1').criteria.find((c) => c.id === 'S-03').checks.some((x) => x.id === 'S-03.9'));

  const pack = example();
  assert.equal(pack.standard, '1.1');
  assert.deepEqual(checklistPoints(pack, cat), checklistPoints(pack, catalogue), 'the 1.1 review scores the same under 1.3');
  assert.equal(validatePack(pack, cat, { stage: 'review' }).filter((e) => e.level === 'error').length, 0);
  assert.ok(validatePack(pack, cat, { stage: 'review' }).some((e) => e.where === 'standard' && /current standard is 1\.3/.test(e.message)));

  const newer = example();
  newer.standard = '1.3';
  const errs = validatePack(newer, cat, { stage: 'review' }).filter((e) => e.level === 'error').map((e) => e.message).join('\n');
  assert.match(errs, new RegExp(`${old.replace('.', '\\.')} was retired in standard 1\\.3: Split into a clearer question\\. Use S-03\\.9 instead\\.`));
  assert.match(errs, /S-03\.9 has no answer/);

  newer.standard = '9.9';
  assert.ok(validatePack(newer, cat, { stage: 'review' }).some((e) => e.where === 'standard' && e.level === 'error'));
});

test('versions: two reviews against different versions are compared on what they share', () => {
  const { cat, old } = nextVersion();
  const a = example();
  const b = example();
  b.standard = '1.3';
  const row = b.worksheet.find((r) => r.id === 'S-03');
  row.answers['S-03.9'] = row.answers[old];
  delete row.answers[old];
  const cmp = comparePacks(a, b, cat);
  assert.deepEqual(cmp.standards, ['1.1', '1.3']);
  assert.deepEqual(cmp.onlyFirst, [old]);
  assert.deepEqual(cmp.onlySecond, ['H-15', 'H-15.1', 'S-03.9'], 'what 1.2 and 1.3 added');
  assert.equal(cmp.questions.same, cmp.questions.both, 'everything they share is answered the same');
  assert.match(compareMarkdown(cmp), /different versions of the standard/);
  assert.doesNotMatch(compareMarkdown(comparePacks(a, example(), catalogue)), /different versions/);
});

// ---------- the score ----------

test('score: 0 to 100, never rounding up to 100 or down to 0', () => {
  assert.equal(scoreOf(0, 0), null);
  assert.equal(scoreOf(0, 10), 0);
  assert.equal(scoreOf(10, 10), 100);
  assert.equal(scoreOf(1, 1000), 1);
  assert.equal(scoreOf(999, 1000), 99);
  assert.equal(scoreOf(115, 188), 61);
});

test('score: shown beside the verdict on the page and in the report, from the same counts', () => {
  const pack = example();
  const pts = checklistPoints(pack, catalogue);
  assert.equal(pts.score, scoreOf(pts.yes, pts.total));
  const html = renderPage(pack, { baseDir: 'demo/flash-sale/review', catalogue });
  assert.ok(html.includes(`<span class="lbl">Score</span><b>${pts.score}</b>`));
  assert.ok(html.includes(`${pts.yes} of the ${pts.total} checklist questions that apply are answered yes`));
  const md = reportMarkdown(pack, catalogue);
  assert.ok(md.includes(`**Score: ${pts.score} out of 100.** ${pts.yes} of the ${pts.total}`));
  assert.match(md, /The verdict, not the score, decides delivery/);
  // A submission with no answers has no score to show.
  assert.doesNotMatch(renderPage(templatePack(catalogue), { catalogue }), /class="scorecard"/);
});

// ---------- the grading rubric ----------

test('rubric: rubric.md is generated from the checklist and the demo example, and is up to date', () => {
  const md = rubricMarkdown(catalogue, { example: example() });
  const onDisk = readFileSync('.claude/skills/launch-review/standard/rubric.md', 'utf8').replace(/\r\n/g, '\n');
  assert.equal(onDisk, md + '\n', 'run: node .claude/skills/launch-review/scripts/review-pack.mjs rubric .claude/skills/launch-review/standard/rubric.md --example demo/flash-sale/review/review-pack.json');
  const questions = catalogue.criteria.flatMap((c) => c.checks);
  assert.ok(md.includes(`**${questions.length} yes/no questions**`));
  const pts = checklistPoints(example(), catalogue);
  assert.ok(md.includes(`${pts.yes} ÷ ${pts.total} × 100 gives a score of **${pts.score}**`));
  assert.match(md, /There is no pass mark/);
  assert.doesNotMatch(md, /\b(pass mark|band)s?\b.*\d+ (and|to) \d+/i, 'no score bands');
});

// ---------- the author's self-check ----------

const withSelfCheck = (answersFrom) => {
  const pack = example();
  pack.selfCheck = selfCheckLayout(pack, catalogue, { by: 'The author', today: '2026-11-30' });
  if (answersFrom) {
    const given = new Map(answersFrom.worksheet.map((r) => [r.id, r.answers || {}]));
    for (const r of pack.selfCheck.rows) for (const k of Object.keys(r.answers)) if (given.get(r.id)?.[k] !== undefined) r.answers[k] = given.get(r.id)[k];
  }
  return pack;
};

test('self-check: laid out for every question of the required items, and counted like a review', () => {
  const empty = withSelfCheck();
  const required = catalogueAt(catalogue, empty.standard).criteria.filter((c) => applicability(c, empty.project) === 'mandatory');
  const authorQs = required.flatMap((c) => c.checks.filter((q) => !q.reviewWork));
  assert.ok(required.flatMap((c) => c.checks).some((q) => q.reviewWork), 'some questions are about the review itself');
  assert.equal(empty.selfCheck.rows.flatMap((r) => Object.keys(r.answers)).length, authorQs.length, 'only the questions an author can answer are laid out');
  assert.ok(!empty.selfCheck.rows.some((r) => Object.keys(r.answers).some((k) => k.startsWith('U-04.'))), 'not "is the report readable"');
  assert.ok(empty.selfCheck.rows.every((r) => 'note' in r), 'each row has a place for the facts behind its answers');
  let r = selfCheckResult(empty, catalogue);
  assert.equal(r.score, 0, 'nothing answered yet: no points');
  assert.equal(r.ceiling, 'GO WITH CONDITIONS');
  assert.ok(validatePack(empty, catalogue, { stage: 'review' }).some((e) => e.level === 'warning' && e.where === 'selfCheck'), 'unanswered questions are a warning');

  // An author who answers exactly as the reviewer did gets the reviewer's score on the same questions, and full agreement.
  const same = withSelfCheck(example());
  r = selfCheckResult(same, catalogue);
  assert.equal(r.score, checklistPoints(example(), selfCheckCatalogue(same, catalogue)).score);
  const a = selfCheckAgreement(same, catalogue);
  assert.equal(a.same, a.both);
  assert.ok(a.both > 0);

  // One Critical "no" caps the provisional verdict at NO-GO, whatever the score.
  const allYes = withSelfCheck();
  for (const row of allYes.selfCheck.rows) for (const k of Object.keys(row.answers)) row.answers[k] = 'yes';
  assert.equal(selfCheckResult(allYes, catalogue).score, 100);
  assert.equal(selfCheckResult(allYes, catalogue).ceiling, 'GO');
  const critical = catalogue.criteria.flatMap((c) => c.checks).find((q) => q.ifNo === 'Critical' && allYes.selfCheck.rows.some((row) => q.id in row.answers));
  allYes.selfCheck.rows.find((row) => critical.id in row.answers).answers[critical.id] = 'no';
  r = selfCheckResult(allYes, catalogue);
  assert.equal(r.ceiling, 'NO-GO');
  assert.equal(r.score, 99, 'a single "no" can never show as 100');
  assert.equal(r.noes[0].id, critical.id);
  assert.match(selfCheckMarkdown(r), /would allow at most: NO-GO\*\*, because 1 "no" answer is Critical or High/);

  // The facts behind a "no" or a "not known" are shown with it, and "not known" lists the question, not just its ID.
  const row = allYes.selfCheck.rows.find((x) => critical.id in x.answers);
  row.note = 'One crafted search returned every order.';
  const other = allYes.selfCheck.rows.find((x) => x !== row);
  const unk = Object.keys(other.answers)[0];
  other.answers[unk] = 'unknown';
  const md = selfCheckMarkdown(selfCheckResult(allYes, catalogue));
  assert.match(md, /Fact: One crafted search returned every order\./);
  const unkText = catalogue.criteria.flatMap((c) => c.checks).find((q) => q.id === unk).q;
  assert.ok(md.includes(`- ${unk} ${unkText}`));
});

test('self-check: a question the software answers n/a is not counted as left open', () => {
  const pack = withSelfCheck();
  for (const row of pack.selfCheck.rows) for (const k of Object.keys(row.answers)) row.answers[k] = 'yes';
  const dependent = catalogue.criteria.flatMap((c) => c.checks).find((q) => q.requires && pack.selfCheck.rows.some((x) => q.id in x.answers && q.requires in x.answers));
  const row = pack.selfCheck.rows.find((x) => dependent.id in x.answers);
  pack.selfCheck.rows.find((x) => dependent.requires in x.answers).answers[dependent.requires] = 'no';
  row.answers[dependent.id] = '';
  assert.ok(!validatePack(pack, catalogue, { stage: 'review' }).some((e) => e.where === 'selfCheck' && /not answered yet/.test(e.message)));
  assert.ok(!selfCheckResult(pack, catalogue).unanswered.includes(dependent.id));
});

test('self-check: answers to questions about the review itself are ignored with a warning, not refused', () => {
  const pack = withSelfCheck();
  pack.selfCheck.rows.push({ id: 'U-04', answers: { 'U-04.1': 'yes' } });
  const problems = validatePack(pack, catalogue, { stage: 'review' }).filter((e) => e.where.startsWith('selfCheck'));
  assert.ok(!problems.some((e) => e.level === 'error'));
  assert.ok(problems.some((e) => e.level === 'warning' && /U-04 is about the review's own work/.test(e.message)));
  assert.equal(selfCheckLayout(pack, catalogue).rows.some((r) => r.id === 'U-04'), false, '--init lays it out again without them');
  // ...and they don't count in the agreement with the review either.
  const lone = withSelfCheck();
  assert.equal(selfCheckAgreement(lone, catalogue).both, 0);
  lone.selfCheck.rows.push({ id: 'U-04', answers: { 'U-04.1': 'yes' } });
  assert.equal(selfCheckAgreement(lone, catalogue).both, 0, 'an ignored answer is not compared');
});

test('submission gate: a journey left as the template made it is not counted as shown', () => {
  const pack = templatePack(catalogue);
  const g = gate('submission', pack, catalogue, { baseDir: 'demo/flash-sale/review' });
  const line = g.checks.find((c) => c.name === 'Demo journeys with evidence');
  assert.equal(line.found, 0);
  assert.equal(line.ok, false);
});

test('self-check: checked like the rest of the pack', () => {
  const pack = withSelfCheck();
  pack.selfCheck.rows[0].answers[Object.keys(pack.selfCheck.rows[0].answers)[0]] = 'maybe';
  pack.selfCheck.rows.push({ id: 'Z-99', answers: {} });
  delete pack.selfCheck.by;
  const errs = validatePack(pack, catalogue, { stage: 'review' }).filter((e) => e.level === 'error' && e.where.startsWith('selfCheck'));
  assert.ok(errs.some((e) => /answer yes, no, unknown or n\/a/.test(e.message)));
  assert.ok(errs.some((e) => /Unknown criterion "Z-99"/.test(e.message)));
  assert.ok(errs.some((e) => e.where === 'selfCheck.by'));
});

test('self-check: shown as provisional on the submission page, and beside the review once reviewed', () => {
  const pack = withSelfCheck(example());
  const submitted = { ...pack, stage: 'submission' };
  const html = renderPage(submitted, { baseDir: 'demo/flash-sale/review', catalogue });
  assert.match(html, /class="scorecard selfcheck"/);
  assert.match(html, /<strong>Provisional\.<\/strong>/);
  assert.doesNotMatch(renderPage({ ...example(), stage: 'submission' }, { baseDir: 'demo/flash-sale/review', catalogue }), /scorecard selfcheck/, 'no self-check, no card');
  const reviewed = renderPage(pack, { baseDir: 'demo/flash-sale/review', catalogue });
  assert.match(reviewed, /Author(?:'|&#39;)s self-check<\/span> The author(?:'|&#39;)s self-check \(2026-11-30\) scored \d+ out of 100; this review scores \d+/);
  assert.match(reportMarkdown(pack, catalogue), /\*\*Author's self-check\.\*\* .*They gave the same answer on (\d+) of the \1 questions both answered\./);
});

test('the review standard names the current version of the checklist', () => {
  const text = readFileSync('.claude/skills/launch-review/standard/review-standard.md', 'utf8');
  assert.match(text, new RegExp(`^Version ${catalogue.standard.replace('.', '\\.')}\\.`, 'm'), `review-standard.md should say "Version ${catalogue.standard}."`);
});
