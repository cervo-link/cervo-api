import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { createAuthMiddleware, getSessionFromCtx } from 'better-auth/api'
import { config } from '@/config'
import { DomainError } from '@/domain/errors/domain-error'
import { IdentityAlreadyLinked } from '@/domain/errors/identity-already-linked'
import { createMemberFromOAuth } from '@/domain/services/members/create-member-from-oauth-service'
import { linkMemberIdentity } from '@/domain/services/members/link-member-identity-service'
import { betterAuthLogger } from '@/infra/auth-logger'
import { db } from '@/infra/db'
import {
  findByEmail,
  findByUserId,
  updateUserId,
} from '@/infra/db/repositories/members-repository'
import { logger } from '@/infra/logger'

const ba = config.betterAuth

// The state cookie check is off (skipStateCookieCheck), so nothing ties an
// OAuth callback to the browser that started it. A link attaches the provider
// account to the user named in the stored state, and that merges the
// account's shadow member into them: it must end in that user's own session.
const requireLinkSession = createAuthMiddleware(async ctx => {
  if (ctx.path !== '/callback/:id') return
  const state = ctx.query?.state
  if (typeof state !== 'string') return

  const stored = await ctx.context.internalAdapter.findVerificationValue(state)
  if (!stored) return
  const { link, errorURL } = JSON.parse(stored.value) as {
    link?: { userId: string }
    errorURL?: string
  }
  if (!link) return

  const session = await getSessionFromCtx(ctx)
  if (session?.user.id === String(link.userId)) return

  const target = new URL(errorURL ?? `${ctx.context.baseURL}/error`)
  target.searchParams.set('error', 'link_session_mismatch')
  throw ctx.redirect(target.toString())
})

type ProviderAccount = {
  userId: string
  providerId: string
  accountId: string
}

// Runs when Better Auth creates an account row and again when it updates
// one, so a link that failed the first time is repaired by the next sign-in.
async function linkProviderIdentity(account: ProviderAccount) {
  const provider = account.providerId
  const providerUserId = account.accountId

  // credential = email+password — not a platform identity worth linking
  if (!provider || !providerUserId || provider === 'credential') return

  const realMember = await findByUserId(account.userId)
  if (!realMember) {
    logger.error(
      { userId: account.userId, provider },
      '[auth:hook] no member for account.userId — user.create.after did not run'
    )
    return
  }

  const result = await linkMemberIdentity({
    realMemberId: realMember.id,
    provider,
    providerUserId,
  })

  if (result instanceof IdentityAlreadyLinked) return

  if (result instanceof DomainError) {
    logger.error(
      {
        message: result.message,
        status: result.status,
        memberId: realMember.id,
        provider,
      },
      '[auth:hook] failed to link/merge identity'
    )
    return
  }

  logger.info(
    { memberId: realMember.id, provider, providerUserId },
    '[auth:hook] identity linked (shadow merged if any)'
  )
}

export const auth = betterAuth({
  baseURL: ba.BETTER_AUTH_URL,
  secret: ba.BETTER_AUTH_SECRET,
  trustedOrigins: ba.TRUSTED_ORIGINS,
  logger: betterAuthLogger,
  advanced: {
    useSecureCookies: true,
    defaultCookieAttributes: {
      sameSite: 'none',
      secure: true,
    },
  },
  database: drizzleAdapter(db, {
    provider: 'pg',
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  account: {
    skipStateCookieCheck: true,
    // A signed-in user may connect a provider account registered under
    // another email (for example Discord). The provider's sign-in proves it.
    accountLinking: { allowDifferentEmails: true },
  },
  socialProviders: {
    ...(ba.GOOGLE_CLIENT_ID &&
      ba.GOOGLE_CLIENT_SECRET && {
        google: {
          clientId: ba.GOOGLE_CLIENT_ID,
          clientSecret: ba.GOOGLE_CLIENT_SECRET,
        },
      }),
    ...(ba.DISCORD_CLIENT_ID &&
      ba.DISCORD_CLIENT_SECRET && {
        discord: {
          clientId: ba.DISCORD_CLIENT_ID,
          clientSecret: ba.DISCORD_CLIENT_SECRET,
        },
      }),
    ...(ba.GITHUB_CLIENT_ID &&
      ba.GITHUB_CLIENT_SECRET && {
        github: {
          clientId: ba.GITHUB_CLIENT_ID,
          clientSecret: ba.GITHUB_CLIENT_SECRET,
        },
      }),
  },
  hooks: { before: requireLinkSession },
  databaseHooks: {
    user: {
      create: {
        after: async user => {
          logger.info(
            { userId: user.id, email: user.email },
            '[auth:hook] user.create.after fired'
          )

          const existing = await findByEmail(user.email)

          if (existing) {
            logger.info(
              { memberId: existing.id, hasUserId: !!existing.userId },
              '[auth:hook] existing member found'
            )
            if (!existing.userId) {
              await updateUserId(existing.id, user.id)
              logger.info(
                { userId: user.id, memberId: existing.id },
                '[auth:hook] linked userId to member'
              )
            }
            return
          }

          logger.info('[auth:hook] creating new member')

          const result = await createMemberFromOAuth({
            userId: user.id,
            name: user.name,
            email: user.email,
          })

          if (result instanceof DomainError) {
            logger.error(
              { message: result.message, status: result.status },
              '[auth:hook] failed to create member'
            )
          } else {
            logger.info({ memberId: result.id }, '[auth:hook] member created')
          }
        },
      },
    },
    account: {
      create: { after: linkProviderIdentity },
      update: { after: linkProviderIdentity },
    },
  },
})
