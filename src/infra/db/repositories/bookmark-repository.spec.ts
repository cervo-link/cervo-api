import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { DomainError } from '@/domain/errors/domain-error'
import { makeRawBookmark } from '@/tests/factories/make-bookmark'
import { makeMember } from '@/tests/factories/make-member'
import { insertBookmark } from './bookmark-repository'

describe('insertBookmark', () => {
  it('should not return the driver error when the insert fails', async () => {
    const member = await makeMember()

    // No such workspace: the foreign key refuses the row.
    const result = await insertBookmark(
      makeRawBookmark({ workspaceId: randomUUID(), memberId: member.id })
    )

    expect(result).toBeInstanceOf(DomainError)
    expect((result as DomainError).message).toBe('Failed to create bookmark')
  })
})
