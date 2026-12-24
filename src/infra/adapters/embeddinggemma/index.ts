import { config } from '@/config'
import type { DomainError } from '@/domain/errors/domain-error'
import { FailedToGenerateEmbedding } from '@/domain/errors/failed-to-generate-embedding'
import { inSpan } from '@/infra/adapters/in-span'
import { EMBEDDING_DIMENSIONS } from '@/infra/db/schema'
import type { EmbeddingService } from '@/infra/ports/embedding'

const TIMEOUT_MS = 30_000

export async function generateEmbedding(
  message: string
): Promise<number[] | DomainError> {
  const response = await fetch(
    `${config.embeddingGemma.EMBEDDINGGEMMA_URL}/api/embeddings`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'embeddinggemma:latest', prompt: message }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }
  )

  if (!response.ok) {
    return new FailedToGenerateEmbedding(
      `EmbeddingGemma answered HTTP ${response.status}`
    )
  }

  const { embedding } = (await response.json()) as { embedding: number[] }
  if (embedding.length > EMBEDDING_DIMENSIONS) {
    return new FailedToGenerateEmbedding('Embedding does not fit the column')
  }

  // The column is sized for OpenAI. EmbeddingGemma returns fewer values; zero
  // padding leaves the cosine distance between two of its vectors unchanged.
  const padding = new Array<number>(EMBEDDING_DIMENSIONS - embedding.length)
  return [...embedding, ...padding.fill(0)]
}

export const EmbeddingGemmaAdapter: EmbeddingService = {
  generateEmbedding: (message, tracer) =>
    inSpan(
      tracer,
      'generate-embedding-embeddinggemma',
      new FailedToGenerateEmbedding(),
      () => generateEmbedding(message)
    ),
}
