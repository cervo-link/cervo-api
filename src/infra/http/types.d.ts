import type { Member } from '@/domain/entities/member'

declare module 'fastify' {
  interface FastifyRequest {
    // Set by sessionAuth. Absent on API-key routes, which carry no identity.
    member?: Member
  }
}
