import { randomInt } from 'node:crypto'
import { betterAuth } from 'better-auth'
import { describe, expect, it } from 'vitest'
import { config } from '@/config'
import { auth } from '@/infra/auth'

// The limiter runs only in production by default.
const limited = betterAuth({ ...auth.options, rateLimit: { enabled: true } })

const address = () => `203.0.${randomInt(256)}.${randomInt(256)}`

function signIn(client: string) {
  return limited.handler(
    new Request(`${config.betterAuth.BETTER_AUTH_URL}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: config.betterAuth.FRONTEND_URL,
        'x-real-ip': client,
        // Two proxies: Better Auth reads no address from a chain.
        'x-forwarded-for': `${client}, 10.0.0.1`,
      },
      body: JSON.stringify({ email: 'nobody@example.com', password: 'wrong' }),
    })
  )
}

describe('sign-in rate limit', () => {
  it('counts each client apart behind a proxy chain', async () => {
    const busy = address()
    for (let attempt = 0; attempt < 3; attempt++) await signIn(busy)

    expect((await signIn(busy)).status).toBe(429)
    expect((await signIn(address())).status).not.toBe(429)
  })
})
