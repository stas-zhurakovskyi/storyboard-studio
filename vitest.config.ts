import { defineConfig } from 'vitest/config'

// Each workspace has its own vitest.config.ts; `npm test` runs them all in one process.
export default defineConfig({
  test: {
    projects: ['shared', 'server', 'web'],
  },
})
