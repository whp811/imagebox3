import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { openslideWorker } from './scripts/openslide-worker'
import { resolve } from 'node:path'

/**
 * Tauri-only frontend build (no Electron main/preload). Outputs to dist-tauri/.
 * Electron pipeline uses electron-vite config — unchanged.
 */
export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  publicDir: false,
  base: './',
  define: {
    'import.meta.env.VITE_TAURI': JSON.stringify('1'),
  },
  server: {
    port: 5184,
    strictPort: true,
  },
  build: {
    outDir: resolve(__dirname, 'dist-tauri'),
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(__dirname, 'src/renderer/index.html'),
    },
  },
  optimizeDeps: {
    exclude: ['@conflux-xyz/openslide-wasm'],
  },
  resolve: {
    alias: { '@': resolve(__dirname, 'src/renderer') },
  },
  plugins: [
    react(),
    openslideWorker(),
    {
      name: 'tauri-webview-origins',
      transformIndexHtml: html => html.replace(
        "connect-src 'self' wsi:",
        "connect-src 'self' ipc: http://ipc.localhost http://wsi.localhost https://wsi.localhost wsi:",
      ),
    },
  ],
  worker: { plugins: () => [openslideWorker()] },
})
