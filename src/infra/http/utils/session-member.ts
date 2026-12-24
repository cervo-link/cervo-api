import type { FastifyRequest } from 'fastify'
import type { Member } from '@/domain/entities/member'

// Fails closed when a handler is registered without sessionAuth.
export function sessionMember(request: FastifyRequest): Member {
  if (!request.member) {
    throw new Error('sessionAuth must run before this handler')
  }
  return request.member
}
