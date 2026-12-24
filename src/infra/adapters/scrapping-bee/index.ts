import scrapingbee from 'scrapingbee'
import { config } from '@/config'
import { FailedToScrap } from '@/domain/errors/failed-to-scrap'
import { inSpan } from '@/infra/adapters/in-span'
import { isXUrl, scrapeXPost } from '@/infra/adapters/x'
import type { ScrappingService } from '@/infra/ports/scrapping'

const TIMEOUT_MS = 60_000

export async function scrapping(url: string) {
  if (isXUrl(url)) {
    return scrapeXPost(url)
  }

  const apiKey = config.scrappingBee.SCRAPPING_BEE_API_KEY

  const client = new scrapingbee.ScrapingBeeClient(apiKey ?? '')

  const prompt =
    'Generate a concise but information-rich summary of the following content, mentioning the main topics, technologies, names, or keywords covered. Focus on what the content is about:'

  const response = await client.get({
    url: url,
    params: {
      ai_query: prompt,
      render_js: true,
    },
    timeout: TIMEOUT_MS,
  })

  if (response.status !== 200) {
    return new FailedToScrap(`HTTP ${response.status}: ${response.statusText}`)
  }

  return response.data.toString('utf-8')
}

export const ScrappingBeeAdapter: ScrappingService = {
  scrapping: (url, tracer) =>
    inSpan(tracer, 'scrapping-bee-service', new FailedToScrap(), () =>
      scrapping(url)
    ),
}
