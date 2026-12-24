// Writes spec.json, the file the web app, the bot and the extensions generate
// their API clients from. In dev mode the app writes it when it becomes
// ready, so booting once is enough. `bun run openapi:check` runs this and
// fails when the committed file is out of date.
import app from '@/infra/http/app'

await app.ready()
await app.close()
process.exit(0)
