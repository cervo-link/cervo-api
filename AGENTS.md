# Cervo API

Guidance for AI coding agents and people working in this repository. `CLAUDE.md` imports this file, so there is one source.

Bookmark API with vector search for the Cervo web app, the Discord bot and the Raycast extension. A user saves a URL; the API scrapes it, writes a summary, a title and tags, stores an embedding, and answers similarity searches inside a workspace.

## Commands

```bash
bun run dev              # start with hot reload (writes the OpenAPI spec when NODE_ENV=dev)

bun run check            # Biome: format, import order and lint, with fixes
bun run check:ci         # the same without writing (what CI runs)
bun run typecheck        # tsc --noEmit
bun run test             # all tests, once (needs Docker for Testcontainers)
bun run test:watch
bun run test:coverage    # fails under the thresholds in vitest.config.ts

bun run db:generate      # write a migration from a schema change
bun run db:check         # migrations and snapshots are consistent
bun run db:migrate       # apply migrations to DATABASE_URL
bun run openapi:check    # regenerate spec.json and fail when the committed file is stale
```

One spec file: `bun --env-file=.env.test run vitest run path/to/file.spec.ts`

Before you call a change done, run in this order: `bun run check`, `bun run typecheck`, `bun run db:check`, `bun run openapi:check`, `bun run test:coverage`. CI (`.github/workflows/ci.yml`) runs the same gates and then builds the Docker image.

Tool versions are pinned in `.tool-versions` (Bun installs and runs scripts; Vitest, tsc, Biome and drizzle-kit run on Node).

## Architecture

```
src/
├── domain/
│   ├── entities/    # types inferred from the Drizzle schema
│   ├── services/    # one file per business operation, grouped by area
│   └── errors/      # DomainError subclasses, each with an HTTP status
├── infra/
│   ├── adapters/    # gemma, embeddinggemma, openai, firecrawl, scrapping-bee, x
│   ├── auth.ts      # Better Auth instance and its database hooks
│   ├── db/
│   │   ├── schema/        # Drizzle tables (source of truth)
│   │   ├── repositories/  # all SQL lives here, one file per table
│   │   └── migrations/    # generated SQL, never edited after it was applied
│   ├── factories/   # provider name → adapter
│   ├── ports/       # adapter interfaces
│   └── http/
│       ├── controllers/  routes/  schemas/  middlewares/  utils/
│       ├── swagger/spec.json   # generated; clients are generated from it
│       └── app.ts              # Fastify setup, CORS, rate limit, error handler
├── lib/abilities.ts   # CASL role matrix (viewer, editor, owner)
├── tests/             # global-setup.ts (Testcontainers) and factories
├── config.ts          # every environment variable, validated with Zod
└── main.ts
```

Dependency flow: `routes → controllers → factories → services → repositories / adapters`. `@/*` maps to `src/*`.

## Rules that are easy to break

- **Domain errors are return values.** Services return `T | DomainError`; commands return `DomainError | null`. Never `void | DomainError`. Adapters follow the same rule: `infra/adapters/in-span.ts` turns a provider that throws into a domain error and logs the details.
- **SQL stays in repository files.** Controllers and services call repositories. Writes that must succeed together run in one `db.transaction` inside the repository (see `insertWorkspaceWithOwner`, `deleteWorkspaceById`).
- **Session callers act as themselves.** On `/api/v1` the member comes from `sessionMember(request)`. An id in the body or query (`memberId`, `ownerId`) is only honoured on `/integrations/v1`, where the shared API key carries no identity. Controllers are shared by both namespaces, so use `request.member?.id ?? claimedId`.
- **Every bookmark and workspace read or write checks membership.** A bookmark outside the caller's workspaces is reported as 404. A private workspace is reported as 404 to a non-member.
- **Errors do not leak internals.** Unexpected errors answer a generic 500; SQL, driver and provider messages go to the log only. Do not put a caught error into a response or into `failure_reason`.
- **Browser origins are an allow-list.** CORS, Better Auth and `sessionAuth` accept `FRONTEND_URL` plus `TRUSTED_ORIGINS`. The session cookie is `SameSite=None`, so never reflect arbitrary origins.
- **A provider identity needs proof.** Linking an identity merges its shadow member. The proof is the Better Auth `account` row, written only after the provider's sign-in.
- **Change a route or schema → run `bun run openapi:check` and commit `spec.json`.** The web app (`cervo-web`), the bot and the extension generate their clients from it.
- **Change the schema → `bun run db:generate`.** Never edit a migration that was already applied; add a new one. `migrate.yml` applies migrations to production on every push to `main`.

