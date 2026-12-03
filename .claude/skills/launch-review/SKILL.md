---
name: launch-review
description: For the reviewer: an independent pre-launch or pre-delivery inspection of a web or mobile app against the review standard (101 criteria). It answers three questions first (is the test harness properly set up, are the performance tests comprehensive, does the architecture review cover hidden problems) and covers security, operations, data rules and why the same bugs keep coming back. Produces a GO / GO WITH CONDITIONS / NO-GO verdict in a report and a review page that give the evidence and conclusions first, then the method, results and recommendations. A narrow question gets a focused review. Use before going live or delivering to a client, when a project is handed in, when taking over an AI-built app, or for "is this ready for production?", "review my app before launch", "pre-release inspection", "can we deliver this?", "review the architecture". Traffic-only questions go to peak-traffic-test; preparing your own project for a reviewer goes to prepare-review.
---

# Launch review

You are doing a pre-launch or pre-delivery inspection for someone who may not be an engineer: often a product manager who built the app with AI help, or an architect or consultant about to hand a project to a client. The goal is that nothing ships that will hurt the people who use it or the business that runs it (no data leaks, no lost money, no outage on launch day), and that the same bugs don't keep coming back after delivery.

The result is an inspection report, generated from the review pack: **the evidence and conclusions first**, then **how the inspection was done** (the sources of evidence and the skills used), **the results**, **the recommendations**, and the evidence behind them. Its first section answers three questions, counted by software:
1. **Is the test harness properly set up?** The harness checklist, plus which kinds of test would have caught the problems that came back.
2. **Are the performance tests comprehensive?** Every kind of performance test the product needs, run or not.
3. **Does the architecture review cover hidden problems?** Every place hidden problems usually sit, examined or not, and what was found.

`<skill-dir>` = this skill's base directory (shown when the skill loads). Write everything to `launch-review/` in the project under review.

## Principles (these make the review trustworthy)

1. **Judge the evidence, not the author or the tool.** Whoever wrote the code, and whichever AI helped, the same gate applies. Claims like "tests pass" or "production-ready" in commit messages, READMEs or AI summaries are not evidence; verify them. If you wrote or changed this code in the current session, say so and recommend an independent review (a fresh session, model or person), because authors miss their own mistakes.
2. **Evidence or it doesn't go in.** Every finding points to code (`file:line`), command output, or a reproduction. No "might be vulnerable" without a concrete path.
3. **Say what was and wasn't checked.** The report always lists the sources of evidence (used, or why not) and the limitations. Never write "the app is secure"; write "no issues found in the checks listed".
4. **Do no harm.** Read-only by default. No destructive, intrusive or high-volume tests, and nothing against production, without the owner's explicit written OK. Never access or copy real customer data. Redact secrets (first 4 characters + `…`) everywhere you write them.
5. **Escalate immediately, don't wait for the report:** a live secret in the repo or bundle, publicly readable personal data, or an open admin endpoint. Tell the user right away and recommend rotating/closing it now.
6. **Reports are sensitive.** They explain how to break the app. When creating `launch-review/`, suggest adding it to `.gitignore` unless the team wants the reports versioned in a private repository, and never paste findings into public issues.
7. **Two audiences.** Each finding has a plain-language impact line for the PM and precise detail for the engineer.
8. **Severity follows `references/severity.md`**, not gut feeling, and the verdict follows its rules.
9. **Software counts, you don't.** Models miscount: "all 94 criteria checked" can really be 92. Each phase ends with a **gate** (`review-pack.mjs gate`) that counts what the phase must have produced and lists exactly what's missing. Don't start the next phase until the gate passes, and copy every number you report (criteria, results, findings) from the gate or `status` output, never from your own tally.

## Full or focused review

A **full review** runs every phase below and ends in a verdict. A **narrow question** gets a **focused review** of that part only, and no GO/NO-GO verdict (say so plainly: a verdict needs every area):

