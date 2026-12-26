import { randomInt, randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { config } from '@/config'
import { auth } from '@/infra/auth'
import * as identities from '@/infra/db/repositories/member-platform-identities-repository'
import { findMemberByProviderIdentity } from '@/infra/db/repositories/member-platform-identities-repository'
import {
  findByUserId,
  findById as findMemberById,
} from '@/infra/db/repositories/members-repository'
import { makeShadowMember } from '@/tests/factories/make-member'
import { makeMemberPlatformIdentity } from '@/tests/factories/make-member-platform-identity'
import { makeProviderAccount } from '@/tests/factories/make-provider-account'

const { BETTER_AUTH_URL, FRONTEND_URL } = config.betterAuth

function cookiesOf(headers: Headers) {
  return headers
    .getSetCookie()
    .map(value => value.split(';')[0])
    .join('; ')
}

async function signUp() {
  const { headers, response } = await auth.api.signUpEmail({
    body: {
      name: 'Test User',
      email: `${randomUUID()}@example.com`,
      password: randomUUID(),
    },
    returnHeaders: true,
  })
  return { user: response.user, cookie: cookiesOf(headers) }
}

// A signed-in person presses CONNECT in the web app. Returns the state the
// provider sends back and the cookie that marks the browser that started.
async function startAccountLink(
  sessionCookie: string,
  errorCallbackURL = `${FRONTEND_URL}/account`
) {
  const response = await auth.handler(
    new Request(`${BETTER_AUTH_URL}/api/auth/link-social`, {
      method: 'POST',
      headers: {
        cookie: sessionCookie,
        origin: FRONTEND_URL,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        provider: 'discord',
        callbackURL: `${FRONTEND_URL}/account`,
        errorCallbackURL,
      }),
    })
  )
  const { url } = (await response.json()) as { url: string }
  return {
    state: new URL(url).searchParams.get('state') ?? '',
    stateCookie: cookiesOf(response.headers),
    setCookie: response.headers.getSetCookie(),
  }
}

// A person presses a provider button on the sign-in page. Returns the state
// the provider sends back.
async function startSignIn() {
  const response = await auth.handler(
    new Request(`${BETTER_AUTH_URL}/api/auth/sign-in/social`, {
      method: 'POST',
      headers: { origin: FRONTEND_URL, 'content-type': 'application/json' },
      body: JSON.stringify({
        provider: 'discord',
        callbackURL: `${FRONTEND_URL}/callback`,
        errorCallbackURL: `${FRONTEND_URL}/sign-in`,
      }),
    })
  )
  const { url } = (await response.json()) as { url: string }
  return new URL(url).searchParams.get('state') ?? ''
}

// The provider sends a browser back here with the cookies that browser holds.
function providerCallback(state: string, ...cookies: string[]) {
  return auth.handler(
    new Request(
      `${BETTER_AUTH_URL}/api/auth/callback/discord?state=${state}&code=code`,
      { headers: { cookie: cookies.join('; ') } }
    )
  )
}

// Returns where the browser is sent after the callback.
async function finishAccountLink(state: string, ...cookies: string[]) {
  const response = await providerCallback(state, ...cookies)
  return new URL(response.headers.get('location') ?? '')
}

// Discord as the provider code calls it: the token exchange, then the profile.
// Without a profile the exchange fails. Returns the stub, to count the calls.
function stubDiscord(profile?: { id: string }) {
  const discord = vi.fn(async (input: string | URL | Request) => {
    if (!profile) return new Response('{}', { status: 400 })
    const url = input instanceof Request ? input.url : String(input)
    if (url.includes('/oauth2/token')) {
      return Response.json({ access_token: 'token', token_type: 'Bearer' })
    }
    return Response.json({
      id: profile.id,
      username: 'someone',
      discriminator: '0',
      avatar: null,
      email: `${profile.id}@example.com`,
      verified: true,
    })
  })
  vi.stubGlobal('fetch', discord)
  return discord
}

// Discord ids are numbers.
function discordUserId() {
  return String(randomInt(2 ** 32, 2 ** 47))
}

