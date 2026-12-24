import { join } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globalSetup: './src/tests/global-setup.ts',
    // A random order exposes specs that depend on state left by another one.
    sequence: { shuffle: true },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.spec.ts',
        'src/tests/**',
        'src/infra/db/migrations/**',
        'src/infra/http/types.d.ts',
        // Entry points and wiring with no logic of their own
        'src/main.ts',
        'src/infra/http/swagger/generate.ts',
        'src/infra/http/server.ts',
        'src/infra/telemetry/**',
        'src/infra/ports/**',
        'src/domain/entities/**',
      ],
      reporter: ['text-summary', 'lcov'],
      // A floor a little under the measured numbers, so coverage cannot
      // fall without a decision. Raise it as tests are added.
      thresholds: { statements: 88, branches: 90, functions: 80, lines: 88 },
    },
  },
  resolve: {
    alias: {
      '@': join(__dirname, 'src'),
    },
  },
})
