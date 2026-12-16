import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

const clientRoot = fileURLToPath(new URL('./client', import.meta.url))
const srcDir = fileURLToPath(new URL('./client/src', import.meta.url))
const outDir = fileURLToPath(new URL('./dist', import.meta.url))

// Vite builds the React client; Express (server.js) serves /dist + /api in production.
// `npm run dev` runs this dev server with /api proxied to Express.
export default defineConfig({
  root: clientRoot,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': srcDir },
  },
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:3000' },
  },
  build: {
    outDir,
    emptyOutDir: true,
    target: 'es2022',
  },
})
