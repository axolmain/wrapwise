/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { configDefaults } from 'vitest/config';
import { brand } from './src/brand.ts';

/** Fill %BRAND_NAME%, %BRAND_TAGLINE% and %BRAND_DESCRIPTION% in each page from src/brand.ts. */
function brandHtml(): Plugin {
  const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  return {
    name: 'brand-html',
    transformIndexHtml: (html) => html
      .replaceAll('%BRAND_NAME%', escape(brand.name))
      .replaceAll('%BRAND_TAGLINE%', escape(brand.tagline))
      .replaceAll('%BRAND_DESCRIPTION%', escape(brand.description)),
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), brandHtml()],
  // Relative paths, so the site works from a subfolder (e.g. GitHub Pages).
  base: './',
  // Two pages: the landing page at the root, the planner at /plan/.
  input: {
    main: resolve(import.meta.dirname, 'index.html'),
    plan: resolve(import.meta.dirname, 'plan/index.html'),
  },
  // Agent worktrees live under .claude/; their copies of the tests aren't ours.
  test: { exclude: [...configDefaults.exclude, '.claude/**'] },
});
