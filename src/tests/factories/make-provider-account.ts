import { randomUUID } from 'node:crypto'
import { db } from '@/infra/db'
import { schema } from '@/infra/db/schema'

// The rows Better Auth writes when a user completes a provider's sign-in.
// Returns the user id, to be set on the member that signs in. Pass
// `existingUserId` to add the account to a user that already exists.
export async function makeProviderAccount(
  provider: string,
  providerUserId: string,
  existingUserId?: string
): Promise<string> {
  const userId = existingUserId ?? randomUUID()
  if (!existingUserId) {
    await db
      .insert(schema.user)
      .values({ id: userId, name: 'Test User', email: `${userId}@example.com` })
  }
  await db.insert(schema.account).values({
    id: randomUUID(),
    userId,
    providerId: provider,
    accountId: providerUserId,
  })
  return userId
}
