import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { readFileSync } from 'node:fs';

// The app's version (package.json) and, on a GitHub build, its build number: shown at the bottom of Settings.
const appVersion = {
  __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version),
  __APP_BUILD__: JSON.stringify(process.env.GITHUB_RUN_NUMBER ?? ''),
};

export default defineConfig({
  define: appVersion,
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      // The libraries carrying real logic. UI is covered by behaviour tests
      // rather than a line-count target.
      include: ['src/lib/**', 'src/pages/**', 'src/components/**'],
      exclude: ['src/test/**', '**/*.d.ts'],
    },
  },
});
