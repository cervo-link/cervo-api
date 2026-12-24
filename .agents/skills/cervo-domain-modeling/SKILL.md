---
name: cervo-domain-modeling
description: Sharpen Cervo domain language, boundaries, and invariants. Use when terminology is ambiguous, business rules conflict, ownership is unclear, or a durable domain decision must be documented.
license: MIT. See LICENSE.upstream.txt.
---

# Cervo Domain Modeling

Use this skill when the model is changing, not merely when reading existing terminology.

## Find the owner

Read the affected repository guidance before proposing language. Cervo records its vocabulary and invariants in the API's `AGENTS.md` and in the Drizzle schema; do not introduce a parallel `CONTEXT.md` hierarchy.

Identify the bounded context and the source of truth. Distinctions that must remain explicit include:

- **user** (a Better Auth login) versus **member** (the Cervo person that owns memberships and bookmarks, and that can exist before any login as a shadow member created by an integration);
- **member platform identity** (a member's account on Discord or another provider) versus **workspace integration** (a workspace's link to a Discord server or another provider);
- **membership** (a member's role in one workspace: viewer, editor, or owner) versus **workspace owner**;
- **personal workspace** versus shared workspace;
- **invite** (bound to an email, single use, expiring) versus adding an existing member directly;
- bookmark **status** (`submitted`, `processing`, `ready`, `failed`) versus bookmark visibility.

## Sharpen the model

- Challenge a term that conflicts with existing guidance or code.
- Replace overloaded words with one canonical domain term and name discouraged aliases only when that prevents recurring ambiguity.
- Test relationships with concrete scenarios, including lifecycle transitions, corrections, partial failures, authorization boundaries, and historical records: a member merged into another, the last owner leaving, a workspace deleted with bookmarks, an invite used twice, a bookmark saved twice.
- Compare stated rules with the schema, migrations, code, the OpenAPI contract, and existing tests. Surface contradictions instead of choosing silently.
- Separate domain rules from UI labels, transport shapes, persistence details, and vendor terminology.

When a term or invariant is resolved and the task authorizes documentation changes, update the owning guidance close to the code that enforces it. Keep definitions short and implementation-free; record invariants as testable statements.

## ADR threshold

Propose an ADR only when the decision is hard to reverse, surprising without context, and the result of a real trade-off. Use the repository's existing ADR location and format. Record the decision and why; add alternatives or consequences only when future maintainers need them.

Finish with the canonical terms, invariants, unresolved questions, and the authoritative files affected. Do not write documentation during a discussion-only request without authorization.
