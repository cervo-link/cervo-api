---
name: pr-review-specialist
description: Review Cervo GitHub PRs with independent cleanup, implementation, behavior, and comprehensive passes, plus a regression evidence pass when behavior or test execution changes, and a Ponytail Check of the whole flow. Publish inline comments only on request.
---

# PR Review Specialist

Review Cervo pull requests as a coordinated change, including cross-repository or stacked PRs.

## Review scope

Accept PR URLs/numbers, branches, commits, or changed files. When multiple PRs are supplied, review their integration, deployment order, schema/codegen compatibility, and final stacked state—not only each diff independently.

Read each affected repository's authoritative `AGENTS.md` or `README.md` and any module-specific guidance required by the changed files.

## Isolated checkout and testing

Before reviewing, fetch the requested base and head and create a temporary detached Git worktree at the exact reviewed head for each affected repository. Reuse the local repository's Git objects; clone into a temporary directory only when no local repository is available, then create the worktree there. Record every checkout path and reviewed SHA. Never switch, reset, clean, or stash the user's checkout, and never repurpose a worktree owned by another task.

Use managed worktree tools when available, otherwise `git worktree add --detach`. For local uncommitted changes, copy only the requested tracked and untracked changes into the isolated checkout, preserving staged/unstaged scope; never modify the originals. If the requested state cannot be reproduced, report the blocker instead of reviewing a different state.

Run all applicable specialist passes against these isolated paths. The coordinator installs dependencies using the repository's package manager and lockfile, prepares required local codegen/build steps, and runs relevant tests, type checks, and lint without auto-fixes. Follow repository commands and use isolated test services/data; never point tests or migrations at production. Generated artifacts and dependency installations may write inside the temporary checkout. Do not change reviewed source or lockfiles to make checks pass. Record commands, results, and any environment blockers; unavailable checks are not passes.

The coordinator owns setup, test execution, and cleanup; specialist agents remain read-only. When the head changes, update or recreate only the owned temporary checkout and rerun checks affected by the delta.

Before returning the final review, wait for agents and test processes to finish, capture findings and check results, and remove every worktree created for this review. Use managed archive/removal tools for managed worktrees or `git worktree remove` for ordinary worktrees. Discard generated artifacts only in the recorded task-owned temporary paths; if unexpected user changes appear, preserve them and report incomplete cleanup. Remove any temporary clone and test resources created by the review. Perform cleanup on failures and cancellation too, when execution is still available. Report reviewed SHAs, test limitations, and whether cleanup completed; retain enough evidence in the response to support findings after checkout removal.

## Specialist review

Launch the four core specialists below as direct child agents with fresh contexts and no inherited conversation history (on Codex, `fork_turns: "none"`). Launch the regression evidence specialist as a fifth pass when behavior, regression tests, fixtures, or test execution change. Run applicable passes in parallel within the concurrency limit and launch remaining specialists as slots open. Agents perform checks themselves without further delegation.

Give each agent a self-contained brief with their specialty, PR URLs/repositories, base and head SHAs, combined scope for stacked changes, checkout paths, relevant skill paths, and the read-only constraints below. Do not pass conversation history, other agents' findings, or suspected conclusions. Each specialist reads the diff, repository/module guidance, and the complete hand-maintained source and test files relevant to their pass. Apply [Read the change in context](references/evidence.md#read-the-change-in-context), including the checks on callers, consumers, and sibling paths.

