import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true
  },
  build: {
    // Tabs, the overview and profile windows are lazy-loaded. Large libraries get their own chunks so they stay
    // cached across deploys and only load on pages that use them (charts, maps).
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react';
          if (/node_modules\/(leaflet|react-leaflet|@react-leaflet)\//.test(id)) return 'maps';
          if (/node_modules\/d3-[a-z]+\//.test(id)) return 'charts';
          if (id.includes('@tanstack')) return 'query';
          return undefined;
        },
      },
    },
    chunkSizeWarningLimit: 450,
  },
})
