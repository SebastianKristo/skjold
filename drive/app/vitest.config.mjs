import { defineConfig } from 'vitest/config';

// Testene dekker den rene logikken i src/core (uten React Native) og klienten mot den falske serveren.
// tests/server.test.ts kan også kjøres mot den ekte serveren: `npm run test:ekte` eller DRIVE_TEST_URL=… (se fila).
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 15000 },
});
