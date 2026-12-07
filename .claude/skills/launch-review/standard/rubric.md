# Grading rubric

How a project is graded under review standard 1.2. This page is generated from the checklist by `scripts/review-pack.mjs rubric`, so its numbers always match it; edit `criteria.json`, not this file. Every question is listed in [criteria.md](criteria.md), and the full method is in [review-standard.md](review-standard.md).

## In one minute

- A review asks **213 yes/no questions**, grouped into 101 checklist items in 9 areas. Each question is about one fact the reviewer can see or run.
- **The score** is the share of the questions that apply answered yes, from 0 to 100.
- **The verdict** (GO, GO WITH CONDITIONS or NO-GO) comes from how serious each "no" is, not from the score. One Critical problem means NO-GO at any score.
- The reviewer only answers the questions. Software works out the results, the score and the most favourable verdict allowed, so two reviews that agree on the facts get the same score and verdict.

## 1. The answers

| Answer | When | What it counts for |
|---|---|---|
| Yes | The fact holds, and the reviewer saw, read or ran it. | One point. |
| No | It doesn't hold, or what it asks for is missing. | No point, and the item fails. |
| Not known | The reviewer couldn't check it, and says what is needed. | No point; the item can't be verified. |
| Doesn't apply | It is not relevant to this product, with the reason. | Left out of the score. |

Some questions depend on another one ("is there an instruction file?"). When that one is answered no, the software answers the questions that depend on it "doesn't apply", so two reviewers can't treat the same absence differently. 19 questions work this way.

## 2. How serious a "no" is

Every question says in advance how serious a "no" is. Nobody decides it during the review.

| A "no" is | Meaning | Questions |
|---|---|---|
| **Critical** | Can be triggered now by an ordinary user or outsider, or happens on its own at launch, and causes a data breach, lost money, a takeover or the main flow going down. | 20 |
| **High** | Serious harm, but needs particular conditions (a signed-in attacker, a slow partner, peak traffic), or harms one user at a time. | 47 |
| **Medium** | Weakens defences or degrades the service; the harm is limited or unlikely. | 98 |
| **Low** | Housekeeping, extra defence, future risk. | 48 |

A reviewer may move an item one level up or down for this product (for example, very sensitive data), only with the reason written down.

## 3. From answers to each item's result

- Any **no**: the item **does not meet** the standard, at the severity of its most serious "no".
- Otherwise, any **not known**: it **cannot be verified**. This is not a pass.
- All **doesn't apply**: it is **not applicable**.
- Otherwise, every answer is yes: it **meets** the standard. That also needs good enough evidence: each item names the weakest evidence that can show it is met (see section 7).

## 4. The score

**Score = questions answered yes ÷ questions that apply × 100**, rounded. It reaches 100 only when every answer is yes, and 0 only when none is, so rounding never shows more or less than the answers.

- **The questions that apply** are those of the items required at the project's risk tier (section 6), less those answered "doesn't apply".
- A question left unanswered, or answered "not known", earns nothing, so skipping a question can't raise the score.
- Each area gets its own score in the same way.

**Example.** In the demo's worked example, 115 of the 188 questions that apply are answered yes: 115 ÷ 188 × 100 gives a score of **61**. Its verdict is NO-GO, because 3 open problems are Critical or High.

**There is no pass mark.** The score shows how much of the checklist the project meets; the verdict decides whether it can be delivered.

## 5. The verdict

The software works out the most favourable verdict the answers and the open problems allow, and refuses a more favourable one.

| If the review has… | The verdict can be at most |
|---|---|
| any item that fails at **Critical**, or any open Critical problem | NO-GO |
| any item that fails at **High**, or any open High problem, unless the owner accepts it in writing (never at risk tier 3) | NO-GO |
| any required item that can't be verified or has no answer | GO WITH CONDITIONS, each listed as a condition or blocker |
| a High problem the owner accepted in writing (risk tiers 1 and 2 only) | GO WITH CONDITIONS |
| none of the above, and every Medium and Low problem has an owner and a date | GO |

The reviewer may always choose a stricter verdict, for example NO-GO because the main flow was never tested, and says why.

## 6. Risk tier: which items count

