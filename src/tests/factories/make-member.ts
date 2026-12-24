import { randomUUID } from 'node:crypto'
import { faker } from '@faker-js/faker'

import type { InsertMember } from '@/domain/entities/member'
import { insertMember } from '@/infra/db/repositories/members-repository'
import { unwrapOrThrow } from './unwrap'

type Overrides = Partial<InsertMember>

export function makeRawMember(overrides: Overrides = {}): InsertMember {
  return {
    name: faker.person.fullName(),
    email: `${randomUUID()}@example.com`,
    active: true,
    username: `user_${randomUUID()}`,
    ...overrides,
  }
}

export async function makeMember(overrides: Overrides = {}) {
  return unwrapOrThrow(await insertMember(makeRawMember(overrides)))
}

export async function makeShadowMember(overrides: Overrides = {}) {
  return unwrapOrThrow(
    await insertMember(
      makeRawMember({ ...overrides, email: null, username: null, userId: null })
    )
  )
}
