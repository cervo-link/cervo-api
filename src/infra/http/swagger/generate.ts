// Writes spec.json, the file the web app, the bot and the extensions generate
// their API clients from. `bun run openapi:check` runs this and fails when the
// committed file is out of date.
import app, { writeSwaggerSpec } from '@/infra/http/app'

await app.ready()
await writeSwaggerSpec(app)
await app.close()
process.exit(0)
