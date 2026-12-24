import { sql } from 'drizzle-orm'
import { describe, expect, it, vi } from 'vitest'
import { BookmarkNotFound } from '@/domain/errors/bookmark-not-found'
import { BookmarkNotInFailedState } from '@/domain/errors/bookmark-not-in-failed-state'
import { DomainError } from '@/domain/errors/domain-error'
import { db } from '@/infra/db'
import { findBookmarkById } from '@/infra/db/repositories/bookmark-repository'
import { makeBookmark } from '@/tests/factories/make-bookmark'
import { makeRawEmbedding } from '@/tests/factories/make-embedding'
import { makeMember } from '@/tests/factories/make-member'
import { makeMembership } from '@/tests/factories/make-membership'
import { makeWorkspace } from '@/tests/factories/make-workspace'
import { retryBookmark } from './retry-bookmark-service'

function makeMockServices() {
  return {
    scrappingService: {
      scrapping: vi.fn().mockResolvedValue('scraped content'),
    },
    embeddingService: {
      generateEmbedding: vi.fn().mockResolvedValue(makeRawEmbedding()),
    },
    summarizeService: {
      summarize: vi.fn().mockResolvedValue('summary'),
      generateTitle: vi.fn().mockResolvedValue('Title'),
      generateTags: vi.fn().mockResolvedValue(['tag1']),
      explain: vi.fn(),
    },
  }
}

describe('retryBookmark', () => {
  it('should return BookmarkNotFound when bookmark does not exist', async () => {
    const { scrappingService, embeddingService, summarizeService } =
      makeMockServices()

    const result = await retryBookmark(
      '00000000-0000-0000-0000-000000000000',
      scrappingService,
      embeddingService,
      summarizeService
    )

    expect(result).toBeInstanceOf(BookmarkNotFound)
  })

  it('should return BookmarkNotInFailedState when bookmark is in submitted state', async () => {
    const member = await makeMember()
    const workspace = await makeWorkspace({ ownerId: member.id })
    await makeMembership(workspace.id, member.id)
    const bookmark = await makeBookmark({
      workspaceId: workspace.id,
      memberId: member.id,
      status: 'submitted',
    })
    const { scrappingService, embeddingService, summarizeService } =
      makeMockServices()

    const result = await retryBookmark(
      bookmark.id,
      scrappingService,
      embeddingService,
      summarizeService
    )

    expect(result).toBeInstanceOf(BookmarkNotInFailedState)
  })

  it('should return BookmarkNotInFailedState when bookmark is in ready state', async () => {
    const member = await makeMember()
    const workspace = await makeWorkspace({ ownerId: member.id })
    await makeMembership(workspace.id, member.id)
    const bookmark = await makeBookmark({
      workspaceId: workspace.id,
      memberId: member.id,
      status: 'ready',
    })
    const { scrappingService, embeddingService, summarizeService } =
      makeMockServices()

    const result = await retryBookmark(
      bookmark.id,
      scrappingService,
      embeddingService,
      summarizeService
    )

    expect(result).toBeInstanceOf(BookmarkNotInFailedState)
  })

  it('should reset status to submitted and return null for a failed bookmark', async () => {
    const member = await makeMember()
    const workspace = await makeWorkspace({ ownerId: member.id })
    await makeMembership(workspace.id, member.id)
    const bookmark = await makeBookmark({
      workspaceId: workspace.id,
      memberId: member.id,
      status: 'failed',
      failureReason: 'scraping failed',
    })
    const { scrappingService, embeddingService, summarizeService } =
      makeMockServices()

    const result = await retryBookmark(
      bookmark.id,
      scrappingService,
      embeddingService,
      summarizeService
    )

    expect(result).toBeNull()
    expect(result).not.toBeInstanceOf(DomainError)

    const updated = await findBookmarkById(bookmark.id)
    expect(updated?.status).toBe('submitted')
    expect(updated?.failureReason).toBeNull()
  })

  it('should trigger processing so the bookmark becomes ready', async () => {
    const member = await makeMember()
    const workspace = await makeWorkspace({ ownerId: member.id })
    await makeMembership(workspace.id, member.id)
    const bookmark = await makeBookmark({
      workspaceId: workspace.id,
      memberId: member.id,
      status: 'failed',
      failureReason: 'scraping failed',
    })
    const { scrappingService, embeddingService, summarizeService } =
      makeMockServices()

    await retryBookmark(
      bookmark.id,
      scrappingService,
      embeddingService,
      summarizeService
    )

    await vi.waitFor(async () => {
      const updated = await findBookmarkById(bookmark.id)
      expect(updated?.status).toBe('ready')
    })
  })

  it('should let only one of two concurrent retries start processing', async () => {
    const member = await makeMember()
    const workspace = await makeWorkspace({ ownerId: member.id })
    await makeMembership(workspace.id, member.id)
    const bookmark = await makeBookmark({
      workspaceId: workspace.id,
      memberId: member.id,
      status: 'failed',
      failureReason: 'scraping failed',
    })
    const { scrappingService, embeddingService, summarizeService } =
      makeMockServices()
    const retry = () =>
      retryBookmark(
        bookmark.id,
        scrappingService,
        embeddingService,
        summarizeService
      )

    // Open two connections first, so the calls below really overlap.
    await Promise.all([db.execute(sql`select 1`), db.execute(sql`select 1`)])

    const results = await Promise.all([retry(), retry()])

    expect(results.filter(result => result === null)).toHaveLength(1)
    expect(
      results.filter(result => result instanceof BookmarkNotInFailedState)
    ).toHaveLength(1)
    await vi.waitFor(async () => {
      const updated = await findBookmarkById(bookmark.id)
      expect(updated?.status).toBe('ready')
    })
    expect(scrappingService.scrapping).toHaveBeenCalledTimes(1)
  })

  it.each(['submitted', 'processing'])(
    'should retry a bookmark that a restart left in %s',
    async status => {
      const member = await makeMember()
      const workspace = await makeWorkspace({ ownerId: member.id })
      await makeMembership(workspace.id, member.id)
      const bookmark = await makeBookmark({
        workspaceId: workspace.id,
        memberId: member.id,
        status,
        updatedAt: new Date(Date.now() - 11 * 60 * 1000),
      })
      const { scrappingService, embeddingService, summarizeService } =
        makeMockServices()

      const result = await retryBookmark(
        bookmark.id,
        scrappingService,
        embeddingService,
        summarizeService
      )

      expect(result).toBeNull()
    }
  )

  it('should not retry a bookmark that is still being processed', async () => {
    const member = await makeMember()
    const workspace = await makeWorkspace({ ownerId: member.id })
    await makeMembership(workspace.id, member.id)
    const bookmark = await makeBookmark({
      workspaceId: workspace.id,
      memberId: member.id,
      status: 'processing',
    })
    const { scrappingService, embeddingService, summarizeService } =
      makeMockServices()

    const result = await retryBookmark(
      bookmark.id,
      scrappingService,
      embeddingService,
      summarizeService
    )

    expect(result).toBeInstanceOf(BookmarkNotInFailedState)
  })
})
