import { createHash, timingSafeEqual } from 'node:crypto'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { config } from '@/config'

export async function apiKeyAuth(request: FastifyRequest, reply: FastifyReply) {
  const apiKey = extractApiKey(request)

  if (!apiKey) {
    return reply.code(401).send({
      error: 'Unauthorized',
      message:
        'API key is required. Provide it via the Authorization or X-API-Key header.',
      statusCode: 401,
    })
  }

  if (!isSameKey(apiKey, config.auth.API_KEY)) {
    return reply.code(403).send({
      error: 'Forbidden',
      message: 'Invalid API key',
      statusCode: 403,
    })
  }
}

// Hashing gives both sides the same length, so the comparison time does not
// depend on how much of the key the caller guessed.
function isSameKey(candidate: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(candidate), digest(expected))
}

// The key is read from headers only: a key in the query string would be
// written to the request log and to traces.
function extractApiKey(request: FastifyRequest): string | null {
  const authHeader = request.headers.authorization
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.substring(7)
  }

  const apiKeyHeader = request.headers['x-api-key']
  if (apiKeyHeader) {
    return (
      (Array.isArray(apiKeyHeader) ? apiKeyHeader[0] : apiKeyHeader) ?? null
    )
  }

  return null
}