The owner and the reviewer agree the risk tier at the start. Items marked for a higher tier are recommended but not counted.

| Tier | What it means | Items required | Questions, at most |
|---|---|---|---|
| **1** | Low risk: an internal tool or prototype, no personal data, no money. Most problems can be fixed after launch. | 37, plus up to 7 that depend on features the product has (accounts, payments and so on) | 94 |
| **2** | Standard risk: real users with accounts or personal data, or payments through a hosted checkout. Critical problems block launch; High ones block unless the owner accepts them in writing. | 72, plus up to 21 that depend on features the product has (accounts, payments and so on) | 200 |
| **3** | High risk: the app takes payments itself, holds sensitive data, or launches with a big rush. Every Critical or High problem blocks launch, and backups, alerts and an on-call person must be shown. | 79, plus up to 22 that depend on features the product has (accounts, payments and so on) | 213 |

## 7. Evidence

| Grade | What it means | Can it show an item is met? |
|---|---|---|
| **A** | The reviewer ran, reproduced or measured it. | Yes |
| **B** | The reviewer inspected the thing itself: the code, the settings, the screen. | Yes, for the 60 items that accept it |
| **C** | Someone's statement only, including the author's. | Never |

## 8. The 9 areas

| Area | What it asks | Items | Questions | A "no" is Critical or High |
|---|---|---|---|---|
| **R** Reviewability | Can a reviewer start work from the README alone? | 9 | 23 | 2 |
| **H** Harness | Will the next change, by a person or an AI agent, keep the project correct? | 15 | 32 | 1 |
| **A** Architecture | Is the structure sound for the agreed requirements? | 12 | 26 | 10 |
| **D** Data and business rules | Can the data become wrong? | 13 | 24 | 13 |
| **S** Security | Who can do what, and can anything leak? | 15 | 35 | 25 |
| **P** Performance | Will it hold the expected traffic and stay correct? | 10 | 22 | 6 |
| **O** Operations | Will we see problems, and can we recover? | 10 | 22 | 9 |
| **Q** Quality history | What has gone wrong before, and is it fixed for good? | 9 | 16 | 0 |
| **U** Acceptance and report | Does it do what we agreed, and can the owner understand the result? | 8 | 13 | 1 |

## 9. The three questions on the first page

Before the details, a review answers three questions, counted by software from the record: everything done is **Yes**, at least half is **Partly**, less than half is **No**.

- **Is the test harness properly set up?** The tests, automatic checks and AI-agent instructions that stop the next change, by a person or an AI agent, from breaking something or bringing an old bug back.
- **Are the performance tests comprehensive?** Whether every kind of performance test this product needs was run. Whether the app passed each one is shown beside it.
- **Does the architecture review cover hidden problems?** The places where problems usually hide from tests: two things at once, restarts, settings, time and the rest. The review looks in each and says what it found there.

These answers measure how complete the testing and the inspection are, not whether the app is ready: the verdict says that.

## 10. Before handing in: the self-check

The author can answer the same questions before the review (the `prepare-review` skill does it with `review-pack.mjs selfcheck`), except the 14 about the review's own work, such as "is the report readable", which only a review can answer. The result is a provisional score and the most favourable verdict those answers would allow, so the obvious "no" answers get fixed first. It is clearly labelled as the author's own view: the reviewer answers without reading it, and the review shows how far the two agreed.

## 11. Versions

The checklist is versioned so that reviews made at different times stay comparable. Every item and question records the version it was added in. One no longer wanted is retired, with why and what replaces it, and later removed; its ID is never used again. A review is graded against the version it records, so its score doesn't move when the checklist changes.

| Version | Date | What changed |
|---|---|---|
| 1.0 | 2026-10-28 | First version: checklist items in nine areas, each judged meets, does not meet, cannot verify or not applicable. |
| 1.1 | 2026-11-30 | Each item is judged by yes/no questions, and software works out its result, severity and points. Added H-14, tests run against what production runs. Q-04 checks a control three ways. |
| 1.2 | 2026-12-03 | Added H-15, every fix reaches the release branch. |

Retired so far: 0. Removed so far: 0. The details are at the end of [criteria.md](criteria.md#versions-of-the-standard).

