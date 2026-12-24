import { faker } from '@faker-js/faker'
import { describe, expect, it } from 'vitest'
import { MemberNotFound } from '@/domain/errors/member-not-found'
import { NotAShadowMember } from '@/domain/errors/not-a-shadow-member'
import { findBookmarkById } from '@/infra/db/repositories/bookmark-repository'
import { findIdentitiesByMemberId } from '@/infra/db/repositories/member-platform-identities-repository'
import { findById } from '@/infra/db/repositories/members-repository'
import {
  findMembershipRole,
  listWorkspaceMembers,
} from '@/infra/db/repositories/membership-repository'
import { findById as findWorkspaceById } from '@/infra/db/repositories/workspaces-repository'
import { makeBookmark } from '@/tests/factories/make-bookmark'
import { makeMember, makeShadowMember } from '@/tests/factories/make-member'
import { makeMemberPlatformIdentity } from '@/tests/factories/make-member-platform-identity'
import { makeMembership } from '@/tests/factories/make-membership'
import { makeWorkspace } from '@/tests/factories/make-workspace'
import { mergeMembers } from './merge-members-service'

describe('mergeMembers', () => {
  it('should migrate bookmarks from shadow member to real member', async () => {
    const real = await makeMember()
    const shadow = await makeMember({
      email: null,
      username: null,
      userId: null,
    })
    const workspace = await makeWorkspace({ ownerId: real.id })

    const first = await makeBookmark({
      workspaceId: workspace.id,
      memberId: shadow.id,
    })
    const second = await makeBookmark({
      workspaceId: workspace.id,
      memberId: shadow.id,
    })

    const result = await mergeMembers(shadow.id, real.id)

    expect(result).toBeNull()
    expect((await findBookmarkById(first.id))?.memberId).toBe(real.id)
    expect((await findBookmarkById(second.id))?.memberId).toBe(real.id)
  })

  it('should hand the workspaces of the shadow member over to the real member', async () => {
    const real = await makeMember()
    const shadow = await makeShadowMember()
    const workspace = await makeWorkspace({ ownerId: shadow.id })
    await makeMembership(workspace.id, shadow.id, 'owner')

    const result = await mergeMembers(shadow.id, real.id)

    expect(result).toBeNull()
    expect((await findWorkspaceById(workspace.id))?.ownerId).toBe(real.id)
    expect(await findMembershipRole(workspace.id, real.id)).toBe('owner')
  })

  it('should migrate memberships from shadow to real member', async () => {
    const real = await makeMember()
    const shadow = await makeMember({
      email: null,
      username: null,
      userId: null,
    })
    const workspace = await makeWorkspace({ ownerId: real.id })

    await makeMembership(workspace.id, shadow.id)

    const result = await mergeMembers(shadow.id, real.id)

    expect(result).toBeNull()
    expect(await findMembershipRole(workspace.id, real.id)).toBe('viewer')
    expect(await findMembershipRole(workspace.id, shadow.id)).toBeNull()
  })

  it('should skip memberships where real member is already a member', async () => {
    const real = await makeMember()
    const shadow = await makeMember({
      email: null,
      username: null,
      userId: null,
    })
    const workspace = await makeWorkspace({ ownerId: real.id })

    await makeMembership(workspace.id, real.id, 'editor')
    await makeMembership(workspace.id, shadow.id)

    const result = await mergeMembers(shadow.id, real.id)

    expect(result).toBeNull()
    expect(await findMembershipRole(workspace.id, real.id)).toBe('editor')
    expect(await listWorkspaceMembers(workspace.id)).toHaveLength(1)
  })

  it('should keep the stronger role when both are members of a workspace', async () => {
    const real = await makeMember()
    const shadow = await makeShadowMember()
    const other = await makeMember()
    const owned = await makeWorkspace({ ownerId: shadow.id })
    await makeMembership(owned.id, shadow.id, 'owner')
    await makeMembership(owned.id, real.id, 'viewer')
    const shared = await makeWorkspace({ ownerId: other.id })
    await makeMembership(shared.id, shadow.id, 'editor')
    await makeMembership(shared.id, real.id, 'viewer')

    await mergeMembers(shadow.id, real.id)

    expect(await findMembershipRole(owned.id, real.id)).toBe('owner')
    expect(await findMembershipRole(shared.id, real.id)).toBe('editor')
  })

  it('should delete shadow member and its identities after merge', async () => {
    const real = await makeMember()
    const shadow = await makeMember({
      email: null,
      username: null,
      userId: null,
    })
    await makeMemberPlatformIdentity({
      memberId: shadow.id,
      provider: 'discord',
    })

    await mergeMembers(shadow.id, real.id)

    const deletedMember = await findById(shadow.id)
    expect(deletedMember).toBeNull()

    const remainingIdentities = await findIdentitiesByMemberId(shadow.id)
    expect(remainingIdentities).toHaveLength(0)
  })

  it('should return NotAShadowMember when shadow has a userId', async () => {
    const real = await makeMember()
    const notShadow = await makeMember({ userId: faker.string.uuid() })

    const result = await mergeMembers(notShadow.id, real.id)

    expect(result).toBeInstanceOf(NotAShadowMember)
  })

  it('should return MemberNotFound when shadowMemberId does not exist', async () => {
    const real = await makeMember()

    const result = await mergeMembers(
      '00000000-0000-0000-0000-000000000000',
      real.id
    )

    expect(result).toBeInstanceOf(MemberNotFound)
  })

  it('should return MemberNotFound when realMemberId does not exist', async () => {
    const shadow = await makeMember({
      email: null,
      username: null,
      userId: null,
    })

    const result = await mergeMembers(
      shadow.id,
      '00000000-0000-0000-0000-000000000000'
    )

    expect(result).toBeInstanceOf(MemberNotFound)
  })

  it('should not modify real member when merge fails', async () => {
    const real = await makeMember()
    const realBefore = await findById(real.id)

    await mergeMembers('00000000-0000-0000-0000-000000000000', real.id)

    const realAfter = await findById(real.id)
    expect(realAfter).toEqual(realBefore)
  })
})
