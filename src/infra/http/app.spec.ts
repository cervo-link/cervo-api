import { describe, expect, it } from 'vitest'
import { config } from '@/config'
import app from '@/infra/http/app'

const [trustedOrigin] = config.betterAuth.TRUSTED_ORIGINS

app.get('/__boom', async () => {
  throw new Error('Failed query: select "secret" from "members"')
})

describe('app', () => {
  describe('CORS', () => {
    function preflight(origin: string) {
      return app.inject({
        method: 'OPTIONS',
        url: '/api/v1/workspaces/me',
        headers: { origin, 'access-control-request-method': 'GET' },
      })
    }

    it('lets the web app call the API with credentials', async () => {
      const response = await preflight(trustedOrigin ?? '')

      expect(response.headers['access-control-allow-origin']).toBe(
        trustedOrigin
      )
      expect(response.headers['access-control-allow-credentials']).toBe('true')
    })

    it('does not allow an origin that is not trusted', async () => {
      const response = await preflight('https://evil.example')

      expect(response.headers['access-control-allow-origin']).toBeUndefined()
    })
  })

  describe('error handler', () => {
    it('hides the details of an unexpected error', async () => {
      const response = await app.inject({ method: 'GET', url: '/__boom' })

      expect(response.statusCode).toBe(500)
      expect(JSON.parse(response.body)).toEqual({
        error: 'Internal Server Error',
        message: 'Internal server error',
        statusCode: 500,
      })
    })

    it('answers 429 when a client exceeds the rate limit', async () => {
      const send = () =>
        app.inject({ method: 'POST', url: '/waiting-list', payload: {} })

      for (let request = 0; request < 10; request++) await send()
      const response = await send()

      expect(response.statusCode).toBe(429)
      expect(JSON.parse(response.body).statusCode).toBe(429)
    })
  })
})
