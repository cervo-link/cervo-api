import { and, eq } from 'drizzle-orm'
import { withSpan } from '@/infra/utils/with-span'
import { db } from '..'
import { schema } from '../schema'

// Better Auth writes an account row only after the user completed the
// provider's sign-in, so the row proves who owns the provider account.
export async function hasProviderAccount(
  userId: string,
  provider: string,
  providerUserId: string
): Promise<boolean> {
  return withSpan('has-provider-account', async () => {
    const [account] = await db
      .select({ id: schema.account.id })
      .from(schema.account)
      .where(
        and(
          eq(schema.account.userId, userId),
          eq(schema.account.providerId, provider),
          eq(schema.account.accountId, providerUserId)
        )
      )
      .limit(1)
    return Boolean(account)
  })
}
