# Changelog

## Unreleased

### Fixes that never reached the release branch (#8)
- **`branch-drift.mjs` lists fixes that are on the branch tested first and not on the branch that is released.** A fix counts as released when the release branch has the same patch, when the files it touched are the same on both branches, or when its change can be taken back out of the release branch, so a squashed merge isn't reported as missing.
- **`--dir` compares a folder that must match,** such as the database migrations: a file that differs, or is only on the tested branch, is drift whatever its commit message says.
- **`--not-released` lists what is held back on purpose,** each with its reason. Entries that are no longer needed are reported.
- **It exits with 1 when something is missing and 2 when it couldn't compare** (a branch that doesn't exist, a shallow clone, a mistyped option).
- **New harness item H-15, "Every fix reaches the release branch".** The standard is now 1.2. Reviews made against 1.1 keep their results and score.

## 0.6.0 (2026-11-30): a grading rubric and the author's self-check

### The grading rubric
- **One page that says how a project is graded:** `standard/rubric.md`. It covers what each answer counts for, how serious a "no" is, how answers become each item's result, the score with a worked example from the demo, the verdict rules, which items count at each risk tier, evidence grades, the nine areas, the three questions and the versions. There is no pass mark and there are no score bands: the score shows how much of the checklist is met, and the verdict decides delivery.
- It is generated from the checklist (`review-pack.mjs rubric`), so its numbers always match, and a test fails when it is out of date. The README, the review standard, the review page and the report link to it.
- `review-standard.md` said "Version 1.0" after the standard moved to 1.1. It now says 1.1, and a test checks it names the current version.

### The author's self-check
- **`prepare-review` answers the reviewer's own yes/no questions before handing in** (`review-pack.mjs selfcheck --init`, then `selfcheck`). The author sees a provisional score, the most favourable verdict those answers would allow, and every "no", most serious first, and can fix the serious ones before paying for a review.
- **It is labelled provisional everywhere.** The submission page shows it as the author's own view. The reviewer answers without reading it, and after the review the page and report show both scores and how many answers matched, so an optimistic self-check is visible.
- **The agreement with the review counts only the questions an author answers.** Answers to the review's own questions, which the self-check ignores, no longer change it.
- The checker reads the self-check like the rest of the pack: who answered and when, known questions, valid answers. Unanswered questions are a warning and count against its score; questions the software answers n/a are not counted as unanswered.
- **It leaves out the questions about the review's own work** (was the history collected, is the report readable), marked `reviewWork` in the checklist and "about the review itself" in `criteria.md`. Without that, even a perfect project's self-check could never allow GO.
- **Each answer's facts go in the row's `note`**, and the summary and page show them with each "no" and "not known".
- **Tested on the demo.** A fresh session, playing the author with no access to the answer key, did the self-check on the naive shop in about 9 minutes. It scored 18 out of 100, allowing at most NO-GO. On the questions an author can answer, it gave the same answer as the two independent reviews of that shop on 92% and 91% of them, and was stricter than they were (they scored 26), not more optimistic. Its notes led to the changes above and to clearer instructions for answers about tests never run and things outside the hand-in.
- The submission gate no longer counts a demo journey left as the template made it.

## 0.5.0 (2026-11-30): a score from 0 to 100 and a versioned checklist

### A score from 0 to 100
- **The page and the report show one score from 0 to 100** next to the verdict, in all and per area: the share of the checklist questions that apply answered yes. It reaches 100 only when every one is yes and 0 only when none is, so rounding never shows more or less than the answers.
- **The score never sets the verdict.** Both say so: one Critical problem means NO-GO at any score.
- `review-pack.mjs compare` shows both scores.

### A versioned checklist
- **Every criterion and question records the version it was added in.** The versions of the standard are listed, with what changed, at the end of `criteria.md`.
- **Retire, then remove.** A criterion or question that is no longer wanted is retired, with why and what replaces it. It stays so older reviews can still be read, but new reviews don't answer it and it doesn't count. Once a released version has retired it, it can be removed, and its ID is never used again. Nothing is retired or removed in a version already released.
- **A change in meaning gets a new ID; a change in wording is recorded.** A change of severity counts as a change too.
- **Each review is worked out against the version it records,** as that version was released: every released version is kept complete, so later rewording, a new severity or a removal can't move an older review's results or score. A new review that answers a retired question is told what replaced it.
- **`compare` works across versions.** It compares on what both versions share, and lists what only one has and what was reworded in between.
- **Software enforces the rules.** `review-pack.mjs criteria` refuses an ID that went missing, was reused, or changed without a new version. `review-pack.mjs freeze` records a released version complete (`released.json`, now holding 1.0 and 1.1), and the release workflow checks it. Recording 1.0 brought one change to light: Q-04's requirement was reworded in 1.1 (#9); it is now recorded as a revision.

