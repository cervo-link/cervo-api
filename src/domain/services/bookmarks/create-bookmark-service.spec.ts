import { describe, expect, it, vi } from 'vitest'
import { BookmarkAlreadyExists } from '@/domain/errors/bookmark-already-exists'
import { findBookmarkById } from '@/infra/db/repositories/bookmark-repository'
import { makeBookmark } from '@/tests/factories/make-bookmark'
import { makeRawEmbedding } from '@/tests/factories/make-embedding'
import { makeMember } from '@/tests/factories/make-member'
import { makeMembership } from '@/tests/factories/make-membership'
import { makeWorkspace } from '@/tests/factories/make-workspace'
import { unwrapOrThrow } from '@/tests/factories/unwrap'
import { createBookmark } from './create-bookmark-service'

const scrappingService = { scrapping: vi.fn().mockResolvedValue('content') }
const embeddingService = {
  generateEmbedding: vi.fn().mockResolvedValue(makeRawEmbedding()),
}
const summarizeService = {
  summarize: vi.fn().mockResolvedValue('summary'),
  generateTitle: vi.fn().mockResolvedValue('Title'),
  generateTags: vi.fn().mockResolvedValue(['tag1']),
  explain: vi.fn(),
}

async function makeWorkspaceWithMember() {
  const member = await makeMember()
  const workspace = await makeWorkspace()
  await makeMembership(workspace.id, member.id)
  return { workspaceId: workspace.id, memberId: member.id }
}

function save(
  target: { workspaceId: string; memberId: string },
  url: string,
  scrapping = scrappingService
) {
  return createBookmark(
    { ...target, url },
    scrapping,
    embeddingService,
    summarizeService
  )
}

describe('createBookmark', () => {
  it('should return a bookmark with status submitted immediately', async () => {
    const target = await makeWorkspaceWithMember()

    const result = unwrapOrThrow(await save(target, 'https://example.com'))

    expect(result.status).toBe('submitted')
    expect(result.url).toBe('https://example.com')
  })

  it('should return the bookmark before processing completes', async () => {
    const target = await makeWorkspaceWithMember()
    const neverFinishes = {
      scrapping: vi.fn(() => new Promise<string>(() => {})),
    }

    const result = unwrapOrThrow(
      await save(target, 'https://example.com/slow', neverFinishes)
    )

    expect(result.status).toBe('submitted')
  })

  it('should refuse a link that the workspace already holds', async () => {
    const target = await makeWorkspaceWithMember()
    unwrapOrThrow(await save(target, 'https://example.com/once'))

    const result = await save(target, 'https://example.com/once')

    expect(result).toBeInstanceOf(BookmarkAlreadyExists)
  })

  it('should accept the same link in another workspace', async () => {
    const first = await makeWorkspaceWithMember()
    const second = await makeWorkspaceWithMember()
    unwrapOrThrow(await save(first, 'https://example.com/shared'))

    const result = unwrapOrThrow(
      await save(second, 'https://example.com/shared')
    )

    expect(result.workspaceId).toBe(second.workspaceId)
  })

  it('should process a failed link again when it is saved again', async () => {
    const target = await makeWorkspaceWithMember()
    const failed = await makeBookmark({
      ...target,
      url: 'https://example.com/flaky',
      status: 'failed',
      failureReason: 'scraping failed',
    })

    const result = unwrapOrThrow(
      await save(target, 'https://example.com/flaky')
    )

    expect(result.id).toBe(failed.id)
    expect(result.status).toBe('submitted')
    expect(result.failureReason).toBeNull()
    await vi.waitFor(async () => {
      expect((await findBookmarkById(failed.id))?.status).toBe('ready')
    })
  })
})
