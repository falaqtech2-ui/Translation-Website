import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Force production React JSX runtime (prevents jsxDEV emission when shell NODE_ENV=development)
process.env.NODE_ENV = 'production';

/**
 * Dedicated Vite production build configuration for embedding TranslatAR Studio
 * inside an existing Blogger blog page (Static Page / صفحة ثابتة).
 *
 * Produces two clean, self-contained IIFE/CSS static files in /blogger-dist:
 *   1. blogger-dist/translatar-blogger.min.js
 *   2. blogger-dist/translatar-blogger.min.css
 */
export default defineConfig({
  mode: 'production',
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
        format: 'iife',
        name: 'TranslatARStudioApp',
        codeSplitting: false,
        entryFileNames: 'translatar-blogger.min.js',
        chunkFileNames: 'translatar-blogger.min.js',
        assetFileNames: (assetInfo) => {
          if (assetInfo.name && assetInfo.name.endsWith('.css')) {
            return 'translatar-blogger.min.css';
          }
          return 'assets/[name][extname]';
        },
      },
    },
  },
});
