import type { DomainError } from '@/domain/errors/domain-error'
import { MemberNotFound } from '@/domain/errors/member-not-found'
import { NotAShadowMember } from '@/domain/errors/not-a-shadow-member'
import {
  findById,
  mergeMembersWithTransaction,
} from '@/infra/db/repositories/members-repository'
import { executeTransaction } from '@/infra/db/utils/transactions'
import { withSpan } from '@/infra/utils/with-span'

export async function mergeMembers(
  shadowMemberId: string,
  realMemberId: string
): Promise<DomainError | null> {
  return withSpan('merge-members', async () => {
    const shadowMember = await findById(shadowMemberId)
    if (!shadowMember) return new MemberNotFound()
    if (shadowMember.userId !== null) return new NotAShadowMember()

    const realMember = await findById(realMemberId)
    if (!realMember) return new MemberNotFound()

    await executeTransaction(tx =>
      mergeMembersWithTransaction(tx, shadowMemberId, realMemberId)
    )
    return null
  })
}
