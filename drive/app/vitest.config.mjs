import { defineConfig } from 'vitest/config';

// Testene dekker den rene logikken i src/core (uten React Native) og klienten mot den falske serveren.
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 15000 },
});
