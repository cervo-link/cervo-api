import type { FastifyInstance } from 'fastify'
import { config } from '@/config'
import app, { writeSwaggerSpec } from './app'

export async function startServer(): Promise<FastifyInstance> {
  app.log.level = 'warn'
  await app.listen({ port: Number(config.app.PORT), host: '0.0.0.0' })
  app.log.level = config.app.LOG_LEVEL
  app.log.info(`HTTP server running on port ${config.app.PORT}`)
  // Swagger is registered in dev only. The dev server keeps spec.json current.
  if (config.app.NODE_ENV === 'dev') await writeSwaggerSpec(app)

  return app
}
