import { resolve } from 'node:path'
import fastifyCookie from '@fastify/cookie'
import fastifyCors from '@fastify/cors'
import fastifyRateLimit from '@fastify/rate-limit'
import { fastifySwagger } from '@fastify/swagger'
import { fastifySwaggerUi } from '@fastify/swagger-ui'
import { type FastifyError, type FastifyInstance, fastify } from 'fastify'
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod'
import { config } from '@/config'
import { registerHttpRequestMetrics } from '@/infra/telemetry/http-request-metrics'
import { fastifyOtel } from '@/infra/telemetry/otel'
import { routes } from './routes'

const app = fastify({
  logger: { level: config.app.LOG_LEVEL },
  trustProxy: config.app.TRUST_PROXY,
})

app.register(fastifyOtel.plugin())
registerHttpRequestMetrics(app)
setErrorHandler(app)
app.setValidatorCompiler(validatorCompiler)
app.setSerializerCompiler(serializerCompiler)
// The session cookie is SameSite=None, so reflecting any origin would let
// every website read the API as the signed-in user.
app.register(fastifyCors, {
  origin: config.betterAuth.TRUSTED_ORIGINS,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
})

app.register(fastifyCookie)

app.register(fastifyRateLimit, { max: 100, timeWindow: '1 minute' })

enableSagger(app)

routes(app)

function setErrorHandler(app: FastifyInstance) {
  app.setErrorHandler<FastifyError>((err, req, reply) => {
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.code(400).send({
        error: 'Request Validation Error',
        message: err.message,
        statusCode: 400,
        details: {
          issues: err.validation,
          method: req.method,
          url: req.url,
        },
      })
    }

    const statusCode = err.statusCode ?? 500
    if (statusCode < 500) {
      return reply
        .code(statusCode)
        .send({ error: err.name, message: err.message, statusCode })
    }

    // Driver and serialization errors carry SQL, parameters and schema
    // details: they go to the log, never to the client.
    const issues = isResponseSerializationError(err)
      ? err.cause.issues
      : undefined
    app.log.error({ err, issues }, 'unhandled error')
    return reply.code(statusCode).send({
      error: 'Internal Server Error',
      message: 'Internal server error',
      statusCode,
    })
  })
}

function enableSagger(server: FastifyInstance) {
  if (config.app.NODE_ENV !== 'dev') {
    return
  }

  server.register(fastifySwagger, {
    openapi: {
      info: {
        title: 'Cervo API',
        version: '1.0.0',
        description:
          'API for managing bookmarks, workspaces, and members with API key authentication',
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'API Key',
            description: 'Enter your API key as a Bearer token',
          },
          apiKeyHeader: {
            type: 'apiKey',
            in: 'header',
            name: 'X-API-Key',
            description: 'API key in X-API-Key header',
          },
        },
      },
      security: [{ bearerAuth: [] }, { apiKeyHeader: [] }],
    },
    transform: transformSwaggerSchema,
  })

  server.register(fastifySwaggerUi, {
    routePrefix: '/swagger',
  })
}

const SWAGGER_SPEC_FILE = resolve(import.meta.dirname, 'swagger/spec.json')

// The web app, the bot and the extensions generate their clients from this
// file. Call it once the app is ready: the dev server and
// `bun run openapi:generate` each do, and wait for it.
export async function writeSwaggerSpec(server: FastifyInstance) {
  const apiSpec = JSON.stringify(server.swagger() || {}, null, 2)

  await Bun.write(SWAGGER_SPEC_FILE, apiSpec)
}

export function transformSwaggerSchema(
  data: Parameters<typeof jsonSchemaTransform>[0]
) {
  const { schema, url } = jsonSchemaTransform(data)

  if (url.startsWith('/api/auth')) {
    return { schema: { hide: true }, url }
  }

  if (schema?.consumes?.includes('multipart/form-data')) {
    schema.body = {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
        },
      },
    }
  }

  return { schema, url }
}

export default app
