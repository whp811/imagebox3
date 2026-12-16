import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { openslideWorker } from './scripts/openslide-worker'
import { resolve } from 'node:path'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      outDir: 'out/main',
      rollupOptions: {
        input: resolve(__dirname, 'src/main/index.ts')
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      outDir: 'out/preload',
      rollupOptions: {
        input: resolve(__dirname, 'src/preload/index.ts')
      }
    }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    publicDir: false,
    server: {
      port: 5183,
      strictPort: true
    },
    build: {
      outDir: 'out/renderer',
      rollupOptions: {
        input: resolve(__dirname, 'src/renderer/index.html')
      }
    },
    optimizeDeps: {
      exclude: ['@conflux-xyz/openslide-wasm']
    },
    resolve: {
      alias: { '@': resolve(__dirname, 'src/renderer') }
    },
    plugins: [react(), openslideWorker()],
    worker: { plugins: () => [openslideWorker()] }
  }
})
