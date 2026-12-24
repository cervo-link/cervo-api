import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import type { FastifyRequest } from 'fastify'
import { describe, expect, it, vi } from 'vitest'
import { config } from '@/config'
import type { Member } from '@/domain/entities/member'
import { createInvite } from '@/domain/services/workspace/create-invite-service'
import { db } from '@/infra/db'
import { findMembershipRole } from '@/infra/db/repositories/membership-repository'
import { findByToken } from '@/infra/db/repositories/workspace-invites-repository'
import { workspaceInvites } from '@/infra/db/schema'
import app from '@/infra/http/app'
import { makeMember } from '@/tests/factories/make-member'
import { makeMembership } from '@/tests/factories/make-membership'
import { makeWorkspace } from '@/tests/factories/make-workspace'
import { unwrapOrThrow } from '@/tests/factories/unwrap'

let currentMember: Member

vi.mock('@/infra/http/middlewares/session-auth', () => ({
  sessionAuth: vi.fn(async (request: FastifyRequest) => {
    request.member = currentMember
  }),
}))

async function makeWorkspaceWithOwner() {
  const owner = await makeMember()
  const workspace = await makeWorkspace({ ownerId: owner.id })
  await makeMembership(workspace.id, owner.id, 'owner')
  return { owner, workspace }
}

async function makeInvite(email: string, role: 'viewer' | 'editor' = 'viewer') {
  const { owner, workspace } = await makeWorkspaceWithOwner()
  const invite = unwrapOrThrow(
    await createInvite(workspace.id, owner.id, email, role)
  )
  return { owner, workspace, invite }
}

function accept(token: string) {
  return app.inject({
    method: 'POST',
    url: `/api/v1/invites/${token}/accept`,
  })
}

describe('POST /api/v1/workspaces/:workspaceId/invites', () => {
  it('lets an owner create an invite link that points at the web app', async () => {
    const { owner, workspace } = await makeWorkspaceWithOwner()
    currentMember = owner

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/workspaces/${workspace.id}/invites`,
      payload: { email: 'guest@example.com', role: 'editor' },
    })

    expect(response.statusCode).toBe(201)
    const body = JSON.parse(response.body)
    expect(body.inviteUrl).toBe(
      `${config.betterAuth.FRONTEND_URL}/invite/${body.token}`
    )
    const stored = await findByToken(body.token)
    expect(stored).toMatchObject({
      workspaceId: workspace.id,
      createdBy: owner.id,
      email: 'guest@example.com',
      role: 'editor',
      usedAt: null,
    })
  })

  it('does not let an editor create an invite', async () => {
    const { workspace } = await makeWorkspaceWithOwner()
    currentMember = await makeMember()
    await makeMembership(workspace.id, currentMember.id, 'editor')

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/workspaces/${workspace.id}/invites`,
      payload: { email: 'guest@example.com' },
    })

    expect(response.statusCode).toBe(403)
  })

  it('does not accept an invite for the owner role', async () => {
    const { owner, workspace } = await makeWorkspaceWithOwner()
    currentMember = owner

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/workspaces/${workspace.id}/invites`,
      payload: { email: 'guest@example.com', role: 'owner' },
    })

    expect(response.statusCode).toBe(400)
  })
})

describe('GET /api/v1/invites/:token', () => {
  it('describes a pending invite without a session', async () => {
    const { owner, workspace, invite } = await makeInvite('guest@example.com')

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/invites/${invite.token}`,
    })

    expect(response.statusCode).toBe(200)
    expect(JSON.parse(response.body)).toMatchObject({
      workspaceName: workspace.name,
      inviterName: owner.name,
      role: 'viewer',
      expired: false,
    })
  })

  it('answers 404 for an unknown token', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/invites/${randomUUID()}`,
    })

    expect(response.statusCode).toBe(404)
  })
})

describe('POST /api/v1/invites/:token/accept', () => {
  it('adds the invited member to the workspace with the invited role', async () => {
    const guest = await makeMember()
    const { workspace, invite } = await makeInvite(guest.email ?? '', 'editor')
    currentMember = guest

    const response = await accept(invite.token)

    expect(response.statusCode).toBe(200)
    expect(JSON.parse(response.body)).toEqual({
      workspaceId: workspace.id,
      role: 'editor',
    })
    expect(await findMembershipRole(workspace.id, guest.id)).toBe('editor')
    expect((await findByToken(invite.token))?.usedBy).toBe(guest.id)
  })

  it('keeps the invite open when the member is already in the workspace', async () => {
    const guest = await makeMember()
    const { workspace, invite } = await makeInvite(guest.email ?? '', 'editor')
    await makeMembership(workspace.id, guest.id, 'viewer')
    currentMember = guest

    const response = await accept(invite.token)

    // Joining and spending the invite are one write: neither happened.
    expect(response.statusCode).toBe(422)
    expect(await findMembershipRole(workspace.id, guest.id)).toBe('viewer')
    expect((await findByToken(invite.token))?.usedAt).toBeNull()
  })

  it('matches the invited email without regard to case', async () => {
    const guest = await makeMember({
      email: `Guest.${randomUUID()}@Example.com`,
    })
    const { workspace, invite } = await makeInvite(
      (guest.email ?? '').toLowerCase()
    )
    currentMember = guest

    const response = await accept(invite.token)

    expect(response.statusCode).toBe(200)
    expect(await findMembershipRole(workspace.id, guest.id)).toBe('viewer')
  })

  it('refuses a member whose email is not the invited one', async () => {
    const { workspace, invite } = await makeInvite('guest@example.com')
    currentMember = await makeMember()

    const response = await accept(invite.token)

    expect(response.statusCode).toBe(403)
    expect(await findMembershipRole(workspace.id, currentMember.id)).toBeNull()
  })

  it('refuses a member that has no email', async () => {
    const { workspace, invite } = await makeInvite('guest@example.com')
    currentMember = await makeMember({ email: null })

    const response = await accept(invite.token)

    expect(response.statusCode).toBe(403)
    expect(await findMembershipRole(workspace.id, currentMember.id)).toBeNull()
  })

  it('refuses an invite that was already used', async () => {
    const guest = await makeMember()
    const { invite } = await makeInvite(guest.email ?? '')
    currentMember = guest
    expect((await accept(invite.token)).statusCode).toBe(200)

    const response = await accept(invite.token)

    expect(response.statusCode).toBe(400)
    expect(JSON.parse(response.body).message).toBe(
      'This invite has already been used'
    )
  })

  it('refuses an expired invite', async () => {
    const guest = await makeMember()
    const { workspace, invite } = await makeInvite(guest.email ?? '')
    await db
      .update(workspaceInvites)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(workspaceInvites.id, invite.id))
    currentMember = guest

    const response = await accept(invite.token)

    expect(response.statusCode).toBe(400)
    expect(await findMembershipRole(workspace.id, guest.id)).toBeNull()
  })

  it('answers 404 for an unknown token', async () => {
    currentMember = await makeMember()

    const response = await accept(randomUUID())

    expect(response.statusCode).toBe(404)
  })
})
