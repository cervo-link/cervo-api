import { trace } from '@opentelemetry/api'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FailedToGenerateEmbedding } from '@/domain/errors/failed-to-generate-embedding'
import { findBookmarkById } from '@/infra/db/repositories/bookmark-repository'
import { makeBookmark } from '@/tests/factories/make-bookmark'
import { makeMember } from '@/tests/factories/make-member'
import { makeWorkspace } from '@/tests/factories/make-workspace'
import { unwrapOrThrow } from '@/tests/factories/unwrap'
import { EmbeddingGemmaAdapter } from '.'

const tracer = trace.getTracer('test')

function stubOllama(response: Partial<Response> | Error) {
  const fetchMock =
    response instanceof Error
      ? vi.fn().mockRejectedValue(response)
      : vi.fn().mockResolvedValue({ ok: true, status: 200, ...response })
  vi.stubGlobal('fetch', fetchMock)
}

describe('EmbeddingGemmaAdapter', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('should return a vector that fits the bookmarks column', async () => {
    const gemmaVector = Array.from({ length: 768 }, () => 0.5)
    stubOllama({ json: async () => ({ embedding: gemmaVector }) })

    const embedding = unwrapOrThrow(
      await EmbeddingGemmaAdapter.generateEmbedding('some text', tracer)
    )

    expect(embedding.slice(0, 768)).toEqual(gemmaVector)
    const member = await makeMember()
    const workspace = await makeWorkspace()
    const bookmark = await makeBookmark({
      workspaceId: workspace.id,
      memberId: member.id,
      embedding,
    })
    const stored = await findBookmarkById(bookmark.id)
    expect(stored?.embedding).toHaveLength(embedding.length)
  })

  it('should return a domain error when Ollama answers with an error', async () => {
    stubOllama({ ok: false, status: 404 })

    const result = await EmbeddingGemmaAdapter.generateEmbedding('text', tracer)

    expect(result).toBeInstanceOf(FailedToGenerateEmbedding)
  })

  it('should return a domain error without provider details when Ollama is down', async () => {
    stubOllama(new Error('connect ECONNREFUSED 10.0.0.5:11434'))

    const result = await EmbeddingGemmaAdapter.generateEmbedding('text', tracer)

    expect(result).toBeInstanceOf(FailedToGenerateEmbedding)
    expect((result as FailedToGenerateEmbedding).message).not.toContain('10.0')
  })
})