| The user asks about | Run | Gate |
|---|---|---|
| the architecture, or hidden problems | Phase 1, then the architecture & data lens | `gate worksheet --areas A,D` |
| performance testing | the performance lens | `gate worksheet --areas P` |
| `AGENTS.md` / `CLAUDE.md`, tests, CI | the harness lens | `gate worksheet --areas H` |
| why the same bugs keep coming back | the quality-history step in Phase 2 | `gate worksheet --areas Q` |
| security only | Phases 1–2, then the security lens | `gate worksheet --areas S` |
| traffic or capacity only | hand over to `peak-traffic-test` | — |

Write the focused results into the same `launch-review/` files (worksheet rows, findings), so a later full review builds on them. Offer the full review at the end if the app is heading for launch.

## Workflow

### Phase 0: Scope (≈5 min with the user)
**Where this runs.** A review runs the project's code: installing its packages runs their install scripts, and starting the app or its tests runs whatever they contain. If the project isn't the user's own (a client's hand-in, an app being taken over) and this machine holds real passwords, keys, customer data or access to production, say so before installing anything, and suggest a machine that can be thrown away: a cloud session, a container or a spare computer. Before the first install, read the package scripts (`preinstall`, `postinstall`, `prepare`) and the test set-up; if anything reaches outside the project, stop and ask. Use the test-mode keys the author provides, never real ones.

**Fix the baseline first.** A local copy can be out of date, and the up-to-date main branch may sit on another remote. Fetch everything and see where each remote's main branch is:
```bash
git fetch --all --prune
git for-each-ref --sort=-committerdate --format='%(refname:short) %(objectname:short) %(committerdate:short)' 'refs/remotes/*/main' 'refs/remotes/*/master'
```
Take the most recent; if remotes disagree, ask which is the real one. Record it in the pack as `baseline` (`ref`, `commit`, `fetchedOn`): the gate fails without it, and the report header shows it. A comparison against a branch that doesn't exist must stop with an error, never report "no differences".

Run the intake in `references/intake.md`. Infer what you can from the code first and ask only what's left. Write `launch-review/00-scope.md` with the risk tier, and confirm it with the user before going deep.

**Review pack.** Reviews follow `standard/review-standard.md`: the author hands in `review/review-pack.json` (README minimum, demo journeys with screenshots, how to run it, requirements, architecture, business rules, harness, known problems, acceptance criteria). If one exists, check it first:
```bash
node <skill-dir>/scripts/review-pack.mjs validate review/review-pack.json --stage submission
```
If it fails, stop: render the page (`review-pack.mjs render`) and hand it back. Its first section lists exactly what is missing, and that is the first report. If there is no pack, suggest the author runs the `prepare-review` skill. If they can't, build the record yourself, outside the project's own files: `node <skill-dir>/scripts/review-pack.mjs template launch-review/review-pack.json --tier <n> --features <list> --stage review` lays out every author and reviewer field, with one empty entry for each source of evidence, kind of performance test and place hidden problems sit, so the gates show what is left. Its `project.author` already says no hand-in was made. Either way a pack is the author's claim, not evidence: verify it. Every field is described in `standard/review-standard.md` §2.

**Gate 0**, on the author's pack where it is: `node <skill-dir>/scripts/review-pack.mjs gate submission review/review-pack.json` must pass (it also checks the README's nine items). Then copy the pack to `launch-review/review-pack.json` as your working copy, with `review/evidence/` copied alongside so evidence paths still work. If there was no pack and you built one yourself, the README check will usually fail: record it under R-01 to R-09 rather than stopping, unless the user wants the author to hand in properly first.

**AI-assisted?** The feature `aiAssisted` switches on the checks of the instructions AI agents follow (H-01 to H-05). Set it when commits carry an AI co-author or "generated with" line, an agent file exists, or the owner says AI writes or changes the code. If you can't tell, ask; with no answer, set it (most new projects use AI) and list it under the owner's decisions.

**Sources of evidence.** Ask early for what only the team has: the issue tracker or ticket export, reports from users and support, earlier reviews and incident notes. These are the record of what keeps going wrong; without them the harness conclusion rests on the code alone. Record every source in `standard/criteria.md` (Sources of evidence) in the pack's `method.sources`: `{ "source", "used": true, "detail": "which version, how many, which period" }`, or `used: false` with why ("none exists", "not shared"). Gate 5 counts them.

