import { createHash } from 'node:crypto'
import { faker } from '@faker-js/faker'

import type { InsertBookmark } from '@/domain/entities/bookmark'
import { insertBookmark } from '@/infra/db/repositories/bookmark-repository'
import { makeRawEmbedding } from './make-embedding'
import { unwrapOrThrow } from './unwrap'

type Overrides = Partial<Omit<InsertBookmark, 'workspaceId' | 'memberId'>> & {
  workspaceId: string
  memberId: string
}

export function makeRawBookmark(overrides: Overrides): InsertBookmark {
  const url = overrides.url ?? faker.internet.url()

  return {
    status: 'ready',
    title: faker.lorem.sentence(),
    description: faker.lorem.paragraph(),
    embedding: makeRawEmbedding(),
    ...overrides,
    url,
    urlHashId:
      overrides.urlHashId ?? createHash('sha256').update(url).digest('hex'),
  }
}

export async function makeBookmark(overrides: Overrides) {
  return unwrapOrThrow(await insertBookmark(makeRawBookmark(overrides)))
}
