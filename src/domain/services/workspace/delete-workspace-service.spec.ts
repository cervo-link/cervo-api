import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { DomainError } from '@/domain/errors/domain-error'
import { findBookmarkById } from '@/infra/db/repositories/bookmark-repository'
import { findMembershipRole } from '@/infra/db/repositories/membership-repository'
import { findById } from '@/infra/db/repositories/workspaces-repository'
import { makeBookmark } from '@/tests/factories/make-bookmark'
import { makeMember } from '@/tests/factories/make-member'
import { makeMembership } from '@/tests/factories/make-membership'
import { makeWorkspace } from '@/tests/factories/make-workspace'
import { makeWorkspaceIntegration } from '@/tests/factories/make-workspace-integration'
import { unwrapOrThrow } from '@/tests/factories/unwrap'
import { createInvite } from './create-invite-service'
import { deleteWorkspace } from './delete-workspace-service'

describe('deleteWorkspace', () => {
  it('should delete a workspace', async () => {
    const owner = await makeMember()
    const workspace = await makeWorkspace({ ownerId: owner.id })

    const result = await deleteWorkspace(workspace.id)

    expect(result).toBeNull()
    expect(await findById(workspace.id)).toBeNull()
  })

  it('should delete a workspace together with its members, bookmarks, integrations and invites', async () => {
    const owner = await makeMember()
    const workspace = await makeWorkspace({ ownerId: owner.id })
    await makeMembership(workspace.id, owner.id, 'owner')
    const bookmark = await makeBookmark({
      workspaceId: workspace.id,
      memberId: owner.id,
    })
    await makeWorkspaceIntegration({ workspaceId: workspace.id })
    unwrapOrThrow(
      await createInvite(workspace.id, owner.id, 'invitee@example.com')
    )

    const result = await deleteWorkspace(workspace.id)

    expect(result).toBeNull()
    expect(await findById(workspace.id)).toBeNull()
    expect(await findBookmarkById(bookmark.id)).toBeNull()
    expect(await findMembershipRole(workspace.id, owner.id)).toBeNull()
  })

  it('should return 404 when workspace does not exist', async () => {
    const result = await deleteWorkspace(randomUUID())

    expect(result).toBeInstanceOf(DomainError)
    expect((result as DomainError).status).toBe(404)
  })

  it('should return 403 when workspace is personal', async () => {
    const owner = await makeMember()
    const workspace = await makeWorkspace({
      ownerId: owner.id,
      isPersonal: true,
    })

    const result = await deleteWorkspace(workspace.id)

    expect(result).toBeInstanceOf(DomainError)
    expect((result as DomainError).status).toBe(403)
  })
})
