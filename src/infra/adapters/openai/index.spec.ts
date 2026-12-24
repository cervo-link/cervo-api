import { trace } from '@opentelemetry/api'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FailedToGenerateEmbedding } from '@/domain/errors/failed-to-generate-embedding'
import { FailedToSummarize } from '@/domain/errors/failed-to-summarize'
import { OpenAIEmbeddingAdapter, OpenAISummarizeAdapter } from '.'

const { complete, embed } = vi.hoisted(() => ({
  complete: vi.fn(),
  embed: vi.fn(),
}))

vi.mock('openai', () => ({
  default: class {
    chat = { completions: { create: complete } }
    embeddings = { create: embed }
  },
}))

const tracer = trace.getTracer('test')

function answer(content: string | null) {
  complete.mockResolvedValue({ choices: [{ message: { content } }] })
}

describe('OpenAISummarizeAdapter', () => {
  beforeEach(() => {
    complete.mockReset()
    embed.mockReset()
  })

  it('should return the summary without surrounding whitespace', async () => {
    answer('  A page about Drizzle migrations.\n')

    const summary = await OpenAISummarizeAdapter.summarize('content', tracer)

    expect(summary).toBe('A page about Drizzle migrations.')
    expect(complete).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gpt-4o-mini', max_tokens: 200 })
    )
  })

  it('should send only the start of a long text for a title', async () => {
    answer('Short title')

    const title = await OpenAISummarizeAdapter.generateTitle(
      'x'.repeat(5000),
      tracer
    )

    expect(title).toBe('Short title')
    const messages = complete.mock.calls[0]?.[0].messages
    expect(messages[1].content).toHaveLength(2000)
  })

  it('should return at most five clean lowercase tags', async () => {
    answer(' TypeScript, api ,, Postgres, a, b, c ')

    const tags = await OpenAISummarizeAdapter.generateTags('content', tracer)

    expect(tags).toEqual(['typescript', 'api', 'postgres', 'a', 'b'])
  })

  it('should return one explanation per line without its number', async () => {
    answer('1. Covers the query.\n\n2.  Mentions the same tool.')

    const lines = await OpenAISummarizeAdapter.explain(
      'drizzle',
      ['first', 'second'],
      tracer
    )

    expect(lines).toEqual(['Covers the query.', 'Mentions the same tool.'])
    const messages = complete.mock.calls[0]?.[0].messages
    expect(messages[0].content).toContain('1. first\n2. second')
  })

  it.each([
    ['summarize', () => OpenAISummarizeAdapter.summarize('content', tracer)],
    ['title', () => OpenAISummarizeAdapter.generateTitle('content', tracer)],
    ['tags', () => OpenAISummarizeAdapter.generateTags('content', tracer)],
    ['explain', () => OpenAISummarizeAdapter.explain('q', ['a'], tracer)],
  ])('should fail %s when the model answers nothing', async (_name, call) => {
    answer('   ')

    expect(await call()).toBeInstanceOf(FailedToSummarize)
  })

  it('should fail tags when the answer holds only separators', async () => {
    answer(' , , ')

    const tags = await OpenAISummarizeAdapter.generateTags('content', tracer)

    expect(tags).toBeInstanceOf(FailedToSummarize)
  })

  it('should not pass the provider error to the caller', async () => {
    complete.mockRejectedValue(new Error('401 Incorrect API key sk-secret'))

    const summary = await OpenAISummarizeAdapter.summarize('content', tracer)

    expect(summary).toBeInstanceOf(FailedToSummarize)
    expect((summary as FailedToSummarize).message).not.toContain('sk-secret')
  })
})

describe('OpenAIEmbeddingAdapter', () => {
  it('should return the vector of the first result', async () => {
    embed.mockResolvedValue({ data: [{ embedding: [0.1, 0.2] }] })

    const vector = await OpenAIEmbeddingAdapter.generateEmbedding(
      'text',
      tracer
    )

    expect(vector).toEqual([0.1, 0.2])
  })

  it('should fail when the provider returns no vector', async () => {
    embed.mockResolvedValue({ data: [] })

    const vector = await OpenAIEmbeddingAdapter.generateEmbedding(
      'text',
      tracer
    )

    expect(vector).toBeInstanceOf(FailedToGenerateEmbedding)
  })
})
