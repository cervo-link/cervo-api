import { DomainError } from '@/domain/errors/domain-error'
import { logger } from '@/infra/logger'
import { getPgError } from './get-pg-error'
import { PgIntegrityConstraintViolation } from './postgres-error-codes'

export async function handleInsertError<T>(
  insert: () => Promise<T[]>,
  onUniqueViolation: new () => DomainError,
  context: string
): Promise<T | DomainError> {
  try {
    const [result] = await insert()
    return result ?? new DomainError(context, 500)
  } catch (error) {
    const pgError = getPgError(error)
    if (pgError?.code === PgIntegrityConstraintViolation.UniqueViolation) {
      return new onUniqueViolation()
    }
    // The driver error carries the SQL and its parameters: log it, never return it.
    logger.error({ error: String(error) }, context)
    return new DomainError(context, 500)
  }
}
