// How the summarize providers read a model's answer. One place, so OpenAI
// and Gemma cannot drift apart.

// The answer to "reply with a comma-separated list of tags".
export function parseTags(answer: string): string[] {
  return answer
    .split(',')
    .map(tag => tag.trim().toLowerCase())
    .filter(tag => tag.length > 0)
    .slice(0, 5)
}

// The answer to "reply with one numbered line per item".
export function parseNumberedLines(answer: string): string[] {
  return answer
    .split('\n')
    .map(line => line.replace(/^\d+\.\s*/, '').trim())
    .filter(line => line.length > 0)
}
