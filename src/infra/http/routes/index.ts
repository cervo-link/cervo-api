import type { FastifyInstance } from 'fastify'
import { apiRoutes } from './api'
import { authRoutes } from './auth-routes'
import { healthcheckRoute } from './healthcheck'
import { integrationsRoutes } from './integrations'
import { waitingListRoutes } from './waiting-list-routes'

export function routes(server: FastifyInstance) {
  server.register(healthcheckRoute)
  server.register(authRoutes)
  server.register(waitingListRoutes)
  server.register(apiRoutes, { prefix: '/api/v1' })
  server.register(integrationsRoutes, { prefix: '/integrations/v1' })
}