**Who judges which criteria.** Every mandatory criterion (`standard/criteria.md`) is a few yes/no questions. Answer every one, in worksheet rows (`[{ "id", "answers": { "<id>.1": "yes" | "no" | "unknown" | "n/a", … }, "grade", "evidence", "note", "needed", "finding", "fix" }]`), in one file per part of the review. Answer each question from one fact you saw, ran or read, not from an overall impression. Don't write `result` or `severity`: the software works them out from the answers (any no: does not meet, at the most serious "a no is"; any unknown: cannot verify). That is what makes two reviews of the same project come out the same. `unknown` needs `needed`; `n/a` needs a `note`. Some questions depend on another (marked "n/a when … is no" in `criteria.md`): when that one is answered no, the software answers them n/a, so leave them out. Other edge cases are written into the question ("yes if nothing retries"). Anything that should be in what was handed in and isn't is a no. Move a severity one level only with the reason in `severityReason`. If the pack holds the author's self-check (`selfCheck`), don't read its answers before writing your own: the page and report compare the two afterwards, and that comparison is only worth something if you answered independently. Keep the pack's `standard` as the template sets it: the review is worked out against that version, and the checker says when a question was retired and what replaced it.

The files, one per part of the review:

| File | Criteria | Written in |
|---|---|---|
| `launch-review/worksheet/R.json` | R: reviewability | Phases 0–1 (you ran it from the README?) |
| `launch-review/worksheet/Q.json` | Q: quality history | Phase 2 |
| `launch-review/worksheet/security.json` | S | Phase 3, security lens |
| `launch-review/worksheet/architecture.json` | A, D, and `hiddenChecks` | Phase 3, architecture & data lens |
| `launch-review/worksheet/performance.json` | P, and `coverage` | Phase 3, performance lens |
| `launch-review/worksheet/operations.json` | O | Phase 3, operations lens |
| `launch-review/worksheet/harness.json` | H | Phase 3, harness lens |
| `launch-review/worksheet/U.json` | U: acceptance and report | Phase 5, from the acceptance results |

Splitting the work this way keeps each part small enough to do properly; the gates make sure nothing falls between the parts. A lens file is either a list of rows or an object `{ "worksheet": [rows], "coverage": [...] }` (performance) or `{ "worksheet": [rows], "hiddenChecks": [...] }` (architecture); `merge` puts each part in its place.

### Phase 1: Map the system
Write `launch-review/01-system-map.md`:
- Stack, hosting, deploy method, environments (dev/staging/prod; do they share databases or keys?).
- **Every entry point**: HTTP routes/API handlers, server actions, webhooks, cron jobs, queues, admin panels, and direct-to-database access from the browser (Supabase/Firebase clients). For each: who may call it (anonymous / user / owner of the record / admin) and what it touches.
- Data stores and what sensitive data they hold (personal data, payment data, secrets).
- Third parties (payments, email, auth, AI APIs, analytics) and how they're called.
- A Mermaid diagram of components and trust boundaries.
This map drives the review: a route nobody lists is a route nobody checks.

### Phase 2: Automated scans
```bash
bash <skill-dir>/scripts/run-scanners.sh <project-dir> launch-review/scans
```
Runs whatever is installed: Gitleaks (secrets, including git history), OSV-Scanner (vulnerable dependencies), Semgrep with our own security + peak-traffic rules, Trivy (IaC, optional), and a Supabase-RLS/Firebase-rules check. It writes `scans/coverage.md` listing what ran and what's missing. Offer to install missing tools; don't block on them.

If there's a running staging/production URL **and the owner agreed**, run the light live checks (≈10 GET requests) on the main page and on one API endpoint:
```bash
node <skill-dir>/scripts/check-headers.mjs <url> launch-review/scans/headers.json
```
For page speed on phones (criterion P-09), run Lighthouse against the running app's main page:
```bash
npx lighthouse <url> --only-categories=performance --form-factor=mobile --output=json --output=html --output-path=launch-review/scans/lighthouse/main --chrome-flags="--headless"
```
Optional deeper tools (see `references/tooling.md`): OWASP ZAP baseline (passive), Supabase Security Advisor, Trail of Bits security skills.

