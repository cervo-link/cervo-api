# JavaScript, TypeScript and Node.js checks

## Run the project's tools

Identify the package that owns each path. Use its pinned runtime, package manager, configuration and test runner. A project may run scripts with Bun and deploy on Node.js. Verify runtime-sensitive behavior on the deployed runtime.

Run the configured checks first. For example, when these are the installed tools, use the local executables for `biome ci <paths>` or `eslint <paths>`, the project's type-check script and `vitest run <test-paths>`. Check inclusion, ignored files and test counts. Cover whole files on both sides of the call, including files absent from the diff.

For Biome, supplement the normal run with this [targeted lint pass](https://biomejs.dev/reference/cli/). Substitute the local executable and explicit file paths. Check rule availability with `biome explain <rule>` first. Adjust groups for the installed version and omit unsupported rules with a note. The nursery rules are experimental and use type information.

```sh
./node_modules/.bin/biome lint \
  --only=complexity/noExcessiveCognitiveComplexity \
  --only=style/noUselessElse \
  --only=style/noNestedTernary \
  --only=suspicious/noFallthroughSwitchClause \
  --only=nursery/useExhaustiveSwitchCases \
  --only=nursery/noFloatingPromises \
  ./src/handler.ts ./src/service.ts
```

For ESLint, inspect `--print-config` for a representative file in each package. Look for `complexity`, `max-depth`, `no-else-return`, `no-nested-ternary`, `no-fallthrough` and the typed rules `switch-exhaustiveness-check`, `no-floating-promises` and `no-misused-promises` under `@typescript-eslint`. Follow the checks below manually for uncovered cases. Report which coverage came from tooling. Extra diagnostics guide inspection. Keep project gates separate and never weaken a rule to pass.

## Check decisions with examples

| Situation | Refactoring decision | Evidence to seek |
| --- | --- | --- |
| A function nests validation, access checks, business rules and persistence | Use early returns or throws for terminal cases. Keep normal work at the outer level. Extract an operation when it has its own contract. | When two guards match, the same error wins. Denial still prevents protected reads and writes. Cleanup still runs. |
| Multiple branches compare one stable tag | Use a `switch` with explicit terminating cases. Group labels only for identical behavior. Check [exhaustiveness](https://www.typescriptlang.org/docs/handbook/2/narrowing.html#exhaustiveness-checking) with a discriminated union and `never` or the project's [typed lint rule](https://typescript-eslint.io/rules/switch-exhaustiveness-check/). | Test each variant. Validate unknown wire values separately. A permissive default or a type assertion can hide a missing case. |
| Predicates overlap or several actions must run | Keep priority explicit with guards or independent `if` statements. Preserve short-circuit evaluation, side effects and order. | Exercise simultaneous matches, boundary values and falsy valid inputs. Verify each expected action occurs once. |
| Several stages parse, filter or reload the same data | Trace the original shape, authorization scope and ordering through every stage. Reuse a shared query or normalizer only for the same contract. | Compare duplicates, empty lists, tenant scoping, result order and query counts on identical fixtures. |

## Follow asynchronous work to completion

- Follow each promise through success, rejection and cancellation. Check async callbacks in `forEach`, ignored array results and detached work. [`void` alone leaves rejections unhandled](https://typescript-eslint.io/rules/no-floating-promises/) unless another mechanism handles them. Removing [`return await`](https://typescript-eslint.io/rules/return-await/) can bypass a local catch or release a resource too soon.
- Preserve sequential work where order, a transaction or rate limits require it. Bound independent fan-out by the real pool and upstream limits. Check what happens to unfinished work when one request fails. Vary completion order and simulate cancellation in a local test.
- Check synchronous I/O, large JSON operations, expensive patterns and CPU loops on the [event loop or worker pool](https://nodejs.org/en/learn/asynchronous-work/dont-block-the-event-loop). For [streams](https://nodejs.org/learn/modules/backpressuring-in-streams), test a slow consumer and early close. Verify backpressure, error propagation and disposal of listeners, timers, sockets and database connections.
- Count queries and peak in-flight operations for one item and a realistic batch. Look for N+1 queries, unbounded pagination, or per-process state used for global coordination. Check [retry limits](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel05-bp03.html) across layers. Simulate a successful write followed by a lost acknowledgement and retry. Verify a single durable effect when the operation promises idempotency.
- For API changes, follow runtime validation, identity, policy, persistence and serialization through alternate jobs and clients. Check localized errors and redaction. For GraphQL, verify schema, client operations, generated types and per-request cache isolation. For dependency changes, inspect manifest and lockfile deltas, install scripts and approved advisory results.
