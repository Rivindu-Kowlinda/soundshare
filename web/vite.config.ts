import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig({
  plugins: [
    react(),
    tailwind(),
    {
      name: 'static-portal-entry-points',
      apply: 'build',
      writeBundle(options) {
        const directory = options.dir ?? 'dist'
        for (const route of ['sender', 'receiver', 'guide']) {
          mkdirSync(join(directory, route), { recursive: true })
          copyFileSync(join(directory, 'index.html'), join(directory, route, 'index.html'))
        }
      },
    },
  ],
  worker: { format: 'es' },
})
