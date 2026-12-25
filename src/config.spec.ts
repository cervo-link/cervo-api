import { afterEach, describe, expect, it, vi } from 'vitest'

// The config is read once, when the module loads: each case loads it again
// with its own environment.
async function loadConfig(env: Record<string, string>) {
  vi.resetModules()
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
  return (await import('@/config')).config
}

describe('config', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('should trust the web app origin and each extra origin once', async () => {
    const config = await loadConfig({
      FRONTEND_URL: 'https://app.example.com/links',
      TRUSTED_ORIGINS:
        ' https://preview.example.com/path , https://app.example.com,, http://localhost:3100 ',
    })

    expect(config.betterAuth.TRUSTED_ORIGINS).toEqual([
      'https://app.example.com',
      'https://preview.example.com',
      'http://localhost:3100',
    ])
  })

  it('should trust only the web app origin when no extra origin is set', async () => {
    const config = await loadConfig({
      FRONTEND_URL: 'http://localhost:3000',
      TRUSTED_ORIGINS: '',
    })

    expect(config.betterAuth.TRUSTED_ORIGINS).toEqual(['http://localhost:3000'])
  })

  it('should refuse to start with an origin that is not a URL', async () => {
    await expect(loadConfig({ TRUSTED_ORIGINS: '*' })).rejects.toThrow()
  })

  it('should read a blank optional URL as unset', async () => {
    const config = await loadConfig({ FIRECRAWL_URL: '', GEMMA_URL: '' })

    expect(config.firecrawl.FIRECRAWL_URL).toBeUndefined()
    expect(config.gemma.GEMMA_URL).toBeUndefined()
  })
})
