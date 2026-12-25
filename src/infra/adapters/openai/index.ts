import OpenAI from 'openai'
import { config } from '@/config'
import { FailedToGenerateEmbedding } from '@/domain/errors/failed-to-generate-embedding'
import { FailedToSummarize } from '@/domain/errors/failed-to-summarize'
import { inSpan } from '@/infra/adapters/in-span'
import { parseNumberedLines, parseTags } from '@/infra/adapters/parse-answer'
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

type Message = { role: 'system' | 'user'; content: string }

async function complete(messages: Message[], maxTokens: number) {
  const completion = await getClient().chat.completions.create({
    model: 'gpt-4o-mini',
    messages,
    max_tokens: maxTokens,
  })
  return completion.choices[0]?.message.content?.trim()
}

async function summarize(text: string) {
  const summary = await complete(
    [
      {
        role: 'system',
        content:
          'You are helping build a smart search system. Summarize the following content in exactly one concise, information-rich sentence, explicitly mentioning the main topics, technologies, names, and keywords present in the text. Reply with ONLY the summary sentence.',
      },
      { role: 'user', content: text },
    ],
    200
  )
  return summary || new FailedToSummarize('Empty summary response')
}

async function generateTitle(text: string) {
  const title = await complete(
    [
      {
        role: 'system',
        content:
          'Generate a short title (max 10 words) for the following content. Reply with ONLY the title, no quotes or explanation.',
      },
      { role: 'user', content: text.slice(0, 2000) },
    ],
    30
  )
  return title || new FailedToSummarize('Empty title response')
}

async function generateTags(text: string) {
  const answer = await complete(
    [
      {
        role: 'system',
        content:
          'Generate 3 to 5 short tags for the following content. Reply with ONLY a comma-separated list of lowercase tags, no explanation.',
      },
      { role: 'user', content: text.slice(0, 2000) },
    ],
    50
  )
  const tags = parseTags(answer ?? '')
  return tags.length > 0 ? tags : new FailedToSummarize('Empty tags response')
}

async function explain(query: string, summaries: string[]) {
  const numbered = summaries.map((s, i) => `${i + 1}. ${s}`).join('\n')
  const answer = await complete(
    [
      {
        role: 'system',
        content: `Given the search query "${query}", explain in one sentence why each of the following summaries is relevant. Reply with ONLY a numbered list matching the input order, no extra text:\n${numbered}`,
      },
    ],
    300
  )
  const lines = parseNumberedLines(answer ?? '')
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
