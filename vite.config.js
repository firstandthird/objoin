import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    target: 'es2022',
    lib: {
      entry: 'index.js',
      formats: ['es', 'cjs'],
      fileName: format => format === 'es' ? 'objoin.js' : 'objoin.cjs'
    },
    // Bundle the ESM-only promise helpers so require('objoin') stays synchronous.
    minify: false,
    sourcemap: true
  },
  test: {
    include: ['test/**/*.test.js'],
    coverage: {
      provider: 'v8',
      include: ['index.js'],
      thresholds: { lines: 100, functions: 100, branches: 100, statements: 100 }
    }
  }
});
