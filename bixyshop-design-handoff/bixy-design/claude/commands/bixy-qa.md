---
description: Full BixyShop design QA. Compare every page and DS component with the approved design and keep fixing until 100% match
argument-hint: [all | screen-id[,screen-id] | ds]
---
Run the BixyShop design QA. Scope: `$ARGUMENTS` (empty means all). The goal is a 100% match with the approved design. Do not stop before it, and do not lower the bar.

1. Read `bixy-design/CLAUDE.md` and `bixy-design/qa/QA-PLAN.fa.md` (the acceptance definition).
2. Open a QA session so the Stop hook keeps you working until the scope passes:
   write `bixy-design/qa/.qa-session.json` with `{"startedAt": "<now ISO>", "scope": "<scope or all>", "loops": 0, "maxLoops": 40}`.
3. Run the QA on Linux (CI, WSL2, or the Playwright Docker image `mcr.microsoft.com/playwright:v1.56.0-noble`; see QA-PLAN). References were rendered by Linux Chromium; Windows/macOS font rendering alone adds diffs. Make sure the app runs (dev or staging) with `?fixture=design` support, then run the QA:
   - all: `npm --prefix bixy-design/qa run qa`
   - screens: `npm --prefix bixy-design/qa run qa:one -- <ids>`
   - ds: `npm --prefix bixy-design/qa run qa:components`
4. Triage `bixy-design/qa/report/summary.md`. Fix causes, not symptoms, in this order: render errors and missing routes → tokens/fonts/RTL → DS components (one component fix often clears many pages) → layout and visual diffs per screen → a11y → copy rules.
5. For each visual failure, compare `report/actual/<id>.png`, the reference and `report/diff/<id>.png`. Use the `bixy-design-reviewer` agent for an independent second look at any screen whose diff is unclear, and on every screen before you declare it done.
6. Re-run only what you touched (`qa:one -- <id>` or `--failed`), then the full scope again. Repeat until `summary.json` shows `"complete": true` for the scope.
7. Never edit reference images, `config.json` thresholds or rules, or `waivers.json` to make QA pass, and never write `approvedBy` yourself. A deviation that cannot be fixed goes to the user with its diff image; only the designer can waive it.
8. Also check, by reading the code, what screenshots cannot show: hover/focus/pressed states, the keyboard path, loading/empty/error states listed in `bixy-design/qa/checklist.csv`, and the business rules in `bixy-design/specs/business-rules.md`. Record each checklist row as pass/fail in `bixy-design/qa/report/checklist-result.csv`.
9. When the scope is at 100% and the checklist has no fail rows, delete `.qa-session.json` and report: final percentage, rounds needed, what was fixed, and any waivers the designer approved.
