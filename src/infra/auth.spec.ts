import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { config } from '@/config'
import { auth } from '@/infra/auth'
import { findMemberByProviderIdentity } from '@/infra/db/repositories/member-platform-identities-repository'
import {
  findByUserId,
  findById as findMemberById,
} from '@/infra/db/repositories/members-repository'
import { makeShadowMember } from '@/tests/factories/make-member'
import { makeMemberPlatformIdentity } from '@/tests/factories/make-member-platform-identity'
import { makeProviderAccount } from '@/tests/factories/make-provider-account'

const { BETTER_AUTH_URL, FRONTEND_URL } = config.betterAuth

async function signUp() {
  const { headers, response } = await auth.api.signUpEmail({
    body: {
      name: 'Test User',
      email: `${randomUUID()}@example.com`,
      password: randomUUID(),
    },
    returnHeaders: true,
  })
  const cookie = headers
    .getSetCookie()
    .map(value => value.split(';')[0])
    .join('; ')
  return { user: response.user, cookie }
}

// What Better Auth stores when a signed-in user calls /link-social.
async function startAccountLink(user: { id: string; email: string }) {
  const { internalAdapter } = await auth.$context
  const state = randomUUID()
  const expiresAt = Date.now() + 10 * 60 * 1000
  await internalAdapter.createVerificationValue({
    identifier: state,
    value: JSON.stringify({
      callbackURL: `${FRONTEND_URL}/account`,
      codeVerifier: 'verifier',
      link: { userId: user.id, email: user.email },
      expiresAt,
    }),
    expiresAt: new Date(expiresAt),
  })
  return state
}

// The provider sends the browser back here. Returns the error the browser is
// redirected with.
async function finishAccountLink(state: string, cookie?: string) {
  const response = await auth.handler(
    new Request(
      `${BETTER_AUTH_URL}/api/auth/callback/discord?state=${state}&code=code`,
      { headers: cookie ? { cookie } : {} }
    )
  )
  const location = response.headers.get('location') ?? ''
  return new URL(location).searchParams.get('error')
}

describe('account link callback', () => {
  it('refuses to finish a link in a browser without a session', async () => {
    const { user } = await signUp()
    const state = await startAccountLink(user)

    expect(await finishAccountLink(state)).toBe('link_session_mismatch')
  })

  it('refuses to finish a link in the session of another user', async () => {
    const { user } = await signUp()
    const other = await signUp()
    const state = await startAccountLink(user)

    expect(await finishAccountLink(state, other.cookie)).toBe(
      'link_session_mismatch'
    )
  })

  it('lets the user who started a link finish it', async () => {
    const { user, cookie } = await signUp()
    const state = await startAccountLink(user)

    // The tests have no Discord application, so the flow stops at the
    // provider lookup: it got past the session check.
    expect(await finishAccountLink(state, cookie)).toBe(
      'oauth_provider_not_found'
    )
  })
})

describe('provider account hooks', () => {
  it('moves the identity of a shadow member to the member who signed in', async () => {
    const { user } = await signUp()
    const member = await findByUserId(user.id)
    const providerUserId = `discord-${randomUUID()}`
    const shadow = await makeShadowMember()
    await makeMemberPlatformIdentity({ memberId: shadow.id, providerUserId })
    const { internalAdapter } = await auth.$context

    await internalAdapter.createAccount({
      userId: user.id,
      providerId: 'discord',
      accountId: providerUserId,
    })

    const linked = await findMemberByProviderIdentity('discord', providerUserId)
    expect(linked?.id).toBe(member?.id)
    expect(await findMemberById(shadow.id)).toBeNull()
  })

  it('links the identity on a later sign-in when the first attempt failed', async () => {
    const { user } = await signUp()
    const member = await findByUserId(user.id)
    const providerUserId = `discord-${randomUUID()}`
    // The account row exists, the identity does not: the link failed.
    await makeProviderAccount('discord', providerUserId, user.id)
    const { internalAdapter } = await auth.$context
    const account = await internalAdapter.findAccount(providerUserId)

    await internalAdapter.updateAccount(account?.id ?? '', {
      scope: 'identify',
    })

    const linked = await findMemberByProviderIdentity('discord', providerUserId)
    expect(linked?.id).toBe(member?.id)
  })
})

describe('trusted origins', () => {
  it('trusts the web app and no other origin', async () => {
    const context = await auth.$context

    expect(context.isTrustedOrigin(FRONTEND_URL)).toBe(true)
    expect(context.isTrustedOrigin('https://evil.example')).toBe(false)
  })
})
