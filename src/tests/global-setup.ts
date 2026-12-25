import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'
import { GenericContainer, Wait } from 'testcontainers'

export async function setup() {
  process.env.API_KEY = 'test-api-key-for-testing'

  const container = await new GenericContainer('pgvector/pgvector:pg17')
    .withEnvironment({
      POSTGRES_PASSWORD: 'test',
      POSTGRES_DB: 'cervo',
    })
    .withExposedPorts(5432)
    // The port opens before the server accepts queries. The image logs this
    // line twice: once while it initialises, once when it is really up.
    .withWaitStrategy(
      Wait.forLogMessage(/database system is ready to accept connections/, 2)
    )
    .start()

  const dbUrl = `postgres://postgres:test@${container.getHost()}:${container.getMappedPort(5432)}/cervo`
  process.env.DATABASE_URL = dbUrl

  const client = postgres(dbUrl, { max: 1, onnotice: () => {} })
  await migrate(drizzle(client), {
    migrationsFolder: './src/infra/db/migrations',
  })
  await client.end()

  return async () => {
    await container.stop()
  }
}
