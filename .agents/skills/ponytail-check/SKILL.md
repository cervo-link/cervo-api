---
name: ponytail-check
description: Run Ponytail Check when asked to assess or refactor a whole file, module or end-to-end flow for structural quality, security and scalability. Locate the owner of a rule and verify behavior before and after refactoring.
---

# Ponytail Check

Find where the rule belongs, check every path that depends on it and prove the smallest complete change preserves the contract.

**Check by default.** Run the checks and report. Edit only when the request includes refactoring or fixes. Keep existing behavior during a refactor. Treat a discovered bug as a separate finding unless its correction is in scope. Preserve unrelated work. This command grants no permission to commit, push, open a PR or publish reviews.

## Use the installed Ponytail suite

Read the installed skill definitions by name. Apply the following parts together in a single review, respecting the user's scope and repository instructions. Use the plugin's own directory or skill loader. Read display-only and publishing skills as references. Do not change session settings or run lifecycle hooks. If any definition is unavailable, identify it, continue the remaining checks and mark coverage incomplete.

| Skill | Contribution to this check |
| --- | --- |
| `ponytail-help` | Verify the installed commands and active level. Account for version differences and any additional applicable skills. |
| `ponytail` | Search for existing implementations first. Choose the smallest solution that covers all affected callers and preserves safeguards. |
| `ponytail-audit` | Audit the complete target files and their connected flows, including unchanged code, against the expected workload. |
| `ponytail-review` | Check the change against its baseline and review the resulting flow again after edits. For an unchanged target, review its current behavior. |
| `ponytail-debt` | Scan for `shortcut:` and legacy `ponytail:` comments, including new files. For each relevant deferral record location, limit, revisit trigger or missing trigger, and whether the limit is already exceeded. |
| `ponytail-gain` | Apply its measurement rules. Keep published benchmarks separate from local observations. Never infer savings from an unwritten alternative. |
| `ponytail-task-to-pr` | Use its independent re-review and resolution method locally. The publishing workflow requires a separate explicit invocation by name and its own authorization. |

## Establish scope and ownership

