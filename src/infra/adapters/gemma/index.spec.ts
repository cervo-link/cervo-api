import { trace } from '@opentelemetry/api'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FailedToSummarize } from '@/domain/errors/failed-to-summarize'
import { GemmaAdapter } from '.'

const tracer = trace.getTracer('test')

// Ollama's /api/generate answers with the model's text in "response".
function stubOllama(answer: string | { status: number } | Error) {
  const fetchMock = vi.fn(async () => {
    if (answer instanceof Error) throw answer
    if (typeof answer !== 'string') return new Response('', answer)
    return Response.json({ response: answer })
  })
  vi.stubGlobal('fetch', fetchMock)
}

describe('GemmaAdapter', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('should drop the model small talk in front of a summary', async () => {
    stubOllama('Sure, here is the summary:\n\nA guide to pgvector indexes.\n')

    expect(await GemmaAdapter.summarize('some text', tracer)).toBe(
      'A guide to pgvector indexes.'
    )
  })

  it('should return at most five clean lowercase tags', async () => {
    stubOllama(' Postgres, Vector Search ,, rag, AI, Search, Extra ')

    expect(await GemmaAdapter.generateTags('some text', tracer)).toEqual([
      'postgres',
      'vector search',
      'rag',
      'ai',
      'search',
    ])
  })

  it('should return one explanation per line without its number', async () => {
    stubOllama('1. Covers the index.\n\n2.  Compares the costs.')

    expect(await GemmaAdapter.explain('pgvector', ['a', 'b'], tracer)).toEqual([
      'Covers the index.',
      'Compares the costs.',
    ])
  })

  it('should fail a title when the model answers nothing', async () => {
    stubOllama('\n')

    expect(
      await GemmaAdapter.generateTitle('some text', tracer)
    ).toBeInstanceOf(FailedToSummarize)
  })

  it('should report the HTTP status when Ollama refuses', async () => {
    stubOllama({ status: 503 })

    const result = await GemmaAdapter.summarize('some text', tracer)

    expect(result).toBeInstanceOf(FailedToSummarize)
    expect((result as FailedToSummarize).message).toContain('503')
  })

  it('should not pass the network error to the caller', async () => {
    stubOllama(new Error('connect ECONNREFUSED 127.0.0.1:11434'))

    const result = await GemmaAdapter.generateTags('some text', tracer)

    expect(result).toBeInstanceOf(FailedToSummarize)
    expect((result as FailedToSummarize).message).not.toContain('ECONNREFUSED')
  })
})
