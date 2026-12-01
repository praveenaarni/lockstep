import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: {
    // Stable file names. GitHub Pages caches index.html for ten minutes, and
    // with hashed names a cached page would point at files a newer deploy has
    // removed, leaving visitors with an unstyled page and no script. With fixed
    // names a stale page still loads working (if slightly older) assets.
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name].js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
  test: {
    include: ['test/**/*.test.ts'],
    testTimeout: 30_000,
  },
});
