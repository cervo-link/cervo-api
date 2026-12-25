import {
  and,
  asc,
  eq,
  getTableColumns,
  inArray,
  lt,
  or,
  sql,
} from 'drizzle-orm'
import type { Bookmark, InsertBookmark } from '@/domain/entities/bookmark'
import { BookmarkAlreadyExists } from '@/domain/errors/bookmark-already-exists'
import type { DomainError } from '@/domain/errors/domain-error'
import { withSpan } from '@/infra/utils/with-span'
import { db } from '..'
import { schema } from '../schema'
import { handleInsertError } from '../utils/insert-with-error-handling'

type BookmarkUpdates = Partial<
  Pick<
    Bookmark,
    'status' | 'title' | 'description' | 'tags' | 'embedding' | 'failureReason'
  >
>

export async function insertBookmark(
  params: InsertBookmark
): Promise<Bookmark | DomainError> {
  return withSpan('insert-bookmark', () =>
    handleInsertError(
      () => db.insert(schema.bookmarks).values(params).returning(),
      BookmarkAlreadyExists,
      'Failed to create bookmark'
    )
  )
}

export async function findBookmarkByUrlHash(
  workspaceId: string,
  urlHashId: string
): Promise<Bookmark | null> {
  return withSpan('find-bookmark-by-url-hash', async () => {
    const [result] = await db
      .select()
      .from(schema.bookmarks)
      .where(
        and(
          eq(schema.bookmarks.workspaceId, workspaceId),
          eq(schema.bookmarks.urlHashId, urlHashId)
        )
      )
    return result ?? null
  })
}

// Resets a bookmark to "submitted" when it failed, or when it was left
// unfinished before `stuckBefore` (a restart loses the work in flight).
// One statement checks and writes, so concurrent callers cannot both win.
export async function claimBookmarkForRetry(
  id: string,
  stuckBefore: Date
): Promise<boolean> {
  return withSpan('claim-bookmark-for-retry', async () => {
    const claimed = await db
      .update(schema.bookmarks)
      .set({ status: 'submitted', failureReason: null, updatedAt: new Date() })
      .where(
        and(
          eq(schema.bookmarks.id, id),
          or(
            eq(schema.bookmarks.status, 'failed'),
            and(
              inArray(schema.bookmarks.status, ['submitted', 'processing']),
              lt(schema.bookmarks.updatedAt, stuckBefore)
            )
          )
        )
      )
      .returning({ id: schema.bookmarks.id })
    return claimed.length > 0
  })
}

export async function findBookmarkById(id: string): Promise<Bookmark | null> {
  return withSpan('find-bookmark-by-id', async () => {
    const [result] = await db
      .select()
      .from(schema.bookmarks)
      .where(eq(schema.bookmarks.id, id))
    return result || null
  })
}

export async function updateBookmark(
  id: string,
  updates: BookmarkUpdates
): Promise<void> {
  return withSpan('update-bookmark', async () => {
    await db
      .update(schema.bookmarks)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(schema.bookmarks.id, id))
  })
}

export async function deleteBookmark(id: string): Promise<boolean> {
  return withSpan('delete-bookmark', async () => {
    const result = await db
      .delete(schema.bookmarks)
      .where(eq(schema.bookmarks.id, id))
      .returning({ id: schema.bookmarks.id })
    return result.length > 0
  })
}

export async function findBookmarks(
  workspaceId: string,
  embedded: number[],
  limit: number
): Promise<Omit<Bookmark, 'embedding'>[]> {
  return withSpan('get-bookmarks', async () => {
    const { embedding: _embedding, ...columns } = getTableColumns(
      schema.bookmarks
    )

    const distance = sql<number>`embedding <=> ${JSON.stringify(embedded)}::vector`

    return db
      .select(columns)
      .from(schema.bookmarks)
      .where(
        and(
          eq(schema.bookmarks.workspaceId, workspaceId),
          eq(schema.bookmarks.visible, true),
          lt(distance, 0.7)
        )
      )
      .orderBy(asc(distance))
      .limit(limit)
  })
}

export async function findBookmarksAcrossWorkspaces(
  workspaceIds: string[],
  embedded: number[],
  limit: number
): Promise<Omit<Bookmark, 'embedding'>[]> {
  return withSpan('get-bookmarks-across-workspaces', async () => {
    const { embedding: _embedding, ...columns } = getTableColumns(
      schema.bookmarks
    )

    const distance = sql<number>`embedding <=> ${JSON.stringify(embedded)}::vector`

    return db
      .select(columns)
      .from(schema.bookmarks)
      .where(
        and(
          inArray(schema.bookmarks.workspaceId, workspaceIds),
          eq(schema.bookmarks.visible, true),
          lt(distance, 0.7)
        )
      )
      .orderBy(asc(distance))
      .limit(limit)
  })
}
