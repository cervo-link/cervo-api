import { join } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globalSetup: './src/tests/global-setup.ts',
    // A random order exposes specs that depend on state left by another one.
    sequence: { shuffle: true },
    // A sign-up hashes a password, which takes 2 to 3 s on the CI runner. A
    // spec that signs up two users passed the default of 5 s there.
    testTimeout: 20_000,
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
        // Starts the OpenTelemetry SDK when it is imported, so no spec loads
        // it: its endpoint and header parsing has no test.
        'src/infra/telemetry/**',
        'src/infra/ports/**',
        'src/domain/entities/**',
      ],
      reporter: ['text-summary', 'lcov'],
      // A floor a little under the measured numbers, so coverage cannot
      // fall without a decision. Raise it as tests are added.
      thresholds: { statements: 91, branches: 91, functions: 86, lines: 91 },
    },
  },
  resolve: {
    alias: {
      '@': join(__dirname, 'src'),
    },
  },
})
