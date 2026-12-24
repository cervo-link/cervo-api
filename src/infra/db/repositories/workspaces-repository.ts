import { eq, getTableColumns } from 'drizzle-orm'
import type { InsertWorkspace, Workspace } from '@/domain/entities/workspace'
import { CannotCreateWorkspaceAlreadyExists } from '@/domain/errors/cannot-create-workspace-already-exists'
import type { DomainError } from '@/domain/errors/domain-error'
import { db } from '@/infra/db'
import type { MembershipRole } from '@/infra/db/schema'
import { schema } from '@/infra/db/schema'
import { handleInsertError } from '@/infra/db/utils/insert-with-error-handling'
import type { Transaction } from '@/infra/db/utils/transactions'
import { withSpan } from '@/infra/utils/with-span'

export async function insertWorkspace(
  workspace: InsertWorkspace
): Promise<Workspace | DomainError> {
  return withSpan('insert-workspace', () =>
    handleInsertError(
      () => db.insert(schema.workspaces).values(workspace).returning(),
      CannotCreateWorkspaceAlreadyExists,
      'Failed to insert workspace'
    )
  )
}

export async function insertWorkspaceWithOwnerWithTransaction(
  tx: Transaction,
  workspace: InsertWorkspace,
  ownerId: string
): Promise<Workspace[]> {
  const created = await tx
    .insert(schema.workspaces)
    .values({ ...workspace, ownerId })
    .returning()
  const workspaceId = created[0]?.id
  if (!workspaceId) return []

  await tx
    .insert(schema.memberships)
    .values({ memberId: ownerId, workspaceId, role: 'owner' })
  return created
}

// A workspace without its owner membership cannot be opened by anyone, so
// both rows are written in one transaction.
export async function insertWorkspaceWithOwner(
  workspace: InsertWorkspace,
  ownerId: string
): Promise<Workspace | DomainError> {
  return withSpan('insert-workspace-with-owner', () =>
    handleInsertError(
      () =>
        db.transaction(tx =>
          insertWorkspaceWithOwnerWithTransaction(tx, workspace, ownerId)
        ),
      CannotCreateWorkspaceAlreadyExists,
      'Failed to insert workspace'
    )
  )
}

export async function findById(id: string): Promise<Workspace | null> {
  return withSpan('find-workspace-by-id', async () => {
    const [result] = await db
      .select()
      .from(schema.workspaces)
      .where(eq(schema.workspaces.id, id))
    return result ?? null
  })
}

export async function findByOwnerId(
  ownerId: string
): Promise<Workspace | null> {
  return withSpan('find-workspace-by-owner-id', async () => {
    const [result] = await db
      .select()
      .from(schema.workspaces)
      .where(eq(schema.workspaces.ownerId, ownerId))
    return result || null
  })
}

export async function findByMemberId(
  memberId: string
): Promise<Array<Workspace & { role: MembershipRole }>> {
  return withSpan('find-workspaces-by-member-id', async () => {
    return db
      .select({
        ...getTableColumns(schema.workspaces),
        role: schema.memberships.role,
      })
      .from(schema.memberships)
      .innerJoin(
        schema.workspaces,
        eq(schema.memberships.workspaceId, schema.workspaces.id)
      )
      .where(eq(schema.memberships.memberId, memberId))
  })
}

export async function updateWorkspaceById(
  id: string,
  data: Partial<Pick<InsertWorkspace, 'name' | 'description' | 'isPublic'>>
): Promise<Workspace | null> {
  return withSpan('update-workspace-by-id', async () => {
    const [result] = await db
      .update(schema.workspaces)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(schema.workspaces.id, id))
      .returning()
    return result ?? null
  })
}

// Every table that references the workspace is cleared in one transaction, so
// a failure leaves the workspace intact instead of half deleted.
export async function deleteWorkspaceById(id: string): Promise<void> {
  return withSpan('delete-workspace-by-id', () =>
    db.transaction(async tx => {
      await tx
        .delete(schema.workspaceInvites)
        .where(eq(schema.workspaceInvites.workspaceId, id))
      await tx
        .delete(schema.memberships)
        .where(eq(schema.memberships.workspaceId, id))
      await tx
        .delete(schema.workspaceIntegrations)
        .where(eq(schema.workspaceIntegrations.workspaceId, id))
      await tx
        .delete(schema.bookmarks)
        .where(eq(schema.bookmarks.workspaceId, id))
      await tx.delete(schema.workspaces).where(eq(schema.workspaces.id, id))
    })
  )
}
