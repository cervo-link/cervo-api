import { eq } from 'drizzle-orm'
import type { InsertMembership, Membership } from '@/domain/entities/membership'
import type {
  InsertWorkspaceInvite,
  WorkspaceInvite,
} from '@/domain/entities/workspace-invite'
import { CannotCreateMembershipAlreadyExists } from '@/domain/errors/cannot-create-membership-already-exists'
import type { DomainError } from '@/domain/errors/domain-error'
import { db } from '@/infra/db'
import {
  members,
  memberships,
  workspaceInvites,
  workspaces,
} from '@/infra/db/schema'
import { handleInsertError } from '@/infra/db/utils/insert-with-error-handling'
import { withSpan } from '@/infra/utils/with-span'

export async function insertWorkspaceInvite(
  invite: InsertWorkspaceInvite
): Promise<WorkspaceInvite> {
  return withSpan('insert-workspace-invite', async () => {
    const [result] = await db
      .insert(workspaceInvites)
      .values(invite)
      .returning()
    if (!result) throw new Error('Workspace invite was not created')
    return result
  })
}

export async function findByToken(
  token: string
): Promise<WorkspaceInvite | null> {
  return withSpan('find-invite-by-token', async () => {
    const [result] = await db
      .select()
      .from(workspaceInvites)
      .where(eq(workspaceInvites.token, token))
    return result ?? null
  })
}

export type InviteInfo = {
  workspaceName: string
  inviterName: string | null
  role: string
  expiresAt: Date
  usedAt: Date | null
}

export async function findInviteInfoByToken(
  token: string
): Promise<InviteInfo | null> {
  return withSpan('find-invite-info-by-token', async () => {
    const [result] = await db
      .select({
        workspaceName: workspaces.name,
        inviterName: members.name,
        role: workspaceInvites.role,
        expiresAt: workspaceInvites.expiresAt,
        usedAt: workspaceInvites.usedAt,
      })
      .from(workspaceInvites)
      .innerJoin(workspaces, eq(workspaceInvites.workspaceId, workspaces.id))
      .innerJoin(members, eq(workspaceInvites.createdBy, members.id))
      .where(eq(workspaceInvites.token, token))
    return result ?? null
  })
}

// Joining and spending the invite succeed or fail together: a spent invite
// without its membership cannot be repaired by trying again.
export async function insertMembershipFromInvite(
  membership: InsertMembership,
  token: string
): Promise<Membership | DomainError> {
  return withSpan('insert-membership-from-invite', () =>
    handleInsertError(
      () =>
        db.transaction(async tx => {
          const created = await tx
            .insert(memberships)
            .values(membership)
            .returning()
          await tx
            .update(workspaceInvites)
            .set({ usedAt: new Date(), usedBy: membership.memberId })
            .where(eq(workspaceInvites.token, token))
          return created
        }),
      CannotCreateMembershipAlreadyExists,
      'Failed to insert membership'
    )
  )
}
