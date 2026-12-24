import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { CannotCreateDuplicatedMember } from '@/domain/errors/cannot-create-duplicated-member'
import { DomainError } from '@/domain/errors/domain-error'
import { makeMember, makeRawMember } from '@/tests/factories/make-member'
import { makeWorkspace } from '@/tests/factories/make-workspace'
import { unwrapOrThrow } from '@/tests/factories/unwrap'
import { executeTransaction } from '../utils/transactions'
import {
  findByEmail,
  findById,
  findByUserId,
  insertMember,
  insertMemberWithTransaction,
  insertMemberWithWorkspace,
  updateUserId,
} from './members-repository'
import { findByMemberId as findWorkspacesOf } from './workspaces-repository'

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