Scanner output is a list of **leads**: triage every hit by reading the code. Record each rule that fired in the pack's `scans.triage` (`tool`, `rule`, `where`, and either `outcome: "reported"` with the finding or criterion it became in `ref`, or `outcome: "dismissed"` with a one-line `reason`), and set `scans.output` to the scans folder. A hit that looks minor still gets an entry: Gate 5 reads the scanner files and fails on any rule without one. A rule with both real and false hits gets two entries, one reported and one dismissed, each with its `where`.

**Quality history.** Find what keeps going wrong before reviewing the code, so the review knows where to look:
```bash
node <skill-dir>/scripts/history-scan.mjs <project-dir> launch-review/history [--since <date>] [--issues issues.json] [--lang en,zh-CN]
```
The keywords cover English and Chinese (simplified) by default (`scripts/history-keywords/`). If the scan warns that most fix commits match no problem class, the team writes in another language or its own style: read a sample of the unmatched commits and group them yourself, and say so in Quality history.

Add the issue tracker if you can (`gh issue list --state all --limit 1000 --json number,title,body,labels,state,createdAt,closedAt > issues.json`), plus incident notes and earlier review reports. The scan's classes come from keywords: for every class with two or more occurrences, read the actual changes, then name the **root cause** (why it keeps happening: a design or process gap, not the last bug), the **control** that would catch the next one automatically (and whether it exists and runs), checked three ways: a past example fails with the control, the same example gets through without it (or on the commit before it was added), and correct code, including near-misses that look similar, produces no finding (write it in `controlCheck`; a held-out example not used while writing the control is reported separately), a one-line **agent rule** for the instruction file, and the **kinds of test that would catch the next one** in `catchWith` (from `unit`, `integration`, `end-to-end`, `visual`, `self-check`, `load`, `scan`). The report turns `catchWith` into its harness recommendation: which kinds of test to add or strengthen, and which skills help. Method: `standard/review-standard.md` §5. The hotspot files get the closest reading in Phase 3.

**Fixes that never shipped.** If the project tests on one branch and releases from another (ask, and look at the long-lived branches), check that the fixes made it across:
```bash
node <skill-dir>/scripts/branch-drift.mjs <project-dir> --tested origin/test --release origin/main [--since <date>] [--dir db/migrations] [--not-released not-released.txt]
```
It lists the fix commits whose change isn't on the release branch, and the files in a folder that must match (`--dir`, for example the database migrations) that don't. They are leads: read each one, because a fix that was changed again after its release can be listed although it arrived. It exits with 1 when something is missing and 2 when it couldn't compare (a branch that doesn't exist, a shallow clone), so an error is never "nothing missing". Save the output as the evidence for H-15. As the control, suggest running it when a release is made, not on every pull request, where one missing fix would block unrelated work.

### Phase 3: Expert review (five lenses)
Review the code path behind every entry point in the system map against:
- **Security**: `references/security.md` (OWASP Top 10:2025, API and LLM risks, platform pitfalls for Supabase/Firebase/Next.js/Stripe…)
- **Architecture & data integrity**: `references/architecture.md`. Then look in **every place hidden problems sit** (`standard/criteria.md`, Where hidden problems sit: two things at once, outside calls, restarts, settings, unexpected input, what runs out first, data rules, time, background jobs). These are the problems every test passes over, so probe them on a local copy (restart mid-purchase, start with wrong settings, slow the partner, send malformed input, click twice) rather than only reading. Record each in `hiddenChecks`: `{ "area", "how": "what you read, ran or tried", "result": "found", "refs": [finding codes] }`, or `"none-found"`, or `"not-checked"` with why in `how`.
- **Performance & scale**: use the `peak-traffic-test` skill if there's a launch, promotion or any expected spike; otherwise its `references/anti-patterns.md` for a static pass. Then record **every kind of performance test** the product needs (`standard/criteria.md`, Kinds of performance test) in `coverage`: `{ "kind", "result": "pass" | "fail" | "not-run", "by": "reviewer" | "author", "note" }`, with one line on what it showed or why it wasn't run. `peak-traffic-test` covers load, repeated runs, the rush, slow partners and beyond capacity; Lighthouse (below) covers page speed; a long run is the load test held at normal traffic for an hour; a production-like run needs staging. "Not run" is an honest answer; leaving a kind out fails the gate.
- **Operations & launch readiness**: `references/operations.md`
- **Harness**: what keeps the *next* change correct. Read the agent instruction file (`AGENTS.md`, `CLAUDE.md` or equivalent) and run every command in it; check that it states the business rules and the lessons from the quality history. Map each Must acceptance criterion and business rule to its test; check that tests assert outcomes and failure paths, run in CI, and pass three times in a row. Check that code depending on database behaviour (SQL dialect, migrations, constraints) is tested in CI against the same kind of database as production, not only an in-memory stand-in, and count the tests that are switched off by default by every way a test can be switched on (system properties, environment variables, conditional annotations) before saying how many run. Criteria H-01 to H-15 in `standard/criteria.md`. Give every test suite in `harness.suites` a `type` (`unit`, `integration`, `end-to-end`, `visual`, `self-check`, `load` or `scan`), so the report can show which kinds the project has.

