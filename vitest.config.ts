import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
      '@terra/core': path.resolve(__dirname, 'packages/core'),
      '@terra/renderer': path.resolve(__dirname, 'packages/renderer'),
      '@terra/world-config': path.resolve(__dirname, 'packages/world-config'),
      '@terra/serialization': path.resolve(__dirname, 'packages/serialization'),
      '@terra/export': path.resolve(__dirname, 'packages/export'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globals: false,
  },
});
