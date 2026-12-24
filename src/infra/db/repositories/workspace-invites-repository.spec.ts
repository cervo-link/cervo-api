import { describe, expect, it } from 'vitest'
import { DomainError } from '@/domain/errors/domain-error'
import { makeMember } from '@/tests/factories/make-member'
import { makeWorkspace } from '@/tests/factories/make-workspace'
import { findMembershipRole } from './membership-repository'
import { insertMembershipFromInvite } from './workspace-invites-repository'

describe('workspace-invites-repository', () => {
  describe('insertMembershipFromInvite', () => {
    it('should not keep the membership when the invite cannot be marked as used', async () => {
      const owner = await makeMember()
      const guest = await makeMember()
      const workspace = await makeWorkspace({ ownerId: owner.id })

      // PostgreSQL refuses a NUL byte in a text value. The membership is
      // written first, so only the second write, on the invite, fails.
      const result = await insertMembershipFromInvite(
        { memberId: guest.id, workspaceId: workspace.id, role: 'viewer' },
        '\u0000'
      )

      expect(result).toBeInstanceOf(DomainError)
      expect(await findMembershipRole(workspace.id, guest.id)).toBeNull()
    })
  })
})
