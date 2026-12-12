import { defineConfig } from 'vitest/config';

// Integration tests talk to the local Supabase stack (`npm run db:start && npm run db:reset` at the repo root).
export default defineConfig({
  test: { include: ['test/**/*.int.test.ts'], globalSetup: ['test/support/global-setup.ts'], fileParallelism: false, testTimeout: 20_000 },
});
