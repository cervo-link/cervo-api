import {
  boolean,
  char,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  vector,
} from 'drizzle-orm/pg-core'
import { v7 as uuidv7 } from 'uuid'
import { account, session, user, verification } from './auth-schema'

export const members = pgTable(
  'members',
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    userId: text(),
    name: text(),
    username: text(),
    email: text(),
    createdAt: timestamp().defaultNow().notNull(),
    updatedAt: timestamp().defaultNow().notNull(),
    active: boolean().default(true).notNull(),
  },
  t => [
    uniqueIndex('email_member_idx').on(t.email),
    uniqueIndex('username_member_idx').on(t.username),
  ]
)

export const workspaces = pgTable('workspaces', {
  id: uuid()
    .primaryKey()
    .$defaultFn(() => uuidv7()),
  ownerId: uuid(),
  name: text().notNull(),
  description: text(),
  isPublic: boolean('is_public').default(false).notNull(),
  isPersonal: boolean('is_personal').default(false).notNull(),
  createdAt: timestamp().defaultNow().notNull(),
  updatedAt: timestamp().defaultNow().notNull(),
  active: boolean().default(true).notNull(),
})

export const workspaceIntegrations = pgTable(
  'workspace_integrations',
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    workspaceId: uuid().notNull(),
    provider: text().notNull(),
    providerId: text().notNull(),
    providerName: text(),
    createdAt: timestamp().defaultNow().notNull(),
    updatedAt: timestamp().defaultNow().notNull(),
    active: boolean().default(true).notNull(),
  },
  t => [
    foreignKey({
      columns: [t.workspaceId],
      foreignColumns: [workspaces.id],
    }),
    uniqueIndex('provider_provider_id_integration_idx').on(
      t.provider,
      t.providerId
    ),
    index('workspace_integration_idx').on(t.workspaceId),
  ]
)

export const memberPlatformIdentities = pgTable(
  'member_platform_identities',
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    memberId: uuid().notNull(),
    provider: text().notNull(),
    providerUserId: text().notNull(),
    createdAt: timestamp().defaultNow().notNull(),
  },
  t => [
    foreignKey({
      columns: [t.memberId],
      foreignColumns: [members.id],
    }),
    uniqueIndex('provider_provider_user_id_identity_idx').on(
      t.provider,
      t.providerUserId
    ),
    index('member_identity_idx').on(t.memberId),
  ]
)

export const MEMBERSHIP_ROLES = ['viewer', 'editor', 'owner'] as const
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number]

export const memberships = pgTable(
  'memberships',
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    memberId: uuid().notNull(),
    workspaceId: uuid().notNull(),
    role: text('role').$type<MembershipRole>().notNull().default('viewer'),
    createdAt: timestamp().defaultNow().notNull(),
  },
  t => [
    foreignKey({
      columns: [t.memberId],
      foreignColumns: [members.id],
    }),
    foreignKey({
      columns: [t.workspaceId],
      foreignColumns: [workspaces.id],
    }),
    unique('unique_member_workspace_idx').on(t.memberId, t.workspaceId),
    index('workspace_membership_idx').on(t.workspaceId),
  ]
)

// Sized for OpenAI text-embedding-3-small.
export const EMBEDDING_DIMENSIONS = 1536

export const bookmarks = pgTable(
  'bookmarks',
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    workspaceId: uuid().notNull(),
    memberId: uuid().notNull(),
    url: text().notNull(),
    urlHashId: char('url_hash_id', { length: 64 }).notNull(),
    status: text('status').default('submitted').notNull(),
    title: text(),
    description: text(),
    tags: text('tags').array(),
    failureReason: text('failure_reason'),
    source: text('source').default('web').notNull(),
    embedding: vector('embedding', { dimensions: EMBEDDING_DIMENSIONS }),
    createdAt: timestamp().defaultNow().notNull(),
    updatedAt: timestamp().defaultNow().notNull(),
    visible: boolean().default(true).notNull(),
  },
  t => [
    foreignKey({
      columns: [t.workspaceId],
      foreignColumns: [workspaces.id],
    }),
    foreignKey({
      columns: [t.memberId],
      foreignColumns: [members.id],
    }),
    // One row per link in a workspace. Its leading column also serves the
    // workspace filter of the similarity search.
    uniqueIndex('workspace_url_hash_bookmark_idx').on(
      t.workspaceId,
      t.urlHashId
    ),
  ]
)

export const workspaceInvites = pgTable(
  'workspace_invites',
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    workspaceId: uuid().notNull(),
    createdBy: uuid().notNull(),
    email: text().notNull(),
    token: text().notNull(),
    role: text('role').$type<MembershipRole>().notNull().default('viewer'),
    expiresAt: timestamp().notNull(),
    usedAt: timestamp(),
    usedBy: uuid(),
    createdAt: timestamp().defaultNow().notNull(),
  },
  t => [
    foreignKey({
      columns: [t.workspaceId],
      foreignColumns: [workspaces.id],
    }),
    foreignKey({
      columns: [t.createdBy],
      foreignColumns: [members.id],
    }),
    foreignKey({
      columns: [t.usedBy],
      foreignColumns: [members.id],
    }),
    uniqueIndex('token_invite_idx').on(t.token),
    index('workspace_invite_idx').on(t.workspaceId),
  ]
)

export const waitingList = pgTable(
  'waiting_list',
  {
    id: uuid()
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    email: text().notNull(),
    allowPromoEmails: boolean('allow_promo_emails').default(false).notNull(),
    createdAt: timestamp().defaultNow().notNull(),
  },
  t => [uniqueIndex('email_waiting_list_idx').on(t.email)]
)

export const schema = {
  members,
  workspaces,
  workspaceIntegrations,
  memberPlatformIdentities,
  memberships,
  bookmarks,
  workspaceInvites,
  waitingList,
  user,
  session,
  account,
  verification,
}
