import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { CannotCreateDuplicatedMember } from '@/domain/errors/cannot-create-duplicated-member'
import { DomainError } from '@/domain/errors/domain-error'
import { findMembership } from '@/infra/db/repositories/membership-repository'
import { findByOwnerId } from '@/infra/db/repositories/workspaces-repository'
import { makeMember, makeRawMember } from '@/tests/factories/make-member'
import { unwrapOrThrow } from '@/tests/factories/unwrap'
import { createMemberFromOAuth } from './create-member-from-oauth-service'

describe('createMemberFromOAuth', () => {
  it('should create a member with the given data', async () => {
    const raw = makeRawMember()

    const result = await createMemberFromOAuth({
      userId: 'user-id-123',
      name: raw.name ?? '',
      email: raw.email ?? '',
    })

    expect(result).toEqual({
      id: expect.any(String),
      userId: 'user-id-123',
      name: raw.name,
      username: expect.any(String),
      email: raw.email,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
      active: true,
    })
  })

  it('should create a Personal workspace owned by the new member', async () => {
    const raw = makeRawMember()

    const result = await createMemberFromOAuth({
      userId: 'user-id-456',
      name: raw.name ?? '',
      email: raw.email ?? '',
    })

    expect(result).not.toBeInstanceOf(DomainError)

    const member = result as Awaited<
      ReturnType<typeof createMemberFromOAuth>
    > & { id: string }

    const workspace = await findByOwnerId(member.id)

    expect(workspace).toEqual(
      expect.objectContaining({
        name: 'Personal',
        ownerId: member.id,
        isPublic: false,
        active: true,
      })
    )
  })

  it('should add the member as a member of the Personal workspace', async () => {
    const raw = makeRawMember()

    const result = await createMemberFromOAuth({
      userId: 'user-id-789',
      name: raw.name ?? '',
      email: raw.email ?? '',
    })

    expect(result).not.toBeInstanceOf(DomainError)

    const member = result as { id: string }
    const workspace = await findByOwnerId(member.id)

    expect(workspace).not.toBeNull()

    const membership = await findMembership(
      (workspace as NonNullable<typeof workspace>).id,
      member.id
    )

    expect(membership).toEqual(
      expect.objectContaining({
        memberId: member.id,
        workspaceId: (workspace as NonNullable<typeof workspace>).id,
      })
    )
  })

  it('should return the created member', async () => {
    const raw = makeRawMember()

    const result = await createMemberFromOAuth({
      userId: 'user-id-abc',
      name: raw.name ?? '',
      email: raw.email ?? '',
    })

    expect(result).not.toBeInstanceOf(DomainError)
    expect(result).toHaveProperty('id')
    expect(result).toHaveProperty('email', raw.email)
  })

  it('should return DomainError and not create a workspace when member creation fails', async () => {
    const existing = await makeMember()

    const result = await createMemberFromOAuth({
      userId: 'user-id-dup',
      name: 'Duplicate User',
      email: existing.email ?? '',
    })

    expect(result).toBeInstanceOf(CannotCreateDuplicatedMember)

    const workspace = await findByOwnerId(existing.id)
    expect(workspace).toBeNull()
  })

  it('should give the second member a different username when two emails share the local part', async () => {
    const localPart = `shared_${randomUUID().replaceAll('-', '')}`

    const first = unwrapOrThrow(
      await createMemberFromOAuth({
        userId: 'user-id-first',
        name: 'First',
        email: `${localPart}@a.example`,
      })
    )
    const second = unwrapOrThrow(
      await createMemberFromOAuth({
        userId: 'user-id-second',
        name: 'Second',
        email: `${localPart}@b.example`,
      })
    )

    expect(first.username).toBe(localPart)
    expect(second.username).toMatch(new RegExp(`^${localPart}_[0-9a-f]{6}$`))
  })
})
