import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
const sha = process.env.GITHUB_SHA ? ` (${process.env.GITHUB_SHA.slice(0, 7)})` : '';

// BASE_PATH is set by the deploy workflow (for GitHub Pages it is "/rep-coach/").
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [preact()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version + sha),
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
