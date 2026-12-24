import { createSelectSchema } from 'drizzle-zod'
import { z } from 'zod'
import { schema } from '@/infra/db/schema'

export const bookmarkSchema = createSelectSchema(schema.bookmarks).omit({
  embedding: true,
})

export const bookmarkSourceSchema = z
  .enum(['web', 'discord', 'raycast', 'api'])
  .default('web')

export const createBookmarkBodySchemaRequest = z.object({
  workspaceId: z.string().uuid('Workspace ID must be a valid UUID'),
  memberId: z.string().uuid('Member ID must be a valid UUID'),
  url: z.string().url('URL must be a valid URL'),
  source: bookmarkSourceSchema.optional(),
})

export const createBookmarkBodySchemaResponse = {
  500: z.object({ message: z.string() }).describe('Failed to create bookmark'),
  400: z.object({ message: z.string() }).describe('Failed to create bookmark'),
  404: z
    .object({ message: z.string() })
    .describe('Workspace or member not found'),
  201: z
    .object({ id: z.string(), status: z.string() })
    .describe('Bookmark submitted for processing'),
}

export const retryBookmarkParamsSchema = z.object({
  id: z.string().uuid('Bookmark ID must be a valid UUID'),
})

export const retryBookmarkResponseSchema = {
  200: z.object({ message: z.string() }).describe('Retry triggered'),
  404: z.object({ message: z.string() }).describe('Bookmark not found'),
  409: z
    .object({ message: z.string() })
    .describe('Bookmark not in failed state'),
}

export const getBookmarksQuerySchemaRequest = z.object({
  workspaceId: z.string().uuid('Workspace ID must be a valid UUID'),
  memberId: z.string().uuid('Member ID must be a valid UUID'),
  text: z.string().min(1, 'Text must not be empty'),
  limit: z.coerce.number().int().min(1).max(50).default(5),
})

export const bookmarkWithExplanationSchema = bookmarkSchema.extend({
  matchedBecause: z.string().optional(),
})

export const deleteBookmarkParamsSchema = z.object({
  id: z.string().uuid(),
})

export const deleteBookmarkResponseSchema = {
  200: z.object({
    message: z.string(),
  }),
  404: z.object({
    message: z.string(),
  }),
}

export const getBookmarkByIdParamsSchema = z.object({
  id: z.string().uuid('Bookmark ID must be a valid UUID'),
})

export const getBookmarkByIdResponseSchema = {
  200: bookmarkSchema.describe('Bookmark retrieved successfully'),
  404: z.object({ message: z.string() }).describe('Bookmark not found'),
}

export const getBookmarksBodySchemaResponse = {
  500: z.object({ message: z.string() }).describe('Failed to get bookmarks'),
  400: z.object({ message: z.string() }).describe('Failed to get bookmarks'),
  200: z
    .array(bookmarkWithExplanationSchema)
    .describe('Bookmarks retrieved successfully'),
}
