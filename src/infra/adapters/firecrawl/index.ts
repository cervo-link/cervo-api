import FirecrawlApp from '@mendable/firecrawl-js'
import { config } from '@/config'
import { FailedToScrap } from '@/domain/errors/failed-to-scrap'
import { inSpan } from '@/infra/adapters/in-span'
import { isXUrl, scrapeXPost } from '@/infra/adapters/x'
import type { ScrappingService } from '@/infra/ports/scrapping'

const TIMEOUT_MS = 60_000

async function scrapping(url: string) {
  if (isXUrl(url)) {
    return scrapeXPost(url)
  }

  const client = new FirecrawlApp({
    apiKey: config.firecrawl.FIRECRAWL_API_KEY ?? '',
    apiUrl: config.firecrawl.FIRECRAWL_URL,
  })

  const response = await client.scrape(url, {
    formats: ['markdown'],
    onlyMainContent: true,
    timeout: TIMEOUT_MS,
    // Waiting and asking again can pass the 10 minutes after which the
    // bookmark is retried, and then two runs write to it.
    autoResume: false,
  })
  return response.markdown ?? ''
}

export const FirecrawlAdapter: ScrappingService = {
  scrapping: (url, tracer) =>
    inSpan(tracer, 'firecrawl-service', new FailedToScrap(), () =>
      scrapping(url)
    ),
}
