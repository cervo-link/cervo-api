import { randomBytes } from 'node:crypto'
import type { Member } from '@/domain/entities/member'
import { CannotCreateDuplicatedMember } from '@/domain/errors/cannot-create-duplicated-member'
import { DomainError } from '@/domain/errors/domain-error'
import { createWorkspace } from '@/domain/services/workspace/create-workspace-service'
import { insertMember } from '@/infra/db/repositories/members-repository'
import { logger } from '@/infra/logger'
import { withSpan } from '@/infra/utils/with-span'

type OAuthUser = { userId: string; name: string; email: string }

function usernameFromEmail(email: string) {
  const localPart = email.split('@')[0] ?? ''
  return localPart.toLowerCase().replace(/[^a-z0-9_]/g, '_')
}

// Two emails can share a local part. The username is only a handle, so the
// second member gets a random suffix instead of being left without a member.
async function insertMemberWithFreeUsername(user: OAuthUser) {
  const username = usernameFromEmail(user.email)
  const member = await insertMember({ ...user, username, active: true })
  if (!(member instanceof CannotCreateDuplicatedMember)) return member

  const suffix = randomBytes(3).toString('hex')
  return insertMember({
    ...user,
    username: `${username}_${suffix}`,
    active: true,
  })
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
      '[createMemberFromOAuth] member inserted'
    )

    const workspace = await createWorkspace({
      name: 'Personal',
      ownerId: member.id,
      isPublic: false,
      isPersonal: true,
      active: true,
    })

    if (workspace instanceof DomainError) {
      logger.error(
        { memberId: member.id, message: workspace.message },
        '[createMemberFromOAuth] createWorkspace failed'
      )
    } else {
      logger.info(
        { workspaceId: workspace.id },
        '[createMemberFromOAuth] Personal workspace created'
      )
    }

    return member
  })
}
