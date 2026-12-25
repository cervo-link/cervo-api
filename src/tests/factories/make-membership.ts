import { insertMembership } from '@/infra/db/repositories/membership-repository'
import type { MembershipRole } from '@/infra/db/schema'
import { unwrapOrThrow } from './unwrap'

export async function makeMembership(
  workspaceId: string,
  memberId: string,
  role: MembershipRole = 'viewer'
) {
  return unwrapOrThrow(await insertMembership({ workspaceId, memberId, role }))
}
