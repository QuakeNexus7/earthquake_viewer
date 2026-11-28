import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    proxy: {
      '/kmoni': {
        target: 'http://www.kmoni.bosai.go.jp',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/kmoni/, ''),
      },
    },
  },
})