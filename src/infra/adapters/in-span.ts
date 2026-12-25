import type { Tracer } from '@opentelemetry/api'
import type { DomainError } from '@/domain/errors/domain-error'
import { logger } from '@/infra/logger'

// Runs a provider call in a span that always ends. A provider that throws
// (network error, timeout, SDK error) becomes `failure`: the details go to
// the log because they can carry request data, and callers get a fixed reason.
export function inSpan<T>(
  tracer: Tracer,
  name: string,
  failure: DomainError,
  call: () => Promise<T | DomainError>
): Promise<T | DomainError> {
  return tracer.startActiveSpan(name, async span => {
    try {
      return await call()
    } catch (error) {
      logger.error({ error: String(error) }, `${name} failed`)
      return failure
    } finally {
      span.end()
    }
  })
}
