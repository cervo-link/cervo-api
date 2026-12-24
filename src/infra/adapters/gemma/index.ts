import { config } from '@/config'
import { FailedToSummarize } from '@/domain/errors/failed-to-summarize'
import { inSpan } from '@/infra/adapters/in-span'
import type { SummarizeService } from '@/infra/ports/summarize'

const TIMEOUT_MS = 60_000

async function generate(prompt: string): Promise<string | FailedToSummarize> {
  const response = await fetch(`${config.gemma.GEMMA_URL}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'gemma:2b', prompt, stream: false }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })

  if (!response.ok) {
    return new FailedToSummarize(`Gemma answered HTTP ${response.status}`)
  }

  const data = (await response.json()) as { response: string }
  return data.response
}

export async function summarize(
  text: string
): Promise<string | FailedToSummarize> {
  const prompt = `You are helping build a smart search system. Summarize the following content in exactly one concise, information-rich sentence, 
  explicitly mentioning the main topics, technologies, names, and keywords present in the text. 
  You must answer ONLY with the summary sentence. If you add any introduction or explanation, your answer will be discarded. Here is the content:`

  const answer = await generate(`${prompt} ${text}`)
  if (answer instanceof FailedToSummarize) return answer

  const lines = answer
    .split('\n')
    .filter(
      l =>
        l &&
        !l.toLowerCase().startsWith('sure') &&
        !l.toLowerCase().startsWith('here') &&
        !l.toLowerCase().startsWith('certainly') &&
        !l.toLowerCase().startsWith('of course')
    )

  const summary = lines[0]?.trim()
  if (!summary) return new FailedToSummarize('Empty summary response')

  return summary
}

export async function generateTitle(
  text: string
): Promise<string | FailedToSummarize> {
  const prompt = `Generate a short title (max 10 words) for the following content. Reply with ONLY the title, no quotes or explanation:`

  const answer = await generate(`${prompt} ${text.slice(0, 2000)}`)
  if (answer instanceof FailedToSummarize) return answer

  const title = answer.split('\n')[0]?.trim()

  return title || new FailedToSummarize('Empty title response')
}

export async function generateTags(
  text: string
): Promise<string[] | FailedToSummarize> {
  const prompt = `Generate 3 to 5 short tags for the following content. Reply with ONLY a comma-separated list of lowercase tags, no explanation:`

  const answer = await generate(`${prompt} ${text.slice(0, 2000)}`)
  if (answer instanceof FailedToSummarize) return answer

  const tags = answer
    .split(',')
    .map(t => t.trim().toLowerCase())
    .filter(t => t.length > 0)
    .slice(0, 5)

  return tags.length > 0 ? tags : new FailedToSummarize('Empty tags response')
}

export async function explain(
  query: string,
  summaries: string[]
): Promise<string[] | FailedToSummarize> {
  const numbered = summaries.map((s, i) => `${i + 1}. ${s}`).join('\n')

  const prompt = `Given the search query "${query}", explain in one sentence why each of the following summaries is relevant. Reply with ONLY a numbered list matching the input order, no extra text:\n${numbered}`

  const answer = await generate(prompt)
  if (answer instanceof FailedToSummarize) return answer

  const lines = answer
    .split('\n')
    .map(l => l.replace(/^\d+\.\s*/, '').trim())
    .filter(l => l.length > 0)

  return lines.length > 0
    ? lines
    : new FailedToSummarize('Empty explanation response')
}

export const GemmaAdapter: SummarizeService = {
  summarize: (text, tracer) =>
    inSpan(tracer, 'summarize-gemma-service', new FailedToSummarize(), () =>
      summarize(text)
    ),
  generateTitle: (text, tracer) =>
    inSpan(
      tracer,
      'generate-title-gemma-service',
      new FailedToSummarize(),
      () => generateTitle(text)
    ),
  generateTags: (text, tracer) =>
    inSpan(tracer, 'generate-tags-gemma-service', new FailedToSummarize(), () =>
      generateTags(text)
    ),
  explain: (query, summaries, tracer) =>
    inSpan(tracer, 'explain-gemma-service', new FailedToSummarize(), () =>
      explain(query, summaries)
    ),
}
