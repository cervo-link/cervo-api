import OpenAI from 'openai'
import { config } from '@/config'
import { FailedToGenerateEmbedding } from '@/domain/errors/failed-to-generate-embedding'
import { FailedToSummarize } from '@/domain/errors/failed-to-summarize'
import { inSpan } from '@/infra/adapters/in-span'
import type { EmbeddingService } from '@/infra/ports/embedding'
import type { SummarizeService } from '@/infra/ports/summarize'

// The SDK defaults to a 10 minute timeout and 2 retries per call.
function getClient() {
  return new OpenAI({
    apiKey: config.openai.OPENAI_API_KEY,
    timeout: 30_000,
    maxRetries: 1,
  })
}

// Embedding

async function generateEmbedding(text: string) {
  const client = getClient()
  const response = await client.embeddings.create({
    model: 'text-embedding-3-small',
    input: text,
  })
  return (
    response.data[0]?.embedding ??
    new FailedToGenerateEmbedding('Empty embedding response')
  )
}

export const OpenAIEmbeddingAdapter: EmbeddingService = {
  generateEmbedding: (text, tracer) =>
    inSpan(tracer, 'openai-embedding', new FailedToGenerateEmbedding(), () =>
      generateEmbedding(text)
    ),
}

// Summarize

async function summarize(text: string) {
  const client = getClient()
  const completion = await client.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      {
        role: 'system',
        content:
          'You are helping build a smart search system. Summarize the following content in exactly one concise, information-rich sentence, explicitly mentioning the main topics, technologies, names, and keywords present in the text. Reply with ONLY the summary sentence.',
      },
      { role: 'user', content: text },
    ],
    max_tokens: 200,
  })
  const summary = completion.choices[0]?.message.content?.trim()
  if (!summary) return new FailedToSummarize('Empty summary response')
  return summary
}

async function generateTitle(text: string) {
  const client = getClient()
  const completion = await client.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      {
        role: 'system',
        content:
          'Generate a short title (max 10 words) for the following content. Reply with ONLY the title, no quotes or explanation.',
      },
      { role: 'user', content: text.slice(0, 2000) },
    ],
    max_tokens: 30,
  })
  const title = completion.choices[0]?.message.content?.trim()
  if (!title) return new FailedToSummarize('Empty title response')
  return title
}

async function generateTags(text: string) {
  const client = getClient()
  const completion = await client.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      {
        role: 'system',
        content:
          'Generate 3 to 5 short tags for the following content. Reply with ONLY a comma-separated list of lowercase tags, no explanation.',
      },
      { role: 'user', content: text.slice(0, 2000) },
    ],
    max_tokens: 50,
  })
  const raw = completion.choices[0]?.message.content?.trim()
  if (!raw) return new FailedToSummarize('Empty tags response')
  const tags = raw
    .split(',')
    .map(t => t.trim().toLowerCase())
    .filter(t => t.length > 0)
    .slice(0, 5)
  return tags.length > 0 ? tags : new FailedToSummarize('Empty tags response')
}

async function explain(query: string, summaries: string[]) {
  const client = getClient()
  const numbered = summaries.map((s, i) => `${i + 1}. ${s}`).join('\n')
  const completion = await client.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      {
        role: 'system',
        content: `Given the search query "${query}", explain in one sentence why each of the following summaries is relevant. Reply with ONLY a numbered list matching the input order, no extra text:\n${numbered}`,
      },
    ],
    max_tokens: 300,
  })
  const raw = completion.choices[0]?.message.content?.trim()
  if (!raw) return new FailedToSummarize('Empty explanation response')
  const lines = raw
    .split('\n')
    .map(l => l.replace(/^\d+\.\s*/, '').trim())
    .filter(l => l.length > 0)
  return lines.length > 0
    ? lines
    : new FailedToSummarize('Empty explanation response')
}

export const OpenAISummarizeAdapter: SummarizeService = {
  summarize: (text, tracer) =>
    inSpan(tracer, 'openai-summarize', new FailedToSummarize(), () =>
      summarize(text)
    ),
  generateTitle: (text, tracer) =>
    inSpan(tracer, 'openai-generate-title', new FailedToSummarize(), () =>
      generateTitle(text)
    ),
  generateTags: (text, tracer) =>
    inSpan(tracer, 'openai-generate-tags', new FailedToSummarize(), () =>
      generateTags(text)
    ),
  explain: (query, summaries, tracer) =>
    inSpan(tracer, 'openai-explain', new FailedToSummarize(), () =>
      explain(query, summaries)
    ),
}
