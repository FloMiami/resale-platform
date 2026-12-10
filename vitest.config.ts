import { defineConfig } from 'vitest/config';

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  define: { __TEST_BUILD__: 'true', __EMULATOR_HOST__: '"127.0.0.1:8080"' },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});
