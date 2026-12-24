import type { InsertWorkspace, Workspace } from '@/domain/entities/workspace'
import { DomainError } from '@/domain/errors/domain-error'
import { MemberNotFound } from '@/domain/errors/member-not-found'
import { findById as findMemberById } from '@/infra/db/repositories/members-repository'
import { insertWorkspaceWithOwner } from '@/infra/db/repositories/workspaces-repository'
import { withSpan } from '@/infra/utils/with-span'

export async function createWorkspace(
  workspace: InsertWorkspace
): Promise<Workspace | DomainError> {
  return withSpan('create-workspace', async () => {
    if (!workspace.ownerId) {
      return new DomainError('Owner ID is required', 400)
    }

    const owner = await findMemberById(workspace.ownerId)
    if (!owner) return new MemberNotFound()

    return insertWorkspaceWithOwner(workspace, workspace.ownerId)
  })
}
