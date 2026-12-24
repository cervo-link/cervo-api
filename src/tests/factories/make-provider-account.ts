import { randomUUID } from 'node:crypto'
import { db } from '@/infra/db'
import { schema } from '@/infra/db/schema'

// The rows Better Auth writes when a user completes a provider's sign-in.
// Returns the user id, to be set on the member that signs in.
export async function makeProviderAccount(
  provider: string,
  providerUserId: string
): Promise<string> {
  const userId = randomUUID()
  await db
    .insert(schema.user)
    .values({ id: userId, name: 'Test User', email: `${userId}@example.com` })
  await db.insert(schema.account).values({
    id: randomUUID(),
    userId,
    providerId: provider,
    accountId: providerUserId,
  })
  return userId
}