### Commit messages in other languages (#7)
- **`history-scan.mjs` reads Chinese commit messages and tickets as well as English.** Its keywords are in one file per language (`history-keywords/en.json`, `zh-CN.json`), and every Chinese term gives its meaning in English. `--lang` limits the scan to some languages.
- **It warns when its keywords probably don't fit:** when more than half of at least 10 fix commits match no problem class, the report says so and suggests reading those commits or adding a keyword file.

## 0.4.0 (2026-11-30): yes/no scoring

### From contributors
- `launch-review`: `references/formal-report.md`, a guide for when the owner wants a formal report on top of the generated one. It covers an owner's page first, a document control table and revisions, one chain per problem class ending in a root cause, three checks on each control (the example fails, gets through without the control, correct code passes), a roadmap that sets the dates, a hostile read before publishing, and what to check before a report goes beyond the team. Linked from `report-template.md`; the generated report and the gates are unchanged. (#18)
- `check-data-access-rules.mjs` runs on Windows and in paths with spaces, instead of doing nothing and exiting 0. (#16)
- `npm test` runs the Node tests on Windows. (#17)

### From the contributors' issues
- **Controls are checked three ways (#9).** Q-04 asks four questions: is there a control; does a past example fail with it; does it get through without it; does correct code, near-misses included, produce no finding. The standard and the skill describe the same check, with a held-out example where possible.
- **New harness item H-14, "Tests run against what production runs" (#10).** It asks whether database-dependent code is tested in CI against the same kind of database as production, and whether tests switched off by default ever run. The standard now has 100 criteria in nine areas.
- **The main branch is recorded first (#11).** The skill fetches every remote and records which branch counted as main and its commit (`baseline`); the review is incomplete without it, and the report header shows it.
- **Report revisions (#12).** `report` records the version, the date, what changed and the skill that made it; the page and the report header show them. Reports in other languages are still being decided.

### Windows (#15)
- **The repository clones on Windows with Git's defaults.** The demo's sample-report evidence folders are named after their acceptance criterion (`AC-13/`) instead of the full test title, so the longest path fell from 221 to 110 characters. Contents are unchanged; links were updated.
- **`.gitattributes` keeps LF line endings**, and the criteria-list test ignores line-ending differences.
- **CI runs the unit tests on Windows** as well as Linux.
- The README says what to do if an older clone reports "Filename too long".

### Scoring by yes/no questions
- **Every checklist item is now a few yes/no questions**, each about one fact the inspector can see or run, and each saying what a "no" means (Critical, High, Medium or Low). They are listed in `criteria.md`.
- **The software works out the rest from the answers:**
  - each item's result: any no, does not meet; any unknown, cannot verify;
  - its severity: the most serious "no";
  - the points: one per yes, with unanswered questions counting against the total.

  A result or severity that contradicts the answers is refused; a severity may move one level only with a written reason. Two inspections that agree on the facts therefore get the same results and score.
- **The harness answer is counted on its questions**, so one failing question costs one point, not the whole item.
- **`review-pack.mjs compare`** counts how often two inspections agree, question by question, and lists every difference.
- **The gates count questions answered**, per area. The template lays out every question.
- **Missing things:** anything that should be in what was handed in and isn't is a no. **Questions that depend on another are answered by software:** when "is there an instruction file?", "is there a staging copy?", "do backups run?" or "can it be paused?" is answered no, the questions about that thing are answered n/a automatically, instead of each reviewer deciding how to treat the absence.
- **Consistency, measured.** Two fresh inspections of the same version, run independently, gave the same verdict, the same three answers and the same points, and the same answer on 197 of 203 questions (97%); with dependent questions answered by software, 198 of 203 (98%). The five remaining differences came from questions that left room for judgement (a production setup that doesn't exist yet, a claim of approval without a record, a first review, an amount type declared but not enforced, a load balancer nobody configured); their wording now settles each case. Before yes/no scoring, an independent review matched the reference on 72% of criteria.
- **An open finding linked to a failing item counts at its own severity** when that is more serious than the answers make the item. Before, a Critical finding linked to an item the answers made Medium could sit beside a GO.
- **The review page shows a result or severity that contradicts the answers**, as the checker does. Before, the page filled them in from the answers first and hid the error.
- **The demo's worked example is answered question by question.** Two items changed result, both stricter (the README doesn't name the main journeys; the load test never ran on a production-like setup), and the verdict is unchanged.

## 0.3.0 (2026-10-28): the inspection report

### The inspection report
- **Three questions, answered first and counted by software:**
  - *Is the test harness properly set up?* From the harness checklist, plus the kinds of test that would have caught each problem that came back.
  - *Are the performance tests comprehensive?* From every kind of performance test the product needs (load, repeated runs, rush, slow partner, beyond capacity, long run, page speed, production-like), each passed, failed or not run.
  - *Does the architecture review cover hidden problems?* From the nine places hidden problems usually sit, each examined or not, with what was found.
- **The report reads like an inspection:** evidence and conclusions first, then how the inspection was done (every source of evidence, used or why not, and the skills used), the results, the recommendations, the limits and the appendices. The review page follows the same order.
- **`REPORT.md` is generated** (`review-pack.mjs report`) from the same record as the page, so every inspection reads the same way; the skill no longer writes it by hand.
- **Harness recommendations from the problems that came back:** each recurring problem names the kinds of test that would catch it (unit, integration, end-to-end, visual, self-check, load, scan), each test suite has a type, and the report says which kinds to add or strengthen, with skills and tools that help (this repository's skills, Anthropic's `webapp-testing`, Superpowers' `test-driven-development`, Playwright screenshot comparison).
- **New gate counts:** sources of evidence, kinds of performance test, places hidden problems sit, test-suite types, and the kinds of test for each recurring problem. The lens files for performance and architecture carry their part (`merge` puts it in place).
- `acceptance-test`: guidance for visual checks with Playwright's screenshot comparison.
- The demo's worked example has the new records, and its written report is `demo/flash-sale/review/REPORT.md`.
- `demo/flash-sale/pilot-issues.json`: a simulated issue-tracker export for the naive version, to show how an inspection uses tickets.
- From a fresh inspection test of the naive version ([scorecard](demo/flash-sale/sample-reports/SCORECARD.md#inspection-test-28-october-2026)):
  - the report's wording stays within its evidence, and says the three answers measure thoroughness, not readiness;
  - the harness recommendations are numbered, most needed first;
  - every finding carries its evidence, location and "done when";
  - `template --stage review` lays out a reviewer's record when nothing was handed in;
  - the instructions are clearer where the reviewer had to guess.
- `demo/flash-sale/sample-reports/naive-inspection/`: that fresh inspection of the naive version (report, page and record).
- `history-scan.mjs` reads security, performance and display tickets, and no longer files a ticket as a display problem because it mentions a page or a button.
- `peak-traffic-test`:
  - the race test now exits with an error when it oversells or charges anyone twice, so CI fails;
  - the load test warns when a step mostly measured "sold out" answers;
  - the slow-partner settings work for apps with no time limit;
  - there is a command to watch the load generator.

## 0.2.0 (2026-10-28): the review standard

### Review standard
- **A fixed format for handing projects in and judging them** (`launch-review/standard/review-standard.md`):
  - a README minimum (nine items);
  - a review pack (`review-pack.json`) that renders as a one-page demo and review site with 16 sections in a fixed order;
  - four results (meets, does not meet, cannot verify, not applicable);
  - evidence grades (measured, inspected, claim only);
  - verdict rules.
- **99 criteria in nine areas** (`standard/criteria.json`, listed in `criteria.md`): reviewability, harness (tests, CI, agent instructions such as `AGENTS.md`), architecture, data and business rules, security, performance, operations, quality history, acceptance and report.
- **`review-pack.mjs`:**
  - creates a template;
  - checks a submission or a review (it refuses a verdict more favourable than the results allow);
  - renders a self-contained page that works offline.
- **`history-scan.mjs`:** reads git history (and optionally an issue export) and reports:
  - fix commits, reverts and bundled fixes;
  - recurring problem classes and code hotspots;
  - the share of AI-co-authored commits;
  - a warning when there is too little history to learn from.
- **Quality gates: software counts, not the AI.** `review-pack.mjs gate submission | worksheet | review` counts what each stage must have produced, lists exactly what is missing, and fails until nothing is:
  - checker errors, journeys with evidence, and evidence files that exist;
  - saved text evidence with no real email addresses or keys (at hand-in; it says what it found without printing it);
  - the README's nine items and its link to the review page (at hand-in);
  - per area, mandatory criteria with a result (the worksheet can be split per lens and merged with `merge`; `status` shows progress);
  - open Critical and High findings listed as blockers, each blocker with a card, and Must acceptance criteria with a result;
  - every scanner rule that fired, reported as a finding or dismissed with a reason (new `scans` field; the database-rules check names a rule for each finding so it is counted too).
- **The verdict ceiling counts open findings**, not only failing worksheet rows: an open Critical (or an unaccepted High) means NO-GO even if no row points at it.
- **An owner-first review page:** the verdict comes with a to-do list (who, how big, when), what would happen if the app launched anyway, decisions only the owner can make, and an estimate. Every count on the page is computed from the data, and technical terms are explained where they first appear.
- **Criterion D-13** "Real payments work end to end", and H-08 now names malformed input and restarts.
- **`docs/hand-in-guide.md`:** the standard in plain words, for the person handing a project in.

### Skills
- **`prepare-review`** (new, for the author): writes the README's nine items and the review pack, with demo journeys shown by screenshots taken in a real browser, and runs the submission gate. It doesn't judge the project; `launch-review` does.
- `launch-review`:
  - checks the author's review pack first, and hands back an incomplete one with the missing items listed;
  - reviews the quality history: root cause, automatic control and agent rule for each recurring problem;
  - has a fifth lens, the harness;
  - fills in the worksheet and renders the review page alongside `REPORT.md`;
  - runs a gate after each stage, and offers a focused review for narrow questions (just the architecture, the `AGENTS.md`, recurring bugs);
  - records what became of every scanner hit, and gives the Lighthouse command for page speed on phones.
- `peak-traffic-test`: **fixed a counting bug in the race test.** Accepted clicks were also counted as rejected (the round-2 sample report says 1,998 rejected; the right number is 1,900). Each response now lands in exactly one bucket, and the summary flags a problem if the buckets don't add up to the clicks sent.
- `acceptance-test`: the report skips demo journeys tagged `@journey`.

### Safety and housekeeping
- **Review other people's code somewhere you can throw away.** A review installs the project's packages and runs its app and tests. `launch-review` now warns before doing that on a machine with real keys or data when the project isn't the user's own; the README and the client playbook say the same.
- **Hand-ins use test data only.** `prepare-review` and the hand-in guide say so, and the hand-in gate checks saved text evidence. Screenshots still need a person to look at them.
- **The README says what a review costs** in time and usage allowance, measured in our tests.
- **CI's demo job runs on Ubuntu 24.04.** `ubuntu-latest` moved to Ubuntu 26.04, where Playwright 1.56 can't install Chromium.
- **`AGENTS.md` for this repository** (with `CLAUDE.md` pointing to it): how to test, the rules that must not be broken, and lessons from past problems.

### Demo
- `demo/flash-sale/review/`: the fixed version handed in and judged under the standard. All 95 criteria that apply have a result. It records six kinds of problem that came back across three reviews, five problems introduced by fixes, and the verdict NO-GO.
- The demo README has the nine-item Review section; the acceptance suite's ports are configurable (`APP_PORT`, `PAYMENT_PORT`).
- **Skill and reading tests** ([scorecard](demo/flash-sale/sample-reports/SCORECARD.md#skill-and-reading-tests-27-october-2026)):
  - 16 of 16 requests started the right skill;
  - two rounds of reading tests by role;
  - an author test of `prepare-review`;
  - two independent reviewer tests: 72% agreement with the reference review on the fixed version, and 19 of 20 planted problems on the naive one.

## 0.1.0 (2026-10-26): first public release

### Core lessons
- **The release gate** (`docs/release-gate.md`): the project's core lessons on one page. It covers three principles, the seven questions every review must answer, a definition of ready, how to run the gate, and the evidence from the demo.

### Skills
- **launch-review**: a pre-launch review of security (OWASP Top 10:2025, API and LLM risks, Supabase/Firebase/Next.js/Stripe pitfalls), architecture and data integrity, performance and operations, ending in a GO / GO WITH CONDITIONS / NO-GO verdict.
  - Judges the evidence, not the author or the tool: claims like "tests pass" are verified, and an independent review is recommended when the reviewer also wrote the code. Starts from the author's submission pack when there is one, but verifies it.
  - Scanner runner: Gitleaks, OSV-Scanner, Semgrep with our own rules, optional Trivy.
  - Supabase RLS / Firebase rules checker and live header checker.
  - Severity rubric, report template, and a guide for running client engagements.
- **peak-traffic-test**: turns business numbers into a target load.
  - Staged k6 load test with a smoke mode and a per-step verdict.
  - Oversell race test that understands orders awaiting payment confirmation.
  - Peak-traffic anti-pattern catalogue and Semgrep rules.
- **acceptance-test**: criteria-first acceptance testing with Playwright.
  - Every test runs 3× without retries; flaky results are reported as FLAKY.
  - Criteria-by-criteria evidence matrix with screenshots and a sign-off sheet.
  - Templates for client projects.
- Installs as the `launch-readiness` Claude Code plugin.

### Demo and validation
- A flash-sale demo app in a naive version (20 planted issues, answer key) and a fixed version, with full sample reports for three review rounds.
- Scorecard: the naive review found 19 of 20 planted issues plus an unplanted crash. Two fix-and-re-review rounds show what each layer of checks catches.

### Project
- MIT licence, contributing guide, security policy, code of conduct.
- CI: script unit tests, Semgrep rule fixtures, the demo oversell race and acceptance suite.
- Release workflow: publishes a GitHub release with notes taken from this changelog.
