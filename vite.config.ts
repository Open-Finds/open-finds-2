import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { LEGAL_IDS, legalHtml } from './src/lib/legalHtml';
import dyadComponentTagger from '@dyad-sh/react-vite-component-tagger';

// https://vitejs.dev/config/
// The app's version (package.json) and, on a GitHub build, its build number: shown at the bottom of Settings.
const appVersion = {
  __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version),
  __APP_BUILD__: JSON.stringify(process.env.GITHUB_RUN_NUMBER ?? ''),
};

/** The public web pages at /privacy, /terms and /delete-account, from the same words as the app's own (src/lib/legal.ts). */
const legalPages: Plugin = {
  name: 'legal-pages', apply: 'build',
  generateBundle() { for (const id of LEGAL_IDS) this.emitFile({ type: 'asset', fileName: `${id}/index.html`, source: legalHtml(id) }); },
};

export default defineConfig({
  define: appVersion,
  plugins: [dyadComponentTagger(), react(), legalPages],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
});
