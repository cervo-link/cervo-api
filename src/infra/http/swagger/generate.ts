// Writes spec.json, the file the web app, the bot and the extensions generate
// their API clients from. `bun run openapi:check` runs this and fails when the
// committed file is out of date.
import app, { swaggerSpecFile, writeSwaggerSpec } from '@/infra/http/app'

await app.ready()
// In dev mode the app also writes the spec from a ready callback, but Fastify
// does not wait for that callback. Write it here and wait, so the file is
// complete before the process exits and the check reads it.
await writeSwaggerSpec(app, swaggerSpecFile)
await app.close()
process.exit(0)
