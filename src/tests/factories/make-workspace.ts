import { faker } from '@faker-js/faker'

import type { InsertWorkspace } from '@/domain/entities/workspace'
import { db } from '@/infra/db'
import { schema } from '@/infra/db/schema'
import { makeMember } from './make-member'

type Overrides = Partial<InsertWorkspace> & { ownerId?: string }

export function makeRawWorkspace(overrides: Overrides = {}): InsertWorkspace {
  return {
    name: faker.company.name(),
    active: true,
    isPublic: false,
    isPersonal: false,
    description: faker.lorem.sentence(),
    ownerId: overrides.ownerId ?? '',
    ...overrides,
  }
}

export async function makeWorkspace(overrides: Overrides = {}) {
  const ownerId = overrides.ownerId ?? (await makeMember()).id
  // Inserted without an owner membership: specs add the memberships they need.
  const [workspace] = await db
    .insert(schema.workspaces)
    .values(makeRawWorkspace({ ...overrides, ownerId }))
    .returning()
  if (!workspace) throw new Error('Workspace was not created')
  return workspace
}
