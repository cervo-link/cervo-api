import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { trace } from '@opentelemetry/api'
import { afterEach, describe, expect, it } from 'vitest'
import { config } from '@/config'
import { FailedToScrap } from '@/domain/errors/failed-to-scrap'
import { FirecrawlAdapter } from '.'

const original = config.firecrawl.FIRECRAWL_URL

afterEach(() => {
  config.firecrawl.FIRECRAWL_URL = original
})

describe('FirecrawlAdapter', () => {
  // A scrape that waits and asks again outlives the 10 minutes after which the
  // bookmark can be retried, and two runs then write to it.
  it('gives up when Firecrawl says the page is still being processed', async () => {
    let requests = 0
    const server = createServer((_request, response) => {
      requests++
      response.writeHead(408, {
        'content-type': 'application/json',
        'retry-after': '1',
      })
      response.end(
        JSON.stringify({
          success: false,
          code: 'SCRAPE_TIMEOUT',
          error: 'timed out',
          details: { state: 'processing_continues' },
        })
      )
    })
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
    const { port } = server.address() as AddressInfo
    config.firecrawl.FIRECRAWL_URL = `http://127.0.0.1:${port}`

    const result = await FirecrawlAdapter.scrapping(
      'https://example.com',
      trace.getTracer('test')
    )
    server.close()

    expect(result).toBeInstanceOf(FailedToScrap)
    expect(requests).toBe(1)
  }, 20_000)
})
