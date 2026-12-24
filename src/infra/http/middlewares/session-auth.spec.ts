import { randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { config } from '@/config'
import { auth } from '@/infra/auth'
import app from '@/infra/http/app'

const [trustedOrigin] = config.betterAuth.TRUSTED_ORIGINS
const workspaceId = randomUUID()

async function signUp() {
  const email = `${randomUUID()}@example.com`
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/sign-up/email',
    payload: { email, password: 'Password123!', name: 'Session Tester' },
  })
  const cookies = Object.fromEntries(
    response.cookies.map(cookie => [cookie.name, cookie.value])
  )
  return { email, cookies }
}

describe('sessionAuth', () => {
  it.each([
    ['GET', '/api/v1/members/me'],
    ['GET', '/api/v1/workspaces/me'],
    ['GET', `/api/v1/workspaces?id=${workspaceId}`],
    ['GET', `/api/v1/workspaces/${workspaceId}/members`],
    ['DELETE', `/api/v1/workspaces/${workspaceId}`],
    ['GET', `/api/v1/bookmarks/${workspaceId}`],
    ['DELETE', `/api/v1/bookmarks/${workspaceId}`],
    ['POST', `/api/v1/bookmarks/${workspaceId}/retry`],
    ['POST', '/api/v1/invites/some-token/accept'],
  ] as const)('answers 401 to %s %s without a session', async (method, url) => {
    const response = await app.inject({ method, url })

    expect(response.statusCode).toBe(401)
    expect(JSON.parse(response.body).message).toEqual(expect.any(String))
  })

  it('answers 500, not "signed out", when the session cannot be checked', async () => {
    vi.spyOn(auth.api, 'getSession').mockRejectedValueOnce(
      new Error('connection refused')
    )

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/members/me',
    })

    expect(response.statusCode).toBe(500)
    expect(response.body).not.toContain('connection refused')
  })

  it('authenticates the member behind a sign-up cookie', async () => {
    const { email, cookies } = await signUp()

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/members/me',
      cookies,
    })

    expect(response.statusCode).toBe(200)
    expect(JSON.parse(response.body).member.email).toBe(email)
  })

  it('accepts the session cookie from the web app origin', async () => {
    const { cookies } = await signUp()

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/members/me',
      cookies,
      headers: { origin: trustedOrigin },
    })

    expect(response.statusCode).toBe(200)
  })

  it('refuses the session cookie when another site sends the request', async () => {
    const { cookies } = await signUp()

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/members/me',
      cookies,
      headers: { origin: 'https://evil.example' },
    })

    expect(response.statusCode).toBe(403)
  })
})
