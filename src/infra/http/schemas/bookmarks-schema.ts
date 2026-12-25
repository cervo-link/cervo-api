import { createSelectSchema } from 'drizzle-zod'
import { z } from 'zod'
import { schema } from '@/infra/db/schema'

export const bookmarkSchema = createSelectSchema(schema.bookmarks).omit({
  embedding: true,
})

export const bookmarkSourceSchema = z
  .enum(['web', 'discord', 'raycast', 'api'])
  .default('web')

// A DNS name of two or more labels whose last one is not a number: no
// "localhost" and no IP literal. Tested against the parsed hostname, where an
// international name is already punycode (xn--p1ai) and every IPv4 spelling
// is dotted decimal.
const PUBLIC_HOSTNAME = /^(?:[a-z0-9_-]+\.)+(?=[a-z0-9-]*[a-z])[a-z0-9-]+\.?$/

export const createBookmarkBodySchemaRequest = z.object({
  workspaceId: z.string().uuid('Workspace ID must be a valid UUID'),
  memberId: z.string().uuid('Member ID must be a valid UUID'),
  // Public http(s) addresses only: the scrapers fetch this from our network.
  url: z.url({
    protocol: /^https?$/,
    hostname: PUBLIC_HOSTNAME,
    error: 'URL must be a public http(s) address',
  }),
  source: bookmarkSourceSchema.optional(),
})

export const createBookmarkBodySchemaResponse = {
  500: z.object({ message: z.string() }).describe('Failed to create bookmark'),
  400: z.object({ message: z.string() }).describe('Failed to create bookmark'),
  403: z
    .object({ message: z.string() })
    .describe('The member cannot save links in this workspace'),
  404: z
    .object({ message: z.string() })
    .describe('Workspace or member not found'),
  409: z
    .object({ message: z.string() })
    .describe('The workspace already holds this link'),
  201: z
    .object({ id: z.string(), status: z.string() })
    .describe('Bookmark submitted for processing'),
}

export const retryBookmarkParamsSchema = z.object({
  id: z.string().uuid('Bookmark ID must be a valid UUID'),
})

export const retryBookmarkResponseSchema = {
  200: z.object({ message: z.string() }).describe('Retry triggered'),
  403: z
    .object({ message: z.string() })
    .describe('The member cannot manage links in this workspace'),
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
  403: z
    .object({ message: z.string() })
    .describe('The member cannot manage links in this workspace'),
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
  403: z
    .object({ message: z.string() })
    .describe('The member cannot read links in this workspace'),
  404: z
    .object({ message: z.string() })
    .describe('Workspace or member not found'),
  200: z
    .array(bookmarkWithExplanationSchema)
    .describe('Bookmarks retrieved successfully'),
}
