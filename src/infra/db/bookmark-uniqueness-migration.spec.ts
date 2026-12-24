import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { config } from '@/config'

const FOLDER = 'src/infra/db/migrations'
const MIGRATION = '20261224192133_bookmark_uniqueness_and_fk_indexes'
const EMBEDDING = `[${new Array(1536).fill(0).join(',')}]`

type Sql = ReturnType<typeof postgres>

async function applyMigration(sql: Sql, tag: string) {
  const file = readFileSync(`${FOLDER}/${tag}.sql`, 'utf8')
  for (const statement of file.split('--> statement-breakpoint')) {
    if (statement.trim()) await sql.unsafe(statement)
  }
}

// The suite's database is migrated while empty, so the statements that
// rewrite and delete rows never meet one there. This runs the migration on a
// scratch database that holds the rows it is written for.
describe('bookmark uniqueness migration', () => {
  const database = `migration_${randomUUID().replaceAll('-', '')}`
  let admin: Sql
  let sql: Sql

  beforeAll(async () => {
    admin = postgres(config.db.DATABASE_URL, { max: 1 })
    await admin.unsafe(`CREATE DATABASE ${database}`)
    const url = new URL(config.db.DATABASE_URL)
    url.pathname = `/${database}`
    sql = postgres(url.toString(), { max: 1, onnotice: () => {} })

    const journal = readFileSync(`${FOLDER}/meta/_journal.json`, 'utf8')
    const tags = (
      JSON.parse(journal) as { entries: { tag: string }[] }
    ).entries.map(entry => entry.tag)
    for (const tag of tags.slice(0, tags.indexOf(MIGRATION))) {
      await applyMigration(sql, tag)
    }
  })

  afterAll(async () => {
    await sql.end()
    await admin.unsafe(`DROP DATABASE ${database}`)
    await admin.end()
  })

  it('keeps one searchable bookmark per link and lets the rest be processed again', async () => {
    const memberId = randomUUID()
    const workspaceId = randomUUID()
    const otherWorkspaceId = randomUUID()
    await sql`INSERT INTO members (id, name) VALUES (${memberId}, 'Member')`
    await sql`
      INSERT INTO workspaces (id, owner_id, name)
      VALUES (${workspaceId}, ${memberId}, 'One'), (${otherWorkspaceId}, ${memberId}, 'Two')`

    // Each bookmark is created one minute after the previous one.
    let minute = 0
    async function addBookmark(
      link: string,
      status: string,
      options: { workspace?: string; embedded?: boolean } = {}
    ) {
      const id = randomUUID()
      const embedding = options.embedded === false ? null : EMBEDDING
      const createdAt = new Date(Date.UTC(2026, 0, 1, 0, minute++))
      await sql`
        INSERT INTO bookmarks
          (id, workspace_id, member_id, url, url_hash_id, status, embedding, created_at)
        VALUES
          (${id}, ${options.workspace ?? workspaceId}, ${memberId}, 'https://example.com',
           ${link.padEnd(64, '0')}, ${status}, ${embedding}::vector, ${createdAt})`
      return id
    }

    const readyThenFailed = await addBookmark('a', 'ready')
    await addBookmark('a', 'failed', { embedded: false })
    await addBookmark('b', 'submitted', { embedded: false })
    const newestUnfinished = await addBookmark('b', 'failed', {
      embedded: false,
    })
    const sameLinkElsewhere = await addBookmark('a', 'ready', {
      workspace: otherWorkspaceId,
    })
    const searchable = await addBookmark('c', 'ready')
    await addBookmark('c', 'ready', { embedded: false })
    const readyWithoutEmbedding = await addBookmark('d', 'ready', {
      embedded: false,
    })

    await applyMigration(sql, MIGRATION)

    const rows = await sql<{ id: string; status: string }[]>`
      SELECT id, status FROM bookmarks`
    const statusById = new Map(rows.map(row => [row.id, row.status]))
    expect([...statusById.keys()].sort()).toEqual(
      [
        readyThenFailed,
        newestUnfinished,
        sameLinkElsewhere,
        searchable,
        readyWithoutEmbedding,
      ].sort()
    )
    expect(statusById.get(readyWithoutEmbedding)).toBe('failed')
    await expect(addBookmark('a', 'submitted')).rejects.toMatchObject({
      code: '23505',
    })
  })
})
