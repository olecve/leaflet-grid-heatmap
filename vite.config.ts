import { defineConfig } from 'vite'

export default defineConfig(({ command }) => ({
  root: 'demo',
  base: command === 'build' ? '/leaflet-grid-heatmap/' : '/',
  build: {
    outDir: '../site-dist',
    emptyOutDir: true,
  },
}))