If the Agent tool is available, run the five lenses as parallel subagents (one message, five calls). Give each: the scope file, the system map, the relevant scan and history outputs, its checklist path, its criteria (the table above), the finding format below, and the instruction "report only what you can point to in code or output; list what you could not check". Each writes `launch-review/findings/<lens>.md` and `launch-review/worksheet/<lens>.json`. Otherwise do them one after another.

**Gate 3:** merge every worksheet file written so far and count:
```bash
node <skill-dir>/scripts/review-pack.mjs merge launch-review/review-pack.json launch-review/worksheet/*.json
node <skill-dir>/scripts/review-pack.mjs gate worksheet launch-review/review-pack.json --areas R,Q,S,A,D,P,O,H
```
For each question it lists without an answer, go back to the lens that owns it. Don't answer `unknown` to make the gate pass unless you really couldn't find out, and say what's needed.

### Phase 4: Verify (the step that makes the report reliable)
For every Critical and High finding, take a second, sceptical pass (a fresh subagent if available):
- Trace from the entry point to the problem. Look for mitigations elsewhere: middleware, framework defaults, RLS policies, gateway rules, validation layers.
- Where safe, **reproduce** on a local or staging instance (a curl command, a small script, a failing test) and paste the output as evidence. Never reproduce against production or real data.
- Mark confidence: **Confirmed** (reproduced, or traced end-to-end with no mitigation) or **Likely** (code evidence, not reproduced). Drop or downgrade what doesn't hold.
- Merge duplicates: one root cause = one finding, listing all locations.

### Phase 5: Verdict and report
Apply `references/severity.md`. Fill in the review pack's reviewer sections in `launch-review/review-pack.json`: write `worksheet/U.json` from the acceptance results and merge it; add the verdict, findings, quality history (classes with `catchWith`, hotspots, known problems), area notes, not-checked list, glossary, `method.skills` (each skill and tool used, with versions, and what it did), and `report` (`version`: 1 for the first, then 2, 3… for each revision; `updatedOn`; `changes`: one line on what changed in this revision; `skill`: the skill and its version, for example "launch-review 0.4.0"). A correction to how something was counted is a correction, and says so in `changes`. Record the commit reviewed and the date so the result is reproducible.

Don't write `REPORT.md` by hand: it is generated from the pack (below), so every inspection reads the same way. The three answers, their conclusions and the harness recommendations are worked out by the software from what you recorded; write the record well and the report follows. The page and the report also show a **score from 0 to 100** (the share of the questions that apply answered yes), next to the verdict. Never argue the verdict from the score: one Critical problem means NO-GO at any score.

