---
name: cervo-diagnose
description: Diagnose Cervo bugs and performance regressions with a reproducible feedback loop. Use when behavior is broken, failing, flaky, unexpectedly slow, or the user asks for root-cause analysis.
license: MIT. See LICENSE.upstream.txt.
---

# Cervo Diagnose

Find the root cause with evidence. A request to diagnose authorizes investigation, not implementation; apply a fix only when the user also asks for one.

## Establish context

Read the affected repository's authoritative `AGENTS.md` or `README.md`, then trace the reported path end to end. State the exact symptom, affected surface, expected behavior, and the smallest observable pass/fail signal.

Redact session cookies, API keys, OAuth secrets, invite tokens, authorization headers, emails, saved bookmark content, and production payloads from commands and captured output.

## Build a tight loop

Prefer the fastest deterministic loop that exercises the real failure:

- API: a focused Vitest spec, an `app.inject` request through the real middlewares, or an integration spec on the Testcontainers Postgres. Persistence, migration, authorization, and vector-search behavior uses real Postgres with pgvector.
- Bookmark processing: call `processBookmark` with stubbed scraper, summarizer and embedding adapters and assert the stored status, instead of waiting on the fire-and-forget path.
- Web: Vitest for pure logic or a component rendered with Testing Library; for a user-visible flow, drive the running app and assert on the network requests and console output.
- Cross-project: compare the API's `spec.json` with the Orval-generated client before running full suites.

Run the loop once and confirm it catches the user's symptom rather than a nearby failure. For flaky failures, increase the reproduction rate and report it instead of pretending the loop is deterministic.

If no runnable loop is possible, report what is missing and request the smallest redacted artifact or access needed. Continue with code inspection when it can still produce useful evidence; label conclusions by confidence.

## Diagnose

1. Minimize the scenario while preserving the failure.
2. Rank three to five falsifiable hypotheses when the cause is not already demonstrated. Each hypothesis must predict an observable result.
3. Share the ranking as a non-blocking checkpoint when domain knowledge could reorder it.
4. Probe one variable at a time. Prefer debugger or direct inspection over broad logging.
5. Tag temporary instrumentation with a unique marker and remove it before completion.
6. For performance regressions, record a baseline and compare measurements; do not infer performance from logs alone.

Respect Cervo boundaries while testing hypotheses: workspace and role authorization, the session and API-key route namespaces, bookmark status transitions, invite single use and expiry, idempotent retries of bookmark processing, and limits of the external scraping and model providers.

## Finish

Report the root cause, the evidence that distinguishes it from rejected hypotheses, and the smallest responsible fix. If a fix is authorized, turn the minimized reproduction into a regression test at the public seam, watch it fail, implement the fix, rerun the original loop, and remove temporary artifacts.
