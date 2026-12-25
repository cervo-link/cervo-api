import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { CannotCreateDuplicatedMember } from '@/domain/errors/cannot-create-duplicated-member'
import { DomainError } from '@/domain/errors/domain-error'
import { makeBookmark } from '@/tests/factories/make-bookmark'
import {
  makeMember,
  makeRawMember,
  makeShadowMember,
} from '@/tests/factories/make-member'
import { makeMemberPlatformIdentity } from '@/tests/factories/make-member-platform-identity'
import { makeMembership } from '@/tests/factories/make-membership'
import { makeWorkspace } from '@/tests/factories/make-workspace'
import { unwrapOrThrow } from '@/tests/factories/unwrap'
import { executeTransaction } from '../utils/transactions'
import { findBookmarkById } from './bookmark-repository'
import { findIdentitiesByMemberId } from './member-platform-identities-repository'
import {
  findByEmail,
  findById,
  findByUserId,
  insertMember,
  insertMemberWithTransaction,
  insertMemberWithWorkspace,
  mergeMembersWithTransaction,
  updateUserId,
} from './members-repository'
import {
  findMembershipRole,
  listWorkspaceMembers,
} from './membership-repository'
import {
  findById as findWorkspaceById,
  findByMemberId as findWorkspacesOf,
} from './workspaces-repository'

