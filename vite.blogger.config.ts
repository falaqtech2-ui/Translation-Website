import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Dedicated Vite build configuration for embedding TranslatAR Studio
 * inside an existing Blogger blog page (Static Page / صفحة ثابتة).
 *
 * Produces exactly two clean, self-contained static files in /blogger-dist:
 *   1. blogger-dist/translatar-blogger.js
 *   2. blogger-dist/translatar-blogger.css
 */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    'import.meta.env.VITE_BLOGGER_STANDALONE': JSON.stringify('true'),
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  build: {
    outDir: 'blogger-dist',
    emptyOutDir: true,
    cssCodeSplit: false,
    sourcemap: false,
    target: 'es2020',
    rollupOptions: {
      input: path.resolve(__dirname, 'src/main.tsx'),
      output: {
        format: 'es',
        inlineDynamicImports: true,
        entryFileNames: 'translatar-blogger.js',
        chunkFileNames: 'translatar-blogger.js',
        assetFileNames: (assetInfo) => {
          if (assetInfo.name && assetInfo.name.endsWith('.css')) {
            return 'translatar-blogger.css';
          }
          return 'assets/[name][extname]';
        },
      },
    },
  },
});
