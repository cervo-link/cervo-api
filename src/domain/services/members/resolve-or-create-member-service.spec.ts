import assert from 'node:assert'
import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { DomainError } from '@/domain/errors/domain-error'
import { db } from '@/infra/db'
import { findMemberByProviderIdentity } from '@/infra/db/repositories/member-platform-identities-repository'
import { makeMember } from '@/tests/factories/make-member'
import { makeMemberPlatformIdentity } from '@/tests/factories/make-member-platform-identity'
import { resolveOrCreateMember } from './resolve-or-create-member-service'

describe('resolveOrCreateMember', () => {
  it('should return existing member when identity already exists', async () => {
    const providerUserId = `discord-known-user-${randomUUID()}`
    const member = await makeMember()
    await makeMemberPlatformIdentity({
      memberId: member.id,
      provider: 'discord',
      providerUserId,
    })

    const result = await resolveOrCreateMember({
      provider: 'discord',
      providerUserId,
      displayName: 'Should Not Matter',
    })

    assert(!(result instanceof DomainError))
    expect(result.id).toBe(member.id)
  })

  it('should create a shadow member and identity when provider user is unknown', async () => {
    const result = await resolveOrCreateMember({
      provider: 'discord',
      providerUserId: `new-discord-user-${randomUUID()}`,
      displayName: 'Ghost User',
    })

    assert(!(result instanceof DomainError))
    expect(result.name).toBe('Ghost User')
    expect(result.email).toBeNull()
    expect(result.username).toBeNull()
    expect(result.userId).toBeNull()
  })

  it('should create the platform identity record for the shadow member', async () => {
    const providerUserId = `identity-check-${randomUUID()}`

    const result = await resolveOrCreateMember({
      provider: 'discord',
      providerUserId,
      displayName: 'Identity Check',
    })

    assert(!(result instanceof DomainError))
    const identity = await findMemberByProviderIdentity(
      'discord',
      providerUserId
    )
    expect(identity).not.toBeNull()
    expect(identity?.id).toBe(result.id)
  })

  it('should give concurrent calls for a new user the same member', async () => {
    // Open the connections first, so the calls below really overlap.
    await Promise.all(
      Array.from({ length: 8 }, () => db.execute(sql`select 1`))
    )
    const providerUserId = `concurrent-${randomUUID()}`
    const resolve = () =>
      resolveOrCreateMember({
        provider: 'discord',
        providerUserId,
        displayName: 'Same Person',
      })

    const results = await Promise.all(Array.from({ length: 8 }, resolve))

    const ids = results.map(result => {
      assert(!(result instanceof DomainError))
      return result.id
    })
    expect(new Set(ids).size).toBe(1)
  })

  it('should be idempotent — same providerUserId returns same memberId', async () => {
    const providerUserId = `idempotent-${randomUUID()}`

    const first = await resolveOrCreateMember({
      provider: 'discord',
      providerUserId,
      displayName: 'First Call',
    })

    const second = await resolveOrCreateMember({
      provider: 'discord',
      providerUserId,
      displayName: 'Second Call',
    })

    assert(!(first instanceof DomainError))
    assert(!(second instanceof DomainError))
    expect(second.id).toBe(first.id)
  })

  it('should treat same providerUserId on different providers as distinct members', async () => {
    const providerUserId = `cross-provider-${randomUUID()}`

    const discord = await resolveOrCreateMember({
      provider: 'discord',
      providerUserId,
      displayName: 'Discord User',
    })

    const github = await resolveOrCreateMember({
      provider: 'github',
      providerUserId,
      displayName: 'GitHub User',
    })

    assert(!(discord instanceof DomainError))
    assert(!(github instanceof DomainError))
    expect(discord.id).not.toBe(github.id)
  })
})