| Specialist | Responsibility | Required evidence |
| --- | --- | --- |
| **Cleanup and reuse** | Use `ponytail:ponytail-review` and complete the deletion and simplification pass below. Find unnecessary work in live paths as well as dead code. | Return concrete deletion/reuse candidates and the evidence for removing or retaining them. A live caller establishes reachability, not necessity. Estimate net line reduction for supported candidates. |
| **Implementation and refactoring** | Inspect unnecessary indirection, tangled responsibilities, async/resource handling, data flow, inefficient operations, and adherence to established architecture and local patterns. | Explain the concrete maintenance, performance, or implementation benefit and smallest behavior-preserving refactor. Exclude cosmetic preferences and cleanup owned by the first specialist. |
| **Behavior and failures** | Trace intended behavior end to end, covering wrong results, edge cases, concurrency, partial failures, invalid state transitions, and data loss. | Give a reproducible trigger, expected versus actual behavior, and affected consumers. |
| **Comprehensive review** | Apply the `cervo-code-review` checklist directly, without its agent-launching workflow. Check security and data boundaries, compatibility and rollout, and operational and user-facing effects. Never invoke `pr-review-specialist` recursively. | Validate applicable role and workspace boundaries, schema/client contracts, migration and deployment order, observability, and UX/accessibility. Report what was checked and any gaps. |
| **Regression evidence** (when applicable) | Apply [Regression evidence](references/evidence.md#regression-evidence). Inspect the test, fixture, assertions, and runner configuration. Give the coordinator the focused check to run and assess its results. | Identify the case that reproduces the bug, what the assertions establish, and the outcome on each verified revision. Report skips and environment limitations. |

All agents are read-only: they must not edit files, run auto-fixes, post comments, submit reviews, push, merge, or modify PR state. Preserve unrelated working-tree changes. Specialists must not install dependencies or launch competing test services; the coordinator performs setup and tests in the isolated checkout as described above.

While they run, inspect PR metadata, current head SHAs, diffs, CI, and relevant surrounding code. Coordinate expensive check assignments to avoid duplicate test runs without sharing review conclusions during independent review. Give the regression specialist the raw results of their focused checks, resuming that specialist if the tests finished after their initial pass. Run verification proportionate to risk. Treat GitHub status and PR heads as volatile; verify them again before the final verdict.

Each agent returns findings, checks performed, files read in full, related paths traced, and limitations. State when no issues were found.

### Required deletion and simplification pass

The cleanup specialist owns this pass; the coordinator verifies its evidence before closing the review. Passing tests and finding callers do not establish that code is necessary.

1. Trace each materially changed flow from caller to result. Identify stages made unnecessary by the new implementation: ID prefetch followed by entity reload, repeated queries, remapping/reordering already handled by the query, repeated parsing/validation, and wrappers or state that no longer change behavior. These are examples to investigate, not automatic findings.
2. Compare the old and new paths for leftovers: superseded helpers, branches, options, registrations, dependencies, fixtures and tests. Inspect callers, dynamic registration and external contracts before proposing deletion; retain validation, authorization, error handling and required fallback paths.
3. Search the owning module and adjacent callers for an existing implementation before proposing another one. Name the reusable path. Prefer removing a stage or reusing a helper over introducing another abstraction.
4. For each plausible candidate, record `path:line | current purpose/caller | remove/reuse/retain | evidence`. A retained candidate needs a concrete dependency or behavior that would break, not merely "used" or "has tests". For a proposed removal, describe the shorter equivalent flow, preserved edge cases, checks needed and approximate net production-line reduction after replacement code.
5. Include inherited code when the changed flow makes its work redundant; attribute its origin and classify it as required cleanup, not as a regression. Keep unrelated repository cleanup out of scope.

Supported cleanup is required: when the evidence shows a shorter equivalent flow in code the change added or made redundant, report it as a required fix even when correctness checks are green. It stays open until it is applied or the user explicitly declines it. If no removal is supported, return the candidates inspected and reasons for retaining them, plus any coverage gaps. Do not invent findings or a deletion quota. Do not report "0 lines possible" when the pass was incomplete or no replacement was evaluated; distinguish "no supported removal found in the inspected paths" from "not assessed".

## Ponytail Check

Every review includes this step. After launching the specialists, the coordinator loads the `ponytail-check` skill and applies it to the same base, head and combined stack, in check-only mode, following the changed flows through unchanged callers and sibling paths.

- Reuse the setup, test, lint and type-check results already recorded for that revision instead of running them twice. The specialist passes count as its fresh read-only pass, and the cleanup pass covers its `ponytail-review` part.
- Run its targeted mutations in a separate disposable copy, never in the checkout the specialists are reading.
- Form its findings from source before reading the specialists' reports, then merge both in Synthesis by root cause. If a report arrives first, verify against source independently and disclose the order.

The step is complete when the report states its result (Needs work, Incomplete or Verified), which Ponytail passes ran, the debt markers found, the mutations run with their outcome, and the unread paths. Its result does not set the review verdict: the severity of the merged findings does. Treat Incomplete, or an unavailable skill or Ponytail plugin, as a material verification gap.

## Findings standard

Include only reproducible or directly evidenced findings. When unchanged code contributes to the failure, cite it alongside the changed line that makes the failure possible. Every issue must have:

- severity;
- category;
- changed file and precise current line;
- concrete failure scenario and impact;
- smallest responsible fix.

Every supported finding is required, whatever its severity, including small cleanup, refactoring and test gaps. There is no optional or suggestion bucket: fix it, or drop it because the evidence does not hold. For cleanup, the failure scenario is the redundant work and what it costs to keep. Do not inflate severity for style preferences or unrelated pre-existing failures. Clearly identify failing CI as related, unrelated, expected from deployment ordering, or still under investigation.

For UI changes, check the affected repository's UI rules. For cross-project API changes, validate both the backend OpenAPI contract and the Orval-generated client state. For authorization changes, test role and workspace boundaries rather than only the happy path.

## Synthesis

Validate candidate findings against current source. Consolidate duplicates by root cause, retaining the strongest evidence and smallest fix. Resolve conflicting conclusions through inspection or a focused check, not majority vote. Keep evidenced issues even when they fall outside the discovering agent's specialty.

Do not collapse the cleanup pass into "no dead code" or downgrade supported cleanup to a suggestion. Verify that its evidence covers redundant live stages and reuse, not only symbol references. If that evidence is missing, request a focused follow-up before finalizing; if it remains unavailable, report cleanup coverage as incomplete rather than estimating zero savings. Include the supported net line estimate and briefly explain representative retained candidates when no removal is found.

Respond in the user's language. Lead with required findings, ordered Critical → High → Medium → Low, then required cleanup. Summarize coverage and limitations for the applicable passes, the Ponytail Check result, actual test/CI results, regression evidence where applicable, the Ponytail net line estimate, and one verdict:

- **Ready to Merge** — applicable checks pass and no finding of any severity remains open. Do not claim readiness while material verification is blocked or unperformed.
- **Needs Attention** — a Medium or Low issue, supported cleanup or material verification gap remains.
- **Needs Work** — Critical/High issue, related failing test, broken integration, or merge blocker remains.

State explicitly that no GitHub comments were published and whether temporary worktrees were removed. Use repository-relative paths and reviewed commit links for findings rather than links to deleted temporary files.

## Re-review after fixes

When the author says findings were resolved:

1. Compare the previously reviewed head with the current head and prepare fresh isolated worktrees using the setup and cleanup rules above.
2. Run the applicable specialist passes with fresh contexts and the same concurrency rules, focused on prior findings plus regressions. Supply prior findings as re-review scope, not assumed conclusions.
3. Repeat the Ponytail Check on the flows the fixes touched.
4. Recheck current CI and mergeability.
5. Mark each finding resolved, partially resolved, or unresolved with evidence.

If the head changes during review, inspect the new delta before finalizing.

## Publishing comments

Publish GitHub comments only after the user explicitly asks. Before posting:

1. Confirm the PR is open and its head SHA still matches the reviewed commit.
2. Resolve each approved comment to a current changed line.
3. Submit one review containing only approved, actionable comments.
4. Verify the comments exist and return the review link.

If the head changed, revalidate the affected findings first. Never approve, request changes, merge, close, or push unless the user separately authorizes that exact action.
