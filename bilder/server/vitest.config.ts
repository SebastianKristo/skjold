import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // Mot ekte Postgres (TEST_DATABASE_URL) deler testene én database, så de må kjøre etter hverandre.
    fileParallelism: !process.env.TEST_DATABASE_URL,
  },
});
