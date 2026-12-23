import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { precacheList } from './sw/precache.ts';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
const sha = process.env.GITHUB_SHA ? ` (${process.env.GITHUB_SHA.slice(0, 7)})` : '';

/** Writes dist/sw.js: the service worker with the list of built files and a version made from their contents. */
function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'rep-coach-sw',
    apply: 'build',
    configResolved(c) {
      outDir = join(c.root, c.build.outDir);
    },
    closeBundle() {
      const all = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile())
        .map((f) => join(f.parentPath, f.name).slice(outDir.length + 1).replaceAll('\\', '/'));
      const files = precacheList(all);
      const source = readFileSync(new URL('./sw/sw.js', import.meta.url), 'utf8');
      const hash = createHash('sha256').update(source);
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const version = `${pkg.version}-${hash.digest('hex').slice(0, 10)}`;
      writeFileSync(join(outDir, 'sw.js'), source.replace('__SW_VERSION__', version).replace('self.__SW_FILES__', JSON.stringify(files)));
    },
  };
}

// BASE_PATH is set by the deploy workflow (for GitHub Pages it is "/rep-coach/").
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [preact(), serviceWorker()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version + sha),
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
