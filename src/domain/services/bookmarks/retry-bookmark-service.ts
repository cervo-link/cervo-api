import { BookmarkNotFound } from '@/domain/errors/bookmark-not-found'
import { BookmarkNotInFailedState } from '@/domain/errors/bookmark-not-in-failed-state'
import type { DomainError } from '@/domain/errors/domain-error'
import {
  claimBookmarkForRetry,
  findBookmarkById,
} from '@/infra/db/repositories/bookmark-repository'
import type { EmbeddingService } from '@/infra/ports/embedding'
import type { ScrappingService } from '@/infra/ports/scrapping'
import type { SummarizeService } from '@/infra/ports/summarize'
import { withSpan } from '@/infra/utils/with-span'
import { scheduleBookmarkProcessing } from './process-bookmark-service'

// Every adapter call times out long before this, so an unfinished bookmark
// this old was abandoned and can be processed again.
const STUCK_AFTER_MS = 10 * 60 * 1000

export async function retryBookmark(
  bookmarkId: string,
  scrappingService: ScrappingService,
  embeddingService: EmbeddingService,
  summarizeService: SummarizeService
): Promise<DomainError | null> {
  return withSpan('retry-bookmark', async () => {
    const claimed = await claimBookmarkForRetry(
      bookmarkId,
      new Date(Date.now() - STUCK_AFTER_MS)
    )
    if (!claimed) {
      // The row is read only to say why: missing, or not retryable.
      const bookmark = await findBookmarkById(bookmarkId)
      return bookmark ? new BookmarkNotInFailedState() : new BookmarkNotFound()
    }

    scheduleBookmarkProcessing(
      bookmarkId,
      scrappingService,
      embeddingService,
      summarizeService
    )

    return null
  })
}
