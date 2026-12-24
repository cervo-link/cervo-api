---
name: cervo-tdd
description: Build or fix Cervo behavior test-first with vertical red-green-refactor slices. Use when TDD is requested or a change has a stable public seam worth protecting.
license: MIT. See LICENSE.upstream.txt.
---

# Cervo TDD

Drive one observable behavior at a time through the smallest stable public seam. Infer the seam from repository guidance and existing tests; ask only when competing seams would materially change the design.

Use `cervo-codebase-design` when the interface itself is the unresolved part of the work.

## Choose the test surface

- API pure domain logic (`cervo-api/src/domain`, `src/lib`, `src/utils`): focused Vitest specs next to the file, through exported behavior.
- API persistence, authorization, invites, member merges, migrations, or concurrency: integration specs against the Testcontainers Postgres started by `src/tests/global-setup.ts`. Cover role and workspace boundaries, not only the happy path: another workspace's member, a viewer, a caller without a membership.
- API HTTP contracts: exercise the route with `app.inject` through its real middlewares. When a route or schema changes, regenerate `src/infra/http/swagger/spec.json` and the Orval client in `cervo-web` in the same change.
- Web pure logic (`cervo-web/src/lib`, hooks, URL and ability rules): Vitest. Components with behavior worth protecting: Vitest with Testing Library, asserting what the user sees and can do.
- The Discord bot, Raycast extension and desktop app follow their own repositories' test commands and boundaries.

Mock only true external systems or nondeterministic boundaries: the scraper, summarizer and embedding adapters, OAuth providers, and time. Never mock the database or a repository; use the factories in `cervo-api/src/tests/factories` to create real rows. A test must fail for the intended behavior, not because setup is broken.

Keep relationships and business values explicit in each test. Create mutable records per test instead of sharing them between tests. Verify that a focused spec passes alone as well as with its suite.

## Run the loop

For each vertical slice:

1. Write one behavior-focused test using an independent expected value from the requirement or a worked domain example.
2. Run the narrow test and observe the relevant failure.
3. Implement only enough behavior to pass.
4. Run it green.
5. Refactor while keeping it green, then continue with the next behavior.

Avoid tests of private functions, internal call counts, or implementation order. Avoid horizontal batches of speculative tests. Test names should describe domain behavior in the vocabulary already used by the owning module.

Finish by running the repository's proportionate lint, type, and broader test checks. Report the seams covered and any meaningful behavior that remains intentionally untested.
