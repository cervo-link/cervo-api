import { and, eq, inArray } from 'drizzle-orm'
import type { InsertMember, Member } from '@/domain/entities/member'
import type { InsertWorkspace } from '@/domain/entities/workspace'
import { CannotCreateDuplicatedMember } from '@/domain/errors/cannot-create-duplicated-member'
import type { DomainError } from '@/domain/errors/domain-error'
import { db } from '@/infra/db/'
import type { MembershipRole } from '@/infra/db/schema'
import {
  bookmarks,
  memberPlatformIdentities,
  members,
  memberships,
  workspaces,
} from '@/infra/db/schema'
import { handleInsertError } from '@/infra/db/utils/insert-with-error-handling'
import type { Transaction } from '@/infra/db/utils/transactions'
import { withSpan } from '@/infra/utils/with-span'
import { insertWorkspaceWithOwnerWithTransaction } from './workspaces-repository'

export async function insertMember(
  member: InsertMember
): Promise<Member | DomainError> {
  return withSpan('insert-member', () =>
    handleInsertError(
      () => db.insert(members).values(member).returning(),
      CannotCreateDuplicatedMember,
      'Failed to insert member'
    )
  )
}

// A member without a workspace cannot save or search, and nothing creates
// the workspace later, so the member, the workspace and its owner membership
// are written together.
export async function insertMemberWithWorkspace(
  member: InsertMember,
  workspace: InsertWorkspace
): Promise<Member | DomainError> {
  return withSpan('insert-member-with-workspace', () =>
    handleInsertError(
      () =>
        db.transaction(async tx => {
          const created = await tx.insert(members).values(member).returning()
          const memberId = created[0]?.id
          if (!memberId) return []

          await insertWorkspaceWithOwnerWithTransaction(tx, workspace, memberId)
          return created
        }),
      CannotCreateDuplicatedMember,
      'Failed to insert member'
    )
  )
}

export async function insertMemberWithTransaction(
  tx: Transaction,
  member: InsertMember
): Promise<Member | DomainError> {
  return withSpan('insert-member-with-transaction', () =>
    handleInsertError(
      () => tx.insert(members).values(member).returning(),
      CannotCreateDuplicatedMember,
      'Failed to insert member'
    )
  )
}

export async function findById(id: string): Promise<Member | null> {
  return withSpan('find-member', async () => {
    const [result] = await db.select().from(members).where(eq(members.id, id))
    return result || null
  })
}

export async function findByUserId(userId: string): Promise<Member | null> {
  return withSpan('find-member-by-user-id', async () => {
    const [result] = await db
      .select()
      .from(members)
      .where(eq(members.userId, userId))
    return result || null
  })
}

export async function updateUserId(
  memberId: string,
  userId: string
): Promise<void> {
  await db.update(members).set({ userId }).where(eq(members.id, memberId))
}

export async function findByEmail(email: string): Promise<Member | null> {
  return withSpan('find-member-by-email', async () => {
    const [result] = await db
      .select()
      .from(members)
      .where(eq(members.email, email))
    return result || null
  })
}

const ROLE_STRENGTH: Record<MembershipRole, number> = {
  viewer: 0,
  editor: 1,
  owner: 2,
}

function membershipsOf(tx: Transaction, memberId: string) {
  return tx
    .select({ workspaceId: memberships.workspaceId, role: memberships.role })
    .from(memberships)
    .where(eq(memberships.memberId, memberId))
}

// Moves everything a shadow member holds to the real member, then deletes the
// shadow member. Runs in the caller's transaction.
export async function mergeMembersWithTransaction(
  tx: Transaction,
  shadowMemberId: string,
  realMemberId: string
): Promise<void> {
  return withSpan('merge-members-with-transaction', () =>
    mergeMembers(tx, shadowMemberId, realMemberId)
  )
}

async function mergeMembers(
  tx: Transaction,
  shadowMemberId: string,
  realMemberId: string
): Promise<void> {
  const realRoles = new Map(
    (await membershipsOf(tx, realMemberId)).map(m => [m.workspaceId, m.role])
  )
  const shared = (await membershipsOf(tx, shadowMemberId)).filter(m =>
    realRoles.has(m.workspaceId)
  )

  // Where both are members, the real member keeps the stronger of the two
  // roles: a shadow owner must not leave its workspace without an owner.
  for (const shadow of shared) {
    const realRole = realRoles.get(shadow.workspaceId)
    if (realRole && ROLE_STRENGTH[shadow.role] <= ROLE_STRENGTH[realRole]) {
      continue
    }
    await tx
      .update(memberships)
      .set({ role: shadow.role })
      .where(
        and(
          eq(memberships.memberId, realMemberId),
          eq(memberships.workspaceId, shadow.workspaceId)
        )
      )
  }

  if (shared.length > 0) {
    await tx.delete(memberships).where(
      and(
        eq(memberships.memberId, shadowMemberId),
        inArray(
          memberships.workspaceId,
          shared.map(m => m.workspaceId)
        )
      )
    )
  }

  // Transfer remaining memberships to real member
  await tx
    .update(memberships)
    .set({ memberId: realMemberId })
    .where(eq(memberships.memberId, shadowMemberId))

  // Workspaces the shadow member owns (created through the bot) now belong
  // to the real member. owner_id has no foreign key, so it would dangle.
  await tx
    .update(workspaces)
    .set({ ownerId: realMemberId, updatedAt: new Date() })
    .where(eq(workspaces.ownerId, shadowMemberId))

  // Transfer bookmarks to real member
  await tx
    .update(bookmarks)
    .set({ memberId: realMemberId, updatedAt: new Date() })
    .where(eq(bookmarks.memberId, shadowMemberId))

  // shortcut: every identity of the shadow member is deleted and the caller
  // creates the linked one again, move the others to the real member when a
  // shadow member can hold identities on two platforms
  await tx
    .delete(memberPlatformIdentities)
    .where(eq(memberPlatformIdentities.memberId, shadowMemberId))

  // Delete shadow member
  await tx.delete(members).where(eq(members.id, shadowMemberId))
}
