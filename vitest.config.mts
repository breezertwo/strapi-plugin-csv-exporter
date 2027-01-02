import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['{admin,server}/src/**/*.test.ts', 'shared/**/*.test.ts'],
    coverage: {
      include: ['server/src/**/*.ts', 'shared/**/*.ts'],
      exclude: ['server/src/**/*.test.ts', 'shared/**/*.test.ts'],
    },
  },
});