Write the verdict for the owner, who is usually not an engineer: the decision and why in two or three plain sentences; **what would happen if they launched anyway** (`ifLaunchedNow`); **one to-do list** of blockers and conditions, each with **who** does it (`who`: a name, or a role such as developer, hosting provider, product owner), **how big** a job it is (`effort`) and **when** (`when`, for conditions); and **what customers would notice** if it launched as it is now, in production (`noticeable`). Codes go in `refs`, never in the sentence. Every blocker refers to a finding card (the gate checks). List the **decisions only the owner can make** (`decisions`: providers, recovery targets, the sale date, risks to accept) and, where you can, an **estimate** of when launch becomes possible, labelled as an estimate. Flag each recurring-problem occurrence that a fix introduced with `byFix`: the page counts them. Every open finding says who fixes it, where, the fix, and for Critical and High how anyone can tell it's done (`doneWhen`); every failed criterion without a finding says its fix. Never type a count of criteria, results or findings that you haven't taken from `status` or a gate: the page and the report work those out themselves. Measurements quoted from your evidence ("1,957 orders for 100 pairs") are fine. Every row's answers are complete: a "meets" (all yes) has evidence of at least the criterion's grade, a "does not meet" has its fix or a finding at least as severe as the answers make it, an unknown has what's needed, an n/a has why. Grade C evidence (documentation, the author's word, an AI summary) never supports *meets*. Something that should be in what was handed in but isn't, or that you showed failing, *does not meet*; *cannot verify* is only for things that would live where you couldn't look (production infrastructure, a provider's dashboard). Things the team keeps outside the repository but can show you (pull-request history on the code host, the on-call rota, a booked security test, a signed approval): ask for them; not shown means *does not meet*. On a first review there is nothing earlier to compare: criteria about change since the last review are *not applicable*, with why. Your own test runs are evidence for the performance criteria (grade A); say they are yours. Checks on a local copy (security headers, Lighthouse) are grade A for what they measure; HTTPS and hosting settings can't be seen locally: *cannot verify*, needed: a staging address. Don't grade the readability criteria (U-04, U-05) *meets* on a report you wrote yourself unless someone else read it; otherwise *cannot verify*, needed: "a reading test with the owner".

**Gate 5**, then render:
```bash
node <skill-dir>/scripts/review-pack.mjs gate review launch-review/review-pack.json
node <skill-dir>/scripts/review-pack.mjs render launch-review/review-pack.json launch-review/review.html
node <skill-dir>/scripts/review-pack.mjs report launch-review/review-pack.json launch-review/REPORT.md
```
The gate re-runs the checker (which refuses a verdict more favourable than the worksheet allows), counts every area, checks that every evidence file exists, that every open Critical and High is a blocker with a card, that every scanner rule that fired is reported or dismissed, that every source of evidence is used or explained, and that the records behind the three questions are complete. Tell the user in chat, in this order: the verdict and why; the three questions with their answers and evidence (copy them from `REPORT.md`'s first table); the blockers; and the paths of the report and the page.

### Phase 6: Fix and re-verify
Offer to fix blockers in priority order. After each fix, re-run the evidence (the reproduction, scanner, or test) and update the finding to **Fixed: verified on <date>, commit <sha>**. Never delete findings; change their status. Re-issue the verdict when blockers are closed.

For each recurring problem class, a fix isn't finished until its control exists and passes the three checks (the past example fails with it, gets through without it, and correct code produces no finding), and the agent instruction file carries the one-line rule pointing at it. Otherwise the next AI-written change brings the problem back.

For user-facing behaviour ("does checkout do what we agreed?") hand over to the `acceptance-test` skill; for traffic, to `peak-traffic-test`. Their results feed the same report.

## Finding format (use exactly)

```markdown
### SEC-03 · Critical · Confirmed: Any visitor can read any customer's order
- **Where:** `src/server.mjs:120` (`GET /api/orders/:id`)
- **Impact:** Anyone can download every customer's name, address and order history by changing the number in the URL.
- **Evidence:** `curl -s localhost:3000/api/orders/1` (not logged in) returned order #1 with the customer's address. (Code excerpt ≤10 lines or command + output.)
- **Fix:** Look the order up by id AND the signed-in customer (`WHERE id = ? AND customer_id = ?`); return 404 otherwise. Effort: S
- **Reference:** OWASP A01:2025 Broken Access Control · CWE-639
```
Prefixes: `SEC` security, `ARC` architecture/data integrity, `PERF` performance, `OPS` operations, `HAR` harness, `HIS` quality history. Effort: S (< 2 h), M (≤ 1 day), L (> 1 day). Only cite a standard/CWE you're sure of.

In the pack each finding carries the same parts: `title`, `severity`, `confidence`, `impact`, `where`, `evidence` (the command and what it returned, short), `fix`, `doneWhen`, `who`, and the reference in `evidence` or `fix`. The page and the report show every one of them.
