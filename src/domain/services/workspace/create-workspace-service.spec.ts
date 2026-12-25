import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { DomainError } from '@/domain/errors/domain-error'
import { MemberNotFound } from '@/domain/errors/member-not-found'
import { db } from '@/infra/db'
import { findMembershipRole } from '@/infra/db/repositories/membership-repository'
import { workspaces } from '@/infra/db/schema'
import { makeMember } from '@/tests/factories/make-member'
import {
  makeRawWorkspace,
  makeWorkspace,
} from '@/tests/factories/make-workspace'
import { unwrapOrThrow } from '@/tests/factories/unwrap'
import { createWorkspace } from './create-workspace-service'

describe('createWorkspace', () => {
  it('should create a workspace', async () => {
    const owner = await makeMember()
    const workspace = makeRawWorkspace({ ownerId: owner.id })

    const result = unwrapOrThrow(await createWorkspace(workspace))

    expect(result.ownerId).toBe(owner.id)
    expect(await findMembershipRole(result.id, owner.id)).toBe('owner')
  })

  it('should not create a workspace for an owner that does not exist', async () => {
    const name = `orphan-${randomUUID()}`

    const result = await createWorkspace(
      makeRawWorkspace({ ownerId: randomUUID(), name })
    )

    expect(result).toBeInstanceOf(MemberNotFound)
    const rows = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.name, name))
    expect(rows).toEqual([])
  })

  it('should create two workspaces for different owners', async () => {
    const owner1 = await makeMember()
    const owner2 = await makeMember()

    await makeWorkspace({ ownerId: owner1.id })
    const result = await createWorkspace(
      makeRawWorkspace({ ownerId: owner2.id })
    )

    expect(unwrapOrThrow(result).ownerId).toBe(owner2.id)
  })

  it('should return DomainError when ownerId is null', async () => {
    const owner = await makeMember()
    const raw = makeRawWorkspace({ ownerId: owner.id })

    const result = await createWorkspace({ ...raw, ownerId: null })

    expect(result).toBeInstanceOf(DomainError)
    expect((result as DomainError).status).toBe(400)
  })
})
