/// <reference types="vitest/config" />
import { createReadStream, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

const WEB_IFC_DIR = fileURLToPath(new URL('./node_modules/web-ifc/', import.meta.url))
const WEB_IFC_FILES = ['web-ifc.wasm', 'web-ifc-mt.wasm']

// Serves web-ifc's wasm at /web-ifc/ in dev and copies it into the build, so the viewer never
// depends on a CDN.
function webIfcWasm(): Plugin {
  return {
    name: 'naseej-web-ifc-wasm',
    configureServer(server) {
      server.middlewares.use('/web-ifc/', (req, res, next) => {
        const name = (req.url ?? '').replace(/^\//, '').split('?')[0]
        if (!WEB_IFC_FILES.includes(name)) return next()
        res.setHeader('Content-Type', 'application/wasm')
        createReadStream(WEB_IFC_DIR + name).pipe(res)
      })
    },
    generateBundle() {
      for (const name of WEB_IFC_FILES) {
        this.emitFile({
          type: 'asset',
          fileName: `web-ifc/${name}`,
          source: readFileSync(WEB_IFC_DIR + name),
        })
      }
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '..', '')
  const apiPort = env.PORT || '3000'
  return {
    envDir: '..',
    plugins: [react(), tailwindcss(), webIfcWasm()],
    server: {
      port: 5173,
      strictPort: true,
      proxy: { '/api': `http://localhost:${apiPort}` },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
    },
  }
})