## Bookmark processing

`createBookmark` inserts the row with status `submitted`, answers, and schedules `processBookmark` with `setImmediate`. Statuses: `submitted → processing → ready | failed`.

- A workspace holds each link once (unique `workspace_id, url_hash_id`). A duplicate answers 409. Saving a link whose bookmark failed processes that bookmark again.
- Title and tags are optional: their failure does not block `ready`.
- `processBookmark` never rejects. Any failure marks the bookmark `failed`.
- Retry is one atomic statement (`claimBookmarkForRetry`). It accepts `failed` bookmarks and bookmarks left unfinished for more than 10 minutes, because a restart loses the work in flight.
- Embeddings are stored as `vector(1536)` (OpenAI `text-embedding-3-small`). The local EmbeddingGemma adapter returns 768 values and zero-pads them.
- Search filters by workspace and by cosine distance `< 0.7`.

## Authentication and authorization

Better Auth (`src/infra/auth.ts`) handles `/api/auth/*`: email and password, and OAuth with Google, Discord and GitHub when their client id and secret are set.

- `user.create.after` creates the member (and its personal workspace) or links an existing member with the same email. The email is not verified: whoever signs up with the address of a member that has no user gets that member.
- `account.create.after` and `account.update.after` link the provider identity and merge the shadow member the bot created for that provider user. Better Auth updates the account row on every provider sign-in, so a link that failed is retried on the next one. The hook never throws: a throw would fail the sign-in.
- A link callback (`/callback/:id` whose stored state has `link`) is finished only with the signed state cookie and the session of the user who started it (`requireLinkStarter`). Sign-in callbacks are not checked this way: `skipStateCookieCheck` is on, so a person can be signed in to someone else's account, and a link they start there passes the check.
- A provider sign-in never joins an existing user by email (`disableImplicitLinking`): an email is not verified at sign-up. It answers `account_not_linked`. A provider account reaches an existing user only through `linkSocial`. There is no password reset, so a person who forgot the password of an account without a provider has no way in.
- OAuth callback: `{BETTER_AUTH_URL}/api/auth/callback/{google|discord|github}`.

Two route namespaces:

- `/api/v1`: session cookie (`sessionAuth`), used by the web app.
- `/integrations/v1`: one shared API key in `Authorization: Bearer` or `X-API-Key` (`apiKeyAuth`), used by the bot and the extension. The key is not read from the query string.

Roles live on `memberships.role`. `requireAbility(action, subject)` reads `workspaceId` from the route params and answers 403 when the role does not allow the action.

| Role | Abilities |
|---|---|
| `owner` | `manage all` |
| `editor` | `read Workspace`, `read Link`, `manage Link` |
| `viewer` | `read Workspace`, `read Link` |

Saving, retrying and deleting a bookmark need `manage Link`. Reading and searching need a membership.

## HTTP routes

| Method | URL | Auth |
|---|---|---|
| GET | `/health` | none |
| GET/POST | `/api/auth/*` | Better Auth |
| POST | `/waiting-list` | none (10 requests per 15 minutes) |

`/api/v1` (session):

