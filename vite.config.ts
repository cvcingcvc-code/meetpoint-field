import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react()],
  build: {
    cssCodeSplit: mode !== 'standalone',
    rollupOptions: {
      output: mode === 'standalone' ? { inlineDynamicImports: true } : {
        manualChunks(id: string) {
          if (id.endsWith('/three/build/three.core.js')) return 'three-core'
        },
      },
    },
  },
}))
