import { randomBytes } from 'node:crypto'
import type { Member } from '@/domain/entities/member'
import { CannotCreateDuplicatedMember } from '@/domain/errors/cannot-create-duplicated-member'
import { DomainError } from '@/domain/errors/domain-error'
import { insertMemberWithWorkspace } from '@/infra/db/repositories/members-repository'
import { logger } from '@/infra/logger'
import { withSpan } from '@/infra/utils/with-span'

type OAuthUser = { userId: string; name: string; email: string }

function usernameFromEmail(email: string) {
  const localPart = email.split('@')[0] ?? ''
  return localPart.toLowerCase().replace(/[^a-z0-9_]/g, '_')
}

const PERSONAL_WORKSPACE = {
  name: 'Personal',
  isPublic: false,
  isPersonal: true,
  active: true,
}

// Two emails can share a local part. The username is only a handle, so the
// second member gets a random suffix instead of being left without a member.
async function insertMemberWithFreeUsername(user: OAuthUser) {
  const username = usernameFromEmail(user.email)
  const member = await insertMemberWithWorkspace(
    { ...user, username, active: true },
    PERSONAL_WORKSPACE
  )
  if (!(member instanceof CannotCreateDuplicatedMember)) return member

  const suffix = randomBytes(3).toString('hex')
  return insertMemberWithWorkspace(
    { ...user, username: `${username}_${suffix}`, active: true },
    PERSONAL_WORKSPACE
  )
}

export async function createMemberFromOAuth(
  params: OAuthUser
): Promise<Member | DomainError> {
  return withSpan('create-member-from-oauth', async () => {
    const member = await insertMemberWithFreeUsername(params)

    if (member instanceof DomainError) {
      logger.error(
        { message: member.message },
        '[createMemberFromOAuth] insertMember failed'
      )
      return member
    }

    logger.info(
      { memberId: member.id },
      '[createMemberFromOAuth] member and Personal workspace created'
    )

    return member
  })
}