| Method | URL | Extra rule |
|---|---|---|
| POST | `/bookmarks` | `manage Link` in the workspace |
| GET | `/bookmarks` | member of the workspace |
| GET | `/bookmarks/:id` | member of the bookmark's workspace |
| POST | `/bookmarks/:id/retry` | `manage Link` |
| DELETE | `/bookmarks/:id` | `manage Link` |
| GET | `/members/me` | |
| POST | `/members/sync` | reads the session itself; creates the member when missing |
| GET, POST | `/members/me/identities` | POST needs the provider account row |
| POST | `/workspaces/create` | owner is the session member |
| GET | `/workspaces?id=` | member, or the workspace is public |
| GET | `/workspaces/me` | |
| PATCH, DELETE | `/workspaces/:workspaceId` | `update` / `delete Workspace` |
| GET | `/workspaces/:workspaceId/members` | `read Workspace` |
| POST | `/workspaces/:workspaceId/members` | `manage Member` |
| PATCH, DELETE | `/workspaces/:workspaceId/members/:memberId` | `manage Member`; never the workspace owner |
| POST | `/workspaces/:workspaceId/invites` | `manage Member` |
| GET | `/invites/:token` | public |
| POST | `/invites/:token/accept` | the member's email is the invited one |
| GET, POST | `/workspaces/:workspaceId/integrations` | `read` / `manage Workspace` |
| DELETE | `/workspaces/:workspaceId/integrations/:integrationId` | `manage Workspace` |

`/integrations/v1` (API key): `POST /bookmarks`, `GET /bookmarks`, `POST /members/create`, `POST /members/resolve`, `PUT /members/add`, `POST /members/:memberId/identities`, `GET /members/by-identity`, `POST /workspaces/create`, `GET /workspaces/by-member/:memberId`, `GET|POST /workspaces/:workspaceId/integrations`, `DELETE /workspaces/:workspaceId/integrations/:integrationId`, `GET|PATCH|DELETE /workspaces/by-integration`.

Swagger UI is served at `/swagger` when `NODE_ENV=dev`.

## Database

PostgreSQL with `pgvector`. Better Auth owns `user`, `session`, `account` and `verification`; the domain tables are `members`, `workspaces`, `memberships`, `bookmarks`, `workspace_integrations`, `member_platform_identities`, `workspace_invites` and `waiting_list`.

`workspace_integrations` and `member_platform_identities` keep platform ids out of the core tables, so a new platform needs no schema change. A member without `user_id` is a shadow member: the bot created it for someone who has not signed in on the web yet.

Local stack: `docker compose up -d` (PostgreSQL with pgvector and Grafana OTEL LGTM).

## Testing

- Tests run against a real PostgreSQL started by Testcontainers. Do not mock the database.
- Scraping, embedding and summarization are replaced with `vi.fn()` or a stubbed `fetch`.
- Build data with the factories in `src/tests/factories/`. They throw when an insert fails.
- Unique values use `randomUUID()`, never `Date.now()`: spec files run in parallel.
- Tests run in random order. A spec must not depend on state left by another one, and must not assert that a shared mock was never called (background processing from another test may call it).
- Fix a bug by first writing the test that fails because of it.
- HTTP specs replace `sessionAuth` with a mock that sets `request.member`. `session-auth.spec.ts` covers the real middleware.

## Code style

Biome: single quotes, no semicolons, two spaces, 80 columns, `import type` for types, no `any`, no non-null assertions. TypeScript runs with `strict` and `noUncheckedIndexedAccess`: handle the `undefined` of an indexed read instead of casting.

## Agent skills

Skills live in `.agents/skills/` (linked from `.claude/skills/`):

- `ponytail-check`: bounded check of a diff before a commit, a push or a PR.
- `pr-review-specialist`: independent review of a pull request, a branch or the working tree.
- `cervo-code-review`: the review checklist the two skills above use.
- `cervo-tdd`, `cervo-diagnose`, `cervo-codebase-design`, `cervo-domain-modeling`, `writing-for-cervo-agents`: how to write tests first, find a root cause, shape modules, name domain concepts and write for other agents in this codebase.