1. Honor the named flow, path, revision or diff, even on a clean tree. Without a target, start with staged, unstaged and non-ignored untracked work, then the branch delta from its actual base if clean, then the latest commit. Record the baseline and state inspected. For a staged-only request use the index. If the working tree differs from the requested state, isolate the exact snapshot for tests or report the gap.
2. Read the closest instructions, README, manifests, CI and tests. Read **every targeted hand-written file in full**, including tests, in chunks if needed. Read deletions at the base and inspect generator inputs for generated artifacts. Track omissions explicitly. The [Google review guide](https://google.github.io/eng-practices/review/reviewer/looking-for) explains why surrounding design matters.
3. For each affected rule trace **entry points → validation and authorization → decision → state changes and external effects → returned result and consumers**. Follow failures, retries and alternate entry points. Find all callers and sibling implementations, then read the relevant source and tests in full. Verify dynamic registration, dependency injection and jobs against runtime wiring. Static search can miss these [module dependencies](https://shopify.engineering/a-packwerk-retrospective).
4. State the invariant, who owns it today and where it can be enforced consistently. Compare the smallest local fix with a change at the shared owner. Keep transport mapping at the boundary, shared policy where all callers reach it and storage details in the existing persistence layer. Respect the project's architecture. Avoid a new layer just to move code.

For example, if both a resolver and an import job can finalize an order, a guard in the resolver alone leaves the job unchecked. Verify which transitions each caller is allowed to perform. When both share the rule, their shared operation should enforce it. Test both entry points. Keep an HTTP-specific input error at the HTTP boundary.

## Inspect the whole flow

- **Correctness and contracts.** Build a small decision table for each risky branch. Include overlapping predicates, missing versus zero values, boundaries and invalid transitions. Compare return values, errors, ordering, writes and effects that must never happen. Check schema and client compatibility, migrations, rollout and rollback when affected.
- **Structure.** Identify distinct responsibilities inside each file. Keep orchestration readable, give domain decisions descriptive names and extract cohesive operations with clear inputs and outputs. Flatten nested success paths with [guard clauses](https://refactoring.com/catalog/replaceNestedConditionalWithGuardClauses.html) where exits preserve precedence and cleanup. Prefer `switch` for alternatives on one discriminant. Keep ordered ranges and independent conditions explicit. Reject compressed ternaries, long boolean expressions or forwarding helpers that merely hide the same complexity.
- **Security and integrity.** Trace untrusted and sensitive data across functions to each query, outbound request, response, log and cache. Check the protection required at each destination, following [Meta's data-flow approach](https://engineering.fb.com/2020/08/07/security/pysa/) and [OWASP review guidance](https://cheatsheetseries.owasp.org/cheatsheets/Secure_Code_Review_Cheat_Sheet.html). Verify object, role and tenant access before effects, input limits, parameterization, output encoding, secret handling and safe errors. Check atomicity, concurrent updates, partial failure and replay. Verify denial leaves no unintended effect. Redact sensitive evidence.
- **Load and recovery.** Derive expected volumes and concurrency from deployment, limits or tests. State assumptions. Check growing collections, repeated queries, work per item, blocked workers, timeouts, cancellation, cleanup and failure visibility. Compare representative small and large inputs before claiming a speedup.
- **Simplification.** Trace redundant live stages as well as dead branches, duplicate decisions, stale flags and dependencies. Search callers, registrations, fixtures and configuration before deletion. Name the reusable path or shorter flow and the behavior it must preserve. Give concrete reasons for retaining plausible removal candidates. Preserve intentional differences between similar paths.

For JavaScript, TypeScript or Node.js, also run the [Node.js checks](references/node.md) on the target and the code reached through the flow.

## Execute and verify

1. Discover commands from project guidance, scripts, lockfiles and CI. Inspect what they execute. Run applicable non-fixing lint/format checks, type checks, focused tests, integration tests, build and configured security, secret and dependency checks. Use approved local tooling or existing CI results for the exact revision. Isolate generated outputs and test data. Avoid production services, uploading private data, automatic fixes and executing untrusted scripts.
2. Establish a baseline before editing. For a refactor, compare the same public inputs against old and new behavior in isolation, adapting [GitHub's Scientist technique](https://github.com/github/scientist). Capture results, errors, effect counts, order and absence of forbidden effects. Use fixtures or disposable stores so writes are never replayed against real systems. Add missing characterization tests when edits are authorized.
3. For an authorized bug fix, reproduce the original failure through the real entry point, then verify the same test passes after the fix. For a pure refactor, require equivalent outcomes on both versions. Work in small steps, rerun affected checks and inspect the final diff. Confirm the intended cases ran. A skipped test, empty selection or mocked-out decision proves nothing.
4. For critical decisions, check whether the test could actually catch a regression. When feasible, use a [targeted mutation](https://engineering.fb.com/2025/02/05/security/revolutionizing-software-testing-llm-powered-bug-catchers-meta-ach/) in a disposable copy, such as changing an inclusive limit to an exclusive one. Verify that the expected assertion fails. Discard the copy.
5. Request a fresh read-only pass over the final flow when available. Give the reviewer the scope and contract without your conclusions and prohibit further delegation. Otherwise re-read the final flow yourself and disclose the limitation. Reconcile findings against source and tests. After any correction repeat affected checks and re-review. Stop when verified, when further changes exceed scope or when new evidence is needed.

Clean up any snapshots, test services and disposable data created for this check on completion, failure or cancellation. Preserve unrelated work and report leftovers.

## Report in the user's language

- Lead with **Needs work** for confirmed defects, supported cleanup or failing required checks, **Incomplete** for missing material verification, otherwise **Verified** within the inspected scope. Missing Ponytail definitions or an unverified behavior comparison for a refactor count as material gaps. Always disclose gaps, including alongside failures.
- Give the flow, owner and reason for a local or structural fix. Group findings by root cause and severity. Include `path:line`, trigger, expected versus actual outcome, impact, smallest fix and regression check. Distinguish introduced problems from inherited ones and report every supported finding in the target flow as required, however small. Leave style preferences and unrelated cleanup out.
- List changes made, remaining debt, and measured before/after results when available. Show the commands or CI evidence, revision, results, skipped checks and unread paths. Flag unverified assumptions. State which Ponytail passes ran, which were applied as guidance and which were unavailable.