describe('account link callback', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function expectRefused(next: URL, discord: ReturnType<typeof stubDiscord>) {
    expect(next.origin + next.pathname).toBe(`${FRONTEND_URL}/account`)
    expect(next.searchParams.get('error')).toBe('link_session_mismatch')
    expect(discord).not.toHaveBeenCalled()
  }

  it('refuses to finish a link in a browser without a session', async () => {
    const discord = stubDiscord()
    const { cookie } = await signUp()
    const link = await startAccountLink(cookie)

    expectRefused(
      await finishAccountLink(link.state, link.stateCookie),
      discord
    )
  })

  it('refuses to finish a link in the session of another user', async () => {
    const discord = stubDiscord()
    const { cookie } = await signUp()
    const other = await signUp()
    const link = await startAccountLink(cookie)

    expectRefused(
      await finishAccountLink(link.state, other.cookie, link.stateCookie),
      discord
    )
  })

  // Sign-in skips the state cookie check, so an attacker can sign a victim's
  // browser in as the attacker and then send it through the attacker's link.
  it('refuses to finish a link in a browser that did not start it, whatever its session', async () => {
    const discord = stubDiscord()
    const { cookie } = await signUp()
    const link = await startAccountLink(cookie)

    expectRefused(await finishAccountLink(link.state, cookie), discord)
  })

  // A browser can hold a validly signed state cookie of its own: from a
  // sign-in or a link it started itself.
  it('refuses to finish a link with the state cookie of another link', async () => {
    const discord = stubDiscord()
    const { cookie } = await signUp()
    const link = await startAccountLink(cookie)
    const other = await startAccountLink(cookie)

    expectRefused(
      await finishAccountLink(link.state, cookie, other.stateCookie),
      discord
    )
  })

  it('sends a refused link to an error address given as a path', async () => {
    stubDiscord()
    const { cookie } = await signUp()
    const link = await startAccountLink(cookie, '/somewhere')

    const next = await finishAccountLink(link.state, link.stateCookie)

    expect(next.origin + next.pathname).toBe(
      `${new URL(BETTER_AUTH_URL).origin}/somewhere`
    )
    expect(next.searchParams.get('error')).toBe('link_session_mismatch')
  })

  // The state is kept for 10 minutes. A cookie that ends before it would
  // refuse a person who took that long at the provider.
  it('keeps the state cookie for as long as the state', async () => {
    const { cookie } = await signUp()

    const link = await startAccountLink(cookie)

    const stateCookie = link.setCookie.find(value =>
      value.split('=')[0]?.endsWith('.state')
    )
    expect(stateCookie).toMatch(/Max-Age=600\b/i)
  })

  it('links the provider account and merges its shadow member for the user who started', async () => {
    const providerUserId = discordUserId()
    stubDiscord({ id: providerUserId })
    const shadow = await makeShadowMember()
    await makeMemberPlatformIdentity({ memberId: shadow.id, providerUserId })
    const { user, cookie } = await signUp()
    const link = await startAccountLink(cookie)

    const next = await finishAccountLink(link.state, cookie, link.stateCookie)

    expect(next.href).toBe(`${FRONTEND_URL}/account`)
    const linked = await findMemberByProviderIdentity('discord', providerUserId)
    expect(linked?.userId).toBe(user.id)
    expect(await findMemberById(shadow.id)).toBeNull()
  })

  it('finishes the request when linking the identity throws, and links on the next one', async () => {
    const providerUserId = discordUserId()
    stubDiscord({ id: providerUserId })
    const { user, cookie } = await signUp()
    // The account row exists, the identity does not: an earlier link failed.
    await makeProviderAccount('discord', providerUserId, user.id)
    const lookup = vi
      .spyOn(identities, 'findMemberByProviderIdentity')
      .mockRejectedValue(new Error('connection lost'))

    const first = await startAccountLink(cookie)
    const next = await finishAccountLink(first.state, cookie, first.stateCookie)

    expect(lookup).toHaveBeenCalled()
    expect(next.href).toBe(`${FRONTEND_URL}/account`)

    lookup.mockRestore()
    const second = await startAccountLink(cookie)
    await finishAccountLink(second.state, cookie, second.stateCookie)

    const linked = await findMemberByProviderIdentity('discord', providerUserId)
    expect(linked?.userId).toBe(user.id)
  })
})

describe('provider sign-in callback', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  // skipStateCookieCheck is on: this is the behaviour the web app relies on.
  it('signs a person in without the state cookie', async () => {
    stubDiscord({ id: discordUserId() })
    const state = await startSignIn()

    const response = await providerCallback(state)

    expect(response.headers.get('location')).toBe(`${FRONTEND_URL}/callback`)
    expect(cookiesOf(response.headers)).toContain('session_token=')
  })

  // An address is not verified at sign-up, so anyone can hold a user with
  // someone else's email. The owner of the address must not be signed in to
  // that user, and their provider account must not be attached to it.
  // Better Auth refuses an unverified user on its own. Only a verified one
  // shows that `disableImplicitLinking` is still on.
  it.each([false, true])(
    'does not join a provider account to a user because the email is the same (verified: %s)',
    async emailVerified => {
      const providerUserId = discordUserId()
      stubDiscord({ id: providerUserId })
      const { user } = await auth.api.signUpEmail({
        body: {
          name: 'Someone Else',
          email: `${providerUserId}@example.com`,
          password: randomUUID(),
        },
      })
      const { internalAdapter } = await auth.$context
      await internalAdapter.updateUser(user.id, { emailVerified })
      const state = await startSignIn()

      const response = await providerCallback(state)

      const next = new URL(response.headers.get('location') ?? '')
      expect(next.origin + next.pathname).toBe(`${FRONTEND_URL}/sign-in`)
      expect(next.searchParams.get('error')).toBe('account_not_linked')
      expect(cookiesOf(response.headers)).not.toContain('session_token=')
      const key = { providerId: 'discord', accountId: providerUserId }
      expect(await internalAdapter.findAccountByKey(key)).toBeNull()
    }
  )
})

describe('provider account hooks', () => {
  // Better Auth runs the hook with no row when its update matched none.
  it('does nothing when the updated account no longer exists', async () => {
    const { internalAdapter } = await auth.$context

    await expect(
      internalAdapter.updateAccount(randomUUID(), { scope: 'identify' })
    ).resolves.toBeNull()
  })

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
    const account = await internalAdapter.findAccountByKey({
      providerId: 'discord',
      accountId: providerUserId,
    })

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