describe('members-repository', () => {
  describe('insertMember', () => {
    it('should insert a member and return it', async () => {
      const raw = makeRawMember()
      const result = await insertMember(raw)

      expect(result).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          name: raw.name,
          email: raw.email,
          username: raw.username,
          active: true,
        })
      )
    })

    it('should return CannotCreateDuplicatedMember on duplicate email', async () => {
      const member = await makeMember()
      const result = await insertMember(makeRawMember({ email: member.email }))

      expect(result).toBeInstanceOf(CannotCreateDuplicatedMember)
    })

    it('should return CannotCreateDuplicatedMember on duplicate username', async () => {
      const member = await makeMember()
      const result = await insertMember(
        makeRawMember({ username: member.username })
      )

      expect(result).toBeInstanceOf(CannotCreateDuplicatedMember)
    })
  })

  describe('insertMemberWithTransaction', () => {
    it('should insert a member within a transaction', async () => {
      const raw = makeRawMember()
      const result = await executeTransaction(tx =>
        insertMemberWithTransaction(tx, raw)
      )

      expect(result).toEqual(
        expect.objectContaining({ email: raw.email, username: raw.username })
      )
    })
  })

  describe('insertMemberWithWorkspace', () => {
    const personal = {
      name: 'Personal',
      isPublic: false,
      isPersonal: true,
      active: true,
    }

    it('should create the member as the owner of the workspace', async () => {
      const member = unwrapOrThrow(
        await insertMemberWithWorkspace(makeRawMember(), personal)
      )

      const [workspace] = await findWorkspacesOf(member.id)
      expect(workspace).toMatchObject({
        ownerId: member.id,
        isPersonal: true,
        role: 'owner',
      })
    })

    it('should leave no member behind when the workspace cannot be created', async () => {
      const taken = await makeWorkspace()
      const raw = makeRawMember()

      // The workspace id is already in use, so the second insert fails.
      const result = await insertMemberWithWorkspace(raw, {
        ...personal,
        id: taken.id,
      })

      expect(result).toBeInstanceOf(DomainError)
      expect(await findByEmail(raw.email as string)).toBeNull()
    })
  })

  describe('mergeMembersWithTransaction', () => {
    function merge(shadowMemberId: string, realMemberId: string) {
      return executeTransaction(tx =>
        mergeMembersWithTransaction(tx, shadowMemberId, realMemberId)
      )
    }

    it('should move the bookmarks of the shadow member to the real member', async () => {
      const real = await makeMember()
      const shadow = await makeShadowMember()
      const workspace = await makeWorkspace({ ownerId: real.id })
      const first = await makeBookmark({
        workspaceId: workspace.id,
        memberId: shadow.id,
      })
      const second = await makeBookmark({
        workspaceId: workspace.id,
        memberId: shadow.id,
      })

      await merge(shadow.id, real.id)

      expect((await findBookmarkById(first.id))?.memberId).toBe(real.id)
      expect((await findBookmarkById(second.id))?.memberId).toBe(real.id)
    })

    it('should hand the workspaces of the shadow member over to the real member', async () => {
      const real = await makeMember()
      const shadow = await makeShadowMember()
      const workspace = await makeWorkspace({ ownerId: shadow.id })
      await makeMembership(workspace.id, shadow.id, 'owner')

      await merge(shadow.id, real.id)

      expect((await findWorkspaceById(workspace.id))?.ownerId).toBe(real.id)
      expect(await findMembershipRole(workspace.id, real.id)).toBe('owner')
    })

    it('should move the memberships of the shadow member to the real member', async () => {
      const real = await makeMember()
      const shadow = await makeShadowMember()
      const workspace = await makeWorkspace({ ownerId: real.id })
      await makeMembership(workspace.id, shadow.id)

      await merge(shadow.id, real.id)

      expect(await findMembershipRole(workspace.id, real.id)).toBe('viewer')
      expect(await findMembershipRole(workspace.id, shadow.id)).toBeNull()
    })

    it('should keep one membership, with the role of the real member when it is the stronger', async () => {
      const real = await makeMember()
      const shadow = await makeShadowMember()
      const workspace = await makeWorkspace({ ownerId: real.id })
      await makeMembership(workspace.id, real.id, 'editor')
      await makeMembership(workspace.id, shadow.id)

      await merge(shadow.id, real.id)

      expect(await findMembershipRole(workspace.id, real.id)).toBe('editor')
      expect(await listWorkspaceMembers(workspace.id)).toHaveLength(1)
    })

    it('should give the real member the role of the shadow member when it is the stronger', async () => {
      const real = await makeMember()
      const shadow = await makeShadowMember()
      const other = await makeMember()
      const owned = await makeWorkspace({ ownerId: shadow.id })
      await makeMembership(owned.id, shadow.id, 'owner')
      await makeMembership(owned.id, real.id, 'viewer')
      const shared = await makeWorkspace({ ownerId: other.id })
      await makeMembership(shared.id, shadow.id, 'editor')
      await makeMembership(shared.id, real.id, 'viewer')

      await merge(shadow.id, real.id)

      expect(await findMembershipRole(owned.id, real.id)).toBe('owner')
      expect(await findMembershipRole(shared.id, real.id)).toBe('editor')
    })

    it('should delete the shadow member and its identities', async () => {
      const real = await makeMember()
      const shadow = await makeShadowMember()
      await makeMemberPlatformIdentity({ memberId: shadow.id })

      await merge(shadow.id, real.id)

      expect(await findById(shadow.id)).toBeNull()
      expect(await findIdentitiesByMemberId(shadow.id)).toHaveLength(0)
    })
  })

  describe('findById', () => {
    it('should return the member when found', async () => {
      const member = await makeMember()
      const result = await findById(member.id)

      expect(result).toEqual(expect.objectContaining({ id: member.id }))
    })

    it('should return null when not found', async () => {
      const result = await findById('00000000-0000-0000-0000-000000000000')

      expect(result).toBeNull()
    })
  })

  describe('findByEmail', () => {
    it('should return the member when found', async () => {
      const member = await makeMember()
      const result = await findByEmail(member.email as string)

      expect(result).toEqual(expect.objectContaining({ id: member.id }))
    })

    it('should return null when not found', async () => {
      const result = await findByEmail(
        `nonexistent-${randomUUID()}@example.com`
      )

      expect(result).toBeNull()
    })
  })

  describe('findByUserId', () => {
    it('should return the member when userId matches', async () => {
      const raw = makeRawMember()
      const userId = `user-${randomUUID()}`
      const inserted = await insertMember({ ...raw, userId })

      const result = await findByUserId(userId)

      expect(result).toEqual(
        expect.objectContaining({ id: (inserted as { id: string }).id, userId })
      )
    })

    it('should return null when userId not found', async () => {
      const result = await findByUserId(`nonexistent-user-${randomUUID()}`)

      expect(result).toBeNull()
    })
  })

  describe('updateUserId', () => {
    it('should update the userId of a member', async () => {
      const member = await makeMember()
      const newUserId = 'updated-user-id'

      await updateUserId(member.id, newUserId)

      const updated = await findById(member.id)
      expect(updated?.userId).toBe(newUserId)
    })
  })
})
