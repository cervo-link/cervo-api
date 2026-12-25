---
name: writing-for-cervo-agents
description: Create or edit Cervo skills, AGENTS.md, CLAUDE.md, and agent-facing references. Use when guidance must become easier to discover, maintain, or apply across providers.
license: MIT. See LICENSE.upstream.txt.
---

# Writing For Cervo Agents

Write guidance that changes agent decisions without duplicating facts the repository can reveal directly.

## Establish authority

Read the closest existing `AGENTS.md`, `CLAUDE.md`, README, and referenced instructions. Preserve their precedence and edit the owning source of truth. In the Cervo repositories `AGENTS.md` is authoritative and `CLAUDE.md` only imports it. A pointer should name what a document contains and the concrete condition for reading it.

Keep canonical skill instructions provider-neutral. Skills live in `.agents/skills/<name>/`; `.claude/skills/<name>` is a symlink to the same folder. Provider differences belong in installation paths, metadata, hooks, or adapters; avoid maintaining parallel Claude and Codex copies of the same prose.

## Shape the document

- Front-load the task or trigger in descriptions and pointers.
- Keep essential workflow and constraints in the entry document.
- Move substantial branch-specific details into a focused reference and link it where that branch begins.
- Co-locate a concept's definition, rules, and exceptions.
- End workflows with observable completion criteria.
- Prefer short domain terms over repeated explanations when the terminology is already authoritative.
- Remove stale caches of scripts, paths, versions, and settings that are cheap to inspect from the environment.
- Keep one source of truth for each instruction.

For skills, keep the folder name and frontmatter `name` identical, write a discriminating `description`, add `agents/openai.yaml`, and use explicit-only policy only when the workflow is intentionally human-invoked. Add scripts only for deterministic repeated mechanics. A skill shared by `cervo-api` and `cervo-web` keeps the same text in both repositories.

When updating repository guidance, summarize non-obvious architecture, safety boundaries, and commands that cannot be inferred reliably. Do not turn one incident or preference into a universal rule.

Validate every changed skill and check that local references exist. Report which guidance is authoritative and what duplicated or stale material was removed.
