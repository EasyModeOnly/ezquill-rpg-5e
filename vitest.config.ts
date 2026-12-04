import { defineConfig } from 'vitest/config'

// The tests were written for Jest in the ezQuill app, and use only describe,
// it/test and expect, so Vitest runs them unchanged with globals on.
export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/__tests__/**/*.test.ts'],
  },
})
